// Quản trị máy chủ cho chủ: chỉ mở khi config.txt có `admin_key` (≥ 24 ký tự). Mọi API cần header `x-admin-key`.
// Sai khoá 5 lần / 10 phút / IP → chặn tạm. Trang /admin chỉ là khung tĩnh, dữ liệu lấy qua API bằng khoá chủ nhập.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { listSupport, purgeSupport, replySupport } from './support.ts';
import { setConfigLine } from '../src/shared/configtxt.ts';
import { isValidModuleId } from '../src/shared/version.ts';
import { listBackups, makeBackup, restoreBackup } from './backup.ts';
import { fail, json, readJson, safeEqual, type App, type Ctx } from './http.ts';
import { ADMIN_HTML, ADMIN_JS } from './pages.ts';
import { latestRelease } from './release.ts';
import { SQL_ENGINE } from './sql.ts';
import { listPublished } from './modules/catalog.ts';
import { grantModule } from './modules/session.ts';
import { banUser, blockIp, unbanUser, unblockIp } from './modules/abuse.ts';
import { extendPlan, myPlans, usableModules } from './modules/plan.ts';

export const MIN_ADMIN_KEY = 24;
const FAIL_MAX = 5;
const FAIL_WINDOW = 10 * 60_000;
const fails = new Map<string, number[]>();
const started = Date.now();

export function adminEnabled(app: App): boolean {
  return app.cfg.adminKey.length >= MIN_ADMIN_KEY;
}

/** true = IP này đang bị chặn vì sai khoá quá nhiều. */
export function adminBlocked(ip: string, now: number): boolean {
  const arr = (fails.get(ip) ?? []).filter((t) => now - t < FAIL_WINDOW);
  fails.set(ip, arr);
  return arr.length >= FAIL_MAX;
}

function noteFail(ip: string, now: number) {
  const arr = (fails.get(ip) ?? []).filter((t) => now - t < FAIL_WINDOW);
  arr.push(now);
  fails.set(ip, arr);
  if (fails.size > 10_000) fails.clear();
}

export function resetAdminFails() {
  fails.clear();
}

const PAGE_HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
};

type Body = Record<string, unknown>;

