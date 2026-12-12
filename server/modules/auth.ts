// Đăng ký / đăng nhập / PIN / đổi mật khẩu / đăng xuất.
import { checkEmail, checkPassword, checkPin, checkUsername, normalizeEmail } from '../../src/shared/validate.ts';
import { compareVersions } from '../../src/shared/version.ts';
import type { UserRow } from '../db.ts';
import { fail, json, readJson, safeEqual, sha256Hex, type App, type Ctx } from '../http.ts';
import { hashSecret, needsRehash, verifySecret } from '../pw.ts';
import { createSession, grantModule, publicUser, requireAuth } from './session.ts';
import { ipBlocked, noteLogin, registerAllowed, userBan } from './abuse.ts';
import { noteDevice } from './catalog.ts';
import { claimTrial, deviceIdOf, myPlans, smtpOn, usableModules } from './plan.ts';
import { sendMail } from '../mail.ts';
import { randomInt } from 'node:crypto';

type Body = Record<string, unknown>;

const limitFail = () => fail(403, 'limit', 'auth.err.limit');
const suspendedFail = (until: number) => fail(403, 'suspended', 'auth.err.suspended', { until });

/** Phần chung của kết quả đăng nhập / đăng ký / me. */
function accountView(app: App, user: UserRow) {
  return { user: publicUser(user), owned: usableModules(app, user.id), plans: myPlans(app, user.id), emailVerified: !smtpOn(app) || !!user.email_verified };
}

const CODE_MINUTES = 15;
const CODE_TRIES = 5;
const CODE_RESEND_SEC = 60;

/** Gửi mã 6 số xác minh email. Lỗi: 'wait' (gửi lại quá sớm) hoặc 'mail_failed'. */
export async function sendCode(app: App, user: UserRow): Promise<'ok' | 'wait' | 'mail_failed'> {
  const now = app.now();
  const prev = app.db.get<{ sent_at: number }>(`SELECT sent_at FROM email_codes WHERE user_id=?`, [user.id]);
  if (prev && now - prev.sent_at < CODE_RESEND_SEC * 1000) return 'wait';
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  app.db.run(
    `INSERT INTO email_codes(user_id,code_hash,expires_at,tries,sent_at) VALUES(?,?,?,0,?)
     ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash, expires_at=excluded.expires_at, tries=0, sent_at=excluded.sent_at`,
    [user.id, sha256Hex(`${user.id}:${code}`), now + CODE_MINUTES * 60_000, now],
  );
  const brand = app.cfg.brandName;
  try {
    await sendMail(app.cfg.smtp, {
      to: user.email,
      subject: `${brand}: ${code}`,
      text: [
        `Mã xác minh ${brand} của bạn: ${code}`,
        `Mã hết hạn sau ${CODE_MINUTES} phút. Nếu bạn không đăng ký ${brand}, hãy bỏ qua thư này.`,
        '',
        `Your ${brand} verification code: ${code}`,
        `It expires in ${CODE_MINUTES} minutes. If you did not sign up for ${brand}, ignore this email.`,
      ].join('\n'),
    });
    return 'ok';
  } catch (e) {
    console.warn(`[mail] send to user #${user.id} failed: ${(e as Error).message}`);
    return 'mail_failed';
  }
}

function authLimited(c: Ctx, app: App): Response | null {
  if (!app.limiter.allow(`auth:${c.ip}`, app.cfg.authLimitPerMin, 60_000)) {
    return fail(429, 'rate_limited', 'err.rateLimited', { retryAfterSec: 60 });
  }
  return null;
}

function appVersionOk(c: Ctx, app: App): Response | null {
  const v = c.req.headers.get('x-app-version');
  if (v && compareVersions(v, app.cfg.minAppVersion) < 0) return fail(426, 'app_outdated', 'err.appOutdated');
  return null;
}

