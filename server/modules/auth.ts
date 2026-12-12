// Đăng ký / đăng nhập / PIN / đổi mật khẩu / đăng xuất.
import { checkEmail, checkPassword, checkPin, checkUsername, normalizeEmail } from '../../src/shared/validate.ts';
import { compareVersions } from '../../src/shared/version.ts';
import type { UserRow } from '../db.ts';
import { fail, json, readJson, sha256Hex, type App, type Ctx } from '../http.ts';
import { hashSecret, needsRehash, verifySecret } from '../pw.ts';
import { createSession, grantModule, ownedModules, publicUser, requireAuth } from './session.ts';

type Body = Record<string, unknown>;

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
      if (!b) return fail(400, 'bad_request');
      const err = checkEmail(b.email) ?? checkUsername(b.username) ?? checkPassword(b.password) ?? checkPin(b.pin);
      if (err) return fail(400, 'invalid', err);
      const email = normalizeEmail(b.email as string);
      const username = b.username as string;
      const exists = app.db.get<{ email: string; username: string }>(`SELECT email, username FROM users WHERE email=? OR username=? COLLATE NOCASE`, [email, username]);
      if (exists) return fail(409, 'taken', exists.email === email ? 'auth.err.emailTaken' : 'auth.err.usernameTaken');
      const passHash = await hashSecret(b.password as string);
      const pinHash = await hashSecret(b.pin as string);
      const res = app.db.run(`INSERT INTO users(email,username,pass_hash,pin_hash,created_at) VALUES(?,?,?,?,?)`, [email, username, passHash, pinHash, app.now()]);
      const userId = Number(res.lastInsertRowid);
      for (const m of app.cfg.defaultModules) grantModule(app, userId, m, 'default');
      const token = createSession(app, userId, c.req.headers.get('x-app-version'));
      // vừa tạo PIN xong thì coi như đã mở khoá
      app.db.run(`UPDATE sessions SET unlocked_until=? WHERE token_hash=?`, [app.now() + app.cfg.pinUnlockHours * 3600_000, sha256Hex(token)]);
      const user = app.db.get<UserRow>(`SELECT * FROM users WHERE id=?`, [userId])!;
      return json({ token, user: publicUser(user), unlocked: true, owned: ownedModules(app, userId) }, 201);
    }

    case 'POST /api/auth/login': {
      const lim = authLimited(c, app) ?? appVersionOk(c, app);
      if (lim) return lim;
      const b = await readJson<Body>(c.req);
      if (!b || typeof b.login !== 'string' || typeof b.password !== 'string') return fail(400, 'bad_request');
      const login = b.login.trim();
      const user = app.db.get<UserRow>(`SELECT * FROM users WHERE email=? OR username=? COLLATE NOCASE`, [normalizeEmail(login), login]);
      // luôn chạy verify để không lộ "tài khoản có tồn tại" qua thời gian phản hồi
      const ok = user ? await verifySecret(b.password, user.pass_hash) : (await verifySecret(b.password, DUMMY_HASH), false);
      if (!user || !ok) return fail(401, 'bad_login', 'auth.err.badLogin');
      // hash cũ (argon2 của Bun) → băm lại bằng scrypt để máy chủ Node cũng kiểm được
      if (needsRehash(user.pass_hash)) app.db.run(`UPDATE users SET pass_hash=? WHERE id=?`, [await hashSecret(b.password), user.id]);
      const token = createSession(app, user.id, c.req.headers.get('x-app-version'));
      return json({ token, user: publicUser(user), unlocked: false, owned: ownedModules(app, user.id) });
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
      return json({ user: publicUser(a.user), unlocked: a.unlocked, owned: ownedModules(app, a.user.id) });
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