export async function handle(c: Ctx, app: App): Promise<Response | null> {
  const isPage = c.path === '/admin' || c.path === '/admin.js';
  // /api/admin/grant cũ (theo admin_users) nằm ở pay.ts
  if (!isPage && (!c.path.startsWith('/api/admin/') || c.path === '/api/admin/grant')) return null;
  if (!adminEnabled(app)) return fail(404, 'not_found');
  if (c.method === 'GET' && c.path === '/admin') return new Response(ADMIN_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', ...PAGE_HEADERS } });
  if (c.method === 'GET' && c.path === '/admin.js') return new Response(ADMIN_JS, { headers: { 'content-type': 'text/javascript; charset=utf-8', ...PAGE_HEADERS } });
  if (isPage) return fail(405, 'bad_request');

  const now = app.now();
  if (adminBlocked(c.ip, now)) return fail(429, 'rate_limited', 'err.rateLimited', { retryAfterSec: FAIL_WINDOW / 1000 });
  const key = c.req.headers.get('x-admin-key') ?? '';
  if (!safeEqual(key, app.cfg.adminKey)) {
    noteFail(c.ip, now);
    console.warn(`[host] admin: wrong key from ${c.ip}`);
    return fail(401, 'unauthorized', 'err.unauthorized');
  }
  const route = `${c.method} ${c.path}`;

  switch (route) {
    case 'GET /api/admin/stats': {
      const n = (sql: string, p: (string | number)[] = []) => app.db.get<{ n: number }>(sql, p)?.n ?? 0;
      const backups = listBackups(app);
      const rel = await latestRelease(app).catch(() => null);
      return json({
        version: app.version,
        sqlite: SQL_ENGINE,
        runtime: typeof (globalThis as { Bun?: unknown }).Bun !== 'undefined' ? 'bun' : `node ${process.versions.node}`,
        uptimeSec: Math.round((Date.now() - started) / 1000),
        users: n('SELECT COUNT(*) n FROM users'),
        activeDay: n('SELECT COUNT(DISTINCT user_id) n FROM sessions WHERE last_seen>?', [now - 86400_000]),
        ordersPaid: n(`SELECT COUNT(*) n FROM orders WHERE status='paid'`),
        ordersPending: n(`SELECT COUNT(*) n FROM orders WHERE status='pending' AND expires_at>?`, [now]),
        revenue: n(`SELECT COALESCE(SUM(amount),0) n FROM orders WHERE status='paid'`),
        modules: listPublished(app).map((p) => ({ id: p.manifest.id, version: p.manifest.version, price: app.cfg.modulePrice(p.manifest.id) })),
        backups: backups.length,
        lastBackup: backups[0] ?? null,
        release: rel ? { version: rel.version, size: rel.size, sha256: rel.sha256 } : null,
        announcement: app.cfg.announcement,
        publicUrl: app.cfg.publicUrl,
      });
    }

    case 'GET /api/admin/users': {
      const q = (c.url.searchParams.get('q') ?? '').trim().slice(0, 80);
      const like = `%${q.replace(/[%_\\]/g, (x) => '\\' + x)}%`;
      const rows = app.db.all<{ id: number; username: string; email: string; created_at: number }>(
        `SELECT id, username, email, created_at FROM users WHERE username LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' ORDER BY id DESC LIMIT 50`,
        [like, like],
      );
      return json({
        users: rows.map((u) => ({
          ...u,
          owned: usableModules(app, u.id),
          plans: myPlans(app, u.id),
          ban: app.db.get<{ until: number; reason: string }>(`SELECT until, reason FROM user_bans WHERE user_id=? AND until>?`, [u.id, now]) ?? null,
        })),
      });
    }

    case 'POST /api/admin/user/grant':
    case 'POST /api/admin/user/revoke': {
      const b = await readJson<Body>(c.req);
      if (!b || typeof b.username !== 'string' || !isValidModuleId(b.moduleId)) return fail(400, 'bad_request');
      const u = app.db.get<{ id: number }>(`SELECT id FROM users WHERE username=? COLLATE NOCASE`, [b.username]);
      if (!u) return fail(404, 'not_found');
      if (route.endsWith('grant')) grantModule(app, u.id, b.moduleId as string, 'admin');
      else app.db.run(`DELETE FROM licenses WHERE user_id=? AND module_id=?`, [u.id, b.moduleId as string]);
      console.log(`[host] admin: ${route.endsWith('grant') ? 'grant' : 'revoke'} ${b.moduleId} for user #${u.id}`);
      return json({ ok: true, owned: usableModules(app, u.id) });
    }

    // ---- 0.8.2: hộp thư hỗ trợ ----
    case 'GET /api/admin/support': {
      purgeSupport(app);
      return json({ messages: listSupport(app, c.url.searchParams.get('all') !== '1') });
    }
    case 'POST /api/admin/support/reply': {
      const b = await readJson<Body>(c.req);
      const id = Number(b?.id);
      if (!b || !Number.isInteger(id) || id <= 0) return fail(400, 'bad_request');
      if (!replySupport(app, id, typeof b.reply === 'string' ? b.reply : '', b.done !== false)) return fail(404, 'not_found');
      console.log(`[host] admin: support #${id} answered`);
      return json({ ok: true });
    }

    // ---- 0.8.0: gói + chống lạm dụng ----
    case 'GET /api/admin/abuse': {
      return json({
        blacklist: app.db.all(`SELECT ip, reason, at FROM ip_blacklist ORDER BY at DESC LIMIT 200`),
        bans: app.db.all(
          `SELECT u.username, u.email, b.until, b.reason, b.at FROM user_bans b JOIN users u ON u.id=b.user_id WHERE b.until>? ORDER BY b.at DESC LIMIT 200`,
          [now],
        ),
        flags: app.db.all(`SELECT ip, kind, detail, at FROM abuse_flags ORDER BY at DESC LIMIT 100`),
        settings: {
          action: app.cfg.ipAbuseAction,
          maxAccountsPerIp: app.cfg.maxAccountsPerIp,
          maxLoginsPerIp: app.cfg.maxLoginsPerIp,
          banDays: app.cfg.banDays,
          whitelist: app.cfg.ipWhitelist,
        },
      });
    }

    case 'POST /api/admin/ip/block':
    case 'POST /api/admin/ip/unblock': {
      const b = await readJson<Body>(c.req);
      const ip = typeof b?.ip === 'string' ? b.ip.trim() : '';
      if (!/^[0-9a-fA-F:.]{2,45}$/.test(ip)) return fail(400, 'bad_request');
      if (route.endsWith('unblock')) unblockIp(app, ip);
      else blockIp(app, ip, typeof b?.reason === 'string' && b.reason.trim() ? b.reason.trim() : 'admin');
      console.log(`[host] admin: ${route.endsWith('unblock') ? 'unblock' : 'block'} ip ${ip}`);
      return json({ ok: true });
    }

    case 'POST /api/admin/user/ban':
    case 'POST /api/admin/user/unban':
    case 'POST /api/admin/user/plan':
    case 'POST /api/admin/trial/reset': {
      const b = await readJson<Body>(c.req);
      if (!b || typeof b.username !== 'string') return fail(400, 'bad_request');
      const u = app.db.get<{ id: number; device_id: string | null }>(`SELECT id, device_id FROM users WHERE username=? COLLATE NOCASE`, [b.username.trim()]);
      if (!u) return fail(404, 'not_found');
      if (route.endsWith('/unban')) {
        unbanUser(app, u.id);
        console.log(`[host] admin: unban user #${u.id}`);
        return json({ ok: true });
      }
      if (route.endsWith('/ban')) {
        const days = Number(b.days ?? app.cfg.banDays);
        if (!Number.isFinite(days) || days <= 0 || days > 3650) return fail(400, 'bad_request');
        const until = banUser(app, u.id, days, typeof b.reason === 'string' && b.reason.trim() ? b.reason.trim() : 'admin');
        console.log(`[host] admin: ban user #${u.id} for ${days} days`);
        return json({ ok: true, until });
      }
      if (route.endsWith('/plan')) {
        const days = Number(b.days);
        const scope = typeof b.plan === 'string' && /^[a-z]{2,16}$/.test(b.plan) ? b.plan : app.cfg.planScope;
        if (!Number.isFinite(days) || days === 0 || Math.abs(days) > 3650) return fail(400, 'bad_request');
        const exp = extendPlan(app, u.id, scope, days, 'admin');
        console.log(`[host] admin: plan ${scope} ${days > 0 ? '+' : ''}${days} days for user #${u.id}`);
        return json({ ok: true, expiresAt: exp, plans: myPlans(app, u.id) });
      }
      // trial/reset: xoá dấu dùng thử của tài khoản và của máy nó dùng gần nhất
      app.db.run(`DELETE FROM trial_claims WHERE user_id=? OR (device_id IS NOT NULL AND device_id=?)`, [u.id, u.device_id ?? '']);
      console.log(`[host] admin: reset trial for user #${u.id}`);
      return json({ ok: true });
    }

    case 'GET /api/admin/orders': {
      const rows = app.db.all<Record<string, unknown>>(
        `SELECT o.code, o.module_id, o.amount, o.status, o.created_at, o.paid_at, u.username FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.created_at DESC LIMIT 50`,
      );
      return json({ orders: rows });
    }

    case 'GET /api/admin/backups':
      return json({ backups: listBackups(app), keep: app.cfg.backupKeep, everyHours: app.cfg.backupHours });

    case 'POST /api/admin/backup': {
      const b = makeBackup(app);
      console.log(`[host] admin: backup ${b.name}`);
      return json({ ok: true, backup: b });
    }

    case 'POST /api/admin/restore': {
      const b = await readJson<Body>(c.req);
      if (!b || typeof b.name !== 'string') return fail(400, 'bad_request');
      const r = restoreBackup(app, b.name);
      if (!r.ok) return fail(400, r.error);
      console.log(`[host] admin: restored ${b.name} (previous state saved as ${r.before})`);
      return json(r);
    }

    case 'POST /api/admin/announcement': {
      const b = await readJson<Body>(c.req);
      if (!b || typeof b.text !== 'string') return fail(400, 'bad_request');
      const text = b.text.replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
      const file = app.cfg.file;
      if (!existsSync(file)) return fail(409, 'no_config');
      // chỉ thay đúng dòng announcement, giữ nguyên mọi dòng khác (kể cả khoá bí mật)
      writeFileSync(file, setConfigLine(readFileSync(file, 'utf8'), 'announcement', text));
      app.cfg.raw.set('announcement', text);
      app.cfg.announcement = text;
      return json({ ok: true, announcement: text });
    }
  }
  return fail(404, 'not_found');
}