export async function handle(c: Ctx, app: App): Promise<Response | null> {
  if (!c.path.startsWith('/api/auth/')) return null;
  const route = `${c.method} ${c.path}`;

  switch (route) {
    case 'POST /api/auth/register': {
      const lim = authLimited(c, app) ?? appVersionOk(c, app);
      if (lim) return lim;
      if (!app.cfg.allowRegister) return fail(403, 'register_closed', 'err.registerClosed');
      const b = await readJson<Body>(c.req);
      if (b && !checkEmail(b.email) && !checkUsername(b.username) && !registerAllowed(app, c.ip)) return limitFail();
      if (!b) return fail(400, 'bad_request');
      const err = checkEmail(b.email) ?? checkUsername(b.username) ?? checkPassword(b.password) ?? checkPin(b.pin);
      if (err) return fail(400, 'invalid', err);
      const email = normalizeEmail(b.email as string);
      const username = b.username as string;
      const exists = app.db.get<{ email: string; username: string }>(`SELECT email, username FROM users WHERE email=? OR username=? COLLATE NOCASE`, [email, username]);
      if (exists) return fail(409, 'taken', exists.email === email ? 'auth.err.emailTaken' : 'auth.err.usernameTaken');
      const passHash = await hashSecret(b.password as string);
      const pinHash = await hashSecret(b.pin as string);
      const device = deviceIdOf(c);
      const res = app.db.run(`INSERT INTO users(email,username,pass_hash,pin_hash,created_at,email_verified,device_id,reg_ip) VALUES(?,?,?,?,?,?,?,?)`, [
        email, username, passHash, pinHash, app.now(), smtpOn(app) ? 0 : 1, device, c.ip.replace(/^::ffff:/, ''),
      ]);
      const userId = Number(res.lastInsertRowid);
      noteLogin(app, c.ip, userId);
      for (const m of app.cfg.defaultModules) grantModule(app, userId, m, 'default');
      const token = createSession(app, userId, c.req.headers.get('x-app-version'));
      // vừa tạo PIN xong thì coi như đã mở khoá
      app.db.run(`UPDATE sessions SET unlocked_until=? WHERE token_hash=?`, [app.now() + app.cfg.pinUnlockHours * 3600_000, sha256Hex(token)]);
      const user = app.db.get<UserRow>(`SELECT * FROM users WHERE id=?`, [userId])!;
      // dùng thử: đăng ký từ app (có mã máy) và không cần xác minh email → nhận luôn; có SMTP → gửi mã trước
      const trial = device && !smtpOn(app) ? claimTrial(app, user, device, c.ip).ok : false;
      if (smtpOn(app)) void sendCode(app, user);
      return json({ token, ...accountView(app, user), unlocked: true, trial }, 201);
    }

    case 'POST /api/auth/login': {
      const lim = authLimited(c, app) ?? appVersionOk(c, app);
      if (lim) return lim;
      const b = await readJson<Body>(c.req);
      if (!b || typeof b.login !== 'string' || typeof b.password !== 'string') return fail(400, 'bad_request');
      if (ipBlocked(app, c.ip)) return limitFail();
      const login = b.login.trim();
      const user = app.db.get<UserRow>(`SELECT * FROM users WHERE email=? OR username=? COLLATE NOCASE`, [normalizeEmail(login), login]);
      // luôn chạy verify để không lộ "tài khoản có tồn tại" qua thời gian phản hồi
      const ok = user ? await verifySecret(b.password, user.pass_hash) : (await verifySecret(b.password, DUMMY_HASH), false);
      if (!user || !ok) return fail(401, 'bad_login', 'auth.err.badLogin');
      // hash cũ (argon2 của Bun) → băm lại bằng scrypt để máy chủ Node cũng kiểm được
      if (needsRehash(user.pass_hash)) app.db.run(`UPDATE users SET pass_hash=? WHERE id=?`, [await hashSecret(b.password), user.id]);
      const ban = userBan(app, user.id);
      if (ban) return suspendedFail(ban.until);
      if (noteLogin(app, c.ip, user.id) === 'banned') return suspendedFail(userBan(app, user.id)?.until ?? app.now());
      noteDevice(app, user.id, deviceIdOf(c));
      const token = createSession(app, user.id, c.req.headers.get('x-app-version'));
      return json({ token, ...accountView(app, user), unlocked: false });
    }

    case 'POST /api/auth/pin': {
      const a = requireAuth(c, app);
      if (a instanceof Response) return a;
      const b = await readJson<Body>(c.req);
      if (!b || typeof b.pin !== 'string') return fail(400, 'bad_request');
      const now = app.now();
      if (a.user.pin_locked_until > now) {
        return fail(423, 'pin_locked', 'auth.err.pinLocked', { retryAfterSec: Math.ceil((a.user.pin_locked_until - now) / 1000) });
      }
      const ok = await verifySecret(b.pin, a.user.pin_hash);
      if (!ok) {
        const fails = a.user.pin_fail + 1;
        if (fails >= app.cfg.pinMaxFail) {
          const until = now + app.cfg.pinLockMinutes * 60_000;
          app.db.run(`UPDATE users SET pin_fail=0, pin_locked_until=? WHERE id=?`, [until, a.user.id]);
          return fail(423, 'pin_locked', 'auth.err.pinLocked', { retryAfterSec: app.cfg.pinLockMinutes * 60 });
        }
        app.db.run(`UPDATE users SET pin_fail=? WHERE id=?`, [fails, a.user.id]);
        return fail(401, 'bad_pin', 'auth.err.badPin', { triesLeft: app.cfg.pinMaxFail - fails });
      }
      app.db.run(`UPDATE users SET pin_fail=0 WHERE id=?`, [a.user.id]);
      if (needsRehash(a.user.pin_hash)) app.db.run(`UPDATE users SET pin_hash=? WHERE id=?`, [await hashSecret(b.pin), a.user.id]);
      const until = now + app.cfg.pinUnlockHours * 3600_000;
      app.db.run(`UPDATE sessions SET unlocked_until=? WHERE token_hash=?`, [until, a.session.token_hash]);
      return json({ ok: true, unlockedUntil: until });
    }

    case 'POST /api/auth/lock': {
      const a = requireAuth(c, app);
      if (a instanceof Response) return a;
      app.db.run(`UPDATE sessions SET unlocked_until=0 WHERE token_hash=?`, [a.session.token_hash]);
      return json({ ok: true });
    }

    case 'POST /api/auth/logout': {
      const a = requireAuth(c, app);
      if (a instanceof Response) return a;
      app.db.run(`DELETE FROM sessions WHERE token_hash=?`, [a.session.token_hash]);
      return json({ ok: true });
    }

    case 'GET /api/auth/me': {
      const a = requireAuth(c, app);
      if (a instanceof Response) return a;
      return json({ ...accountView(app, a.user), unlocked: a.unlocked });
    }

    case 'POST /api/auth/send-code': {
      const lim = authLimited(c, app);
      if (lim) return lim;
      const a = requireAuth(c, app);
      if (a instanceof Response) return a;
      if (!smtpOn(app) || a.user.email_verified) return json({ ok: true, verified: true });
      const r = await sendCode(app, a.user);
      if (r === 'wait') return fail(429, 'rate_limited', 'auth.err.codeWait', { retryAfterSec: CODE_RESEND_SEC });
      if (r === 'mail_failed') return fail(502, 'mail_failed', 'auth.err.mailFailed');
      return json({ ok: true, verified: false });
    }

    case 'POST /api/auth/verify-email': {
      const lim = authLimited(c, app);
      if (lim) return lim;
      const a = requireAuth(c, app);
      if (a instanceof Response) return a;
      if (!smtpOn(app) || a.user.email_verified) return json({ ok: true, verified: true });
      const b = await readJson<Body>(c.req);
      const code = typeof b?.code === 'string' ? b.code.replace(/\s+/g, '') : '';
      if (!/^\d{6}$/.test(code)) return fail(400, 'bad_code', 'auth.err.badCode');
      const row = app.db.get<{ code_hash: string; expires_at: number; tries: number }>(`SELECT code_hash, expires_at, tries FROM email_codes WHERE user_id=?`, [a.user.id]);
      if (!row || row.expires_at < app.now() || row.tries >= CODE_TRIES) return fail(400, 'code_expired', 'auth.err.codeExpired');
      if (!safeEqual(row.code_hash, sha256Hex(`${a.user.id}:${code}`))) {
        app.db.run(`UPDATE email_codes SET tries=tries+1 WHERE user_id=?`, [a.user.id]);
        return fail(400, 'bad_code', 'auth.err.badCode', { triesLeft: Math.max(0, CODE_TRIES - row.tries - 1) });
      }
      app.db.run(`UPDATE users SET email_verified=1 WHERE id=?`, [a.user.id]);
      app.db.run(`DELETE FROM email_codes WHERE user_id=?`, [a.user.id]);
      return json({ ok: true, verified: true });
    }

    case 'POST /api/auth/change-password': {
      const lim = authLimited(c, app);
      if (lim) return lim;
      const a = requireAuth(c, app, true);
      if (a instanceof Response) return a;
      const b = await readJson<Body>(c.req);
      if (!b || typeof b.oldPassword !== 'string') return fail(400, 'bad_request');
      const err = checkPassword(b.newPassword);
      if (err) return fail(400, 'invalid', err);
      if (!(await verifySecret(b.oldPassword, a.user.pass_hash))) return fail(401, 'bad_login', 'auth.err.badPassword');
      app.db.run(`UPDATE users SET pass_hash=? WHERE id=?`, [await hashSecret(b.newPassword as string), a.user.id]);
      // đăng xuất mọi thiết bị khác
      app.db.run(`DELETE FROM sessions WHERE user_id=? AND token_hash<>?`, [a.user.id, a.session.token_hash]);
      return json({ ok: true });
    }

    case 'POST /api/auth/change-pin': {
      const lim = authLimited(c, app);
      if (lim) return lim;
      const a = requireAuth(c, app);
      if (a instanceof Response) return a;
      const b = await readJson<Body>(c.req);
      if (!b || typeof b.password !== 'string') return fail(400, 'bad_request');
      const err = checkPin(b.newPin);
      if (err) return fail(400, 'invalid', err);
      // đổi PIN cần mật khẩu (dùng khi quên PIN)
      if (!(await verifySecret(b.password, a.user.pass_hash))) return fail(401, 'bad_login', 'auth.err.badPassword');
      app.db.run(`UPDATE users SET pin_hash=?, pin_fail=0, pin_locked_until=0 WHERE id=?`, [await hashSecret(b.newPin as string), a.user.id]);
      return json({ ok: true });
    }
  }
  return fail(404, 'not_found');
}

// hash giả để đăng nhập sai tài khoản tốn thời gian giống tài khoản thật
const DUMMY_HASH = await hashSecret('kamiaio-dummy-password-1');
