// Phiên đăng nhập: tạo token, kiểm token, kiểm đã mở khoá PIN chưa.
import type { PublicUser } from '../../src/shared/contracts.ts';
import type { SessionRow, UserRow } from '../db.ts';
import { fail, randomToken, sha256Hex, type App, type Ctx } from '../http.ts';

export interface Authed {
  user: UserRow;
  session: SessionRow;
  unlocked: boolean;
}

export function publicUser(u: UserRow): PublicUser {
  return { id: u.id, email: u.email, username: u.username, createdAt: u.created_at };
}

export function createSession(app: App, userId: number, appVersion: string | null, kind: 'app' | 'web' = 'app', days = app.cfg.sessionDays): string {
  const token = randomToken();
  const now = app.now();
  app.db.run(
    `INSERT INTO sessions(token_hash,user_id,created_at,expires_at,unlocked_until,last_seen,app_version,kind) VALUES(?,?,?,?,0,?,?,?)`,
    [sha256Hex(token), userId, now, now + days * 86400_000, now, appVersion, kind],
  );
  return token;
}

function bearer(c: Ctx): string | null {
  const h = c.req.headers.get('authorization') ?? '';
  const m = h.match(/^Bearer\s+([a-f0-9]{64})$/i);
  return m ? m[1]!.toLowerCase() : null;
}

/** Trả Authed hoặc Response lỗi. needUnlock = bắt buộc đã nhập PIN. */
export function requireAuth(c: Ctx, app: App, needUnlock = false): Authed | Response {
  const token = bearer(c);
  if (!token) return fail(401, 'unauthorized', 'err.unauthorized');
  const hash = sha256Hex(token);
  const session = app.db.get<SessionRow>(`SELECT * FROM sessions WHERE token_hash=?`, [hash]);
  const now = app.now();
  // phiên web (cookie) không dùng được cho API của app: cookie bị lộ cũng không mua / tải module được
  if (!session || session.expires_at < now || session.kind === 'web') {
    if (session && session.kind !== 'web') app.db.run(`DELETE FROM sessions WHERE token_hash=?`, [hash]);
    return fail(401, 'unauthorized', 'err.sessionExpired');
  }
  const user = app.db.get<UserRow>(`SELECT * FROM users WHERE id=?`, [session.user_id]);
  if (!user) return fail(401, 'unauthorized', 'err.unauthorized');
  // 0.8.0: tài khoản đang bị khoá tạm (abuse.ts) → không dùng được gì, nhưng không mất phiên ở agent (mã khác 'unauthorized')
  const ban = app.db.get<{ until: number }>(`SELECT until FROM user_bans WHERE user_id=? AND until>?`, [user.id, now]);
  if (ban) return fail(403, 'suspended', 'auth.err.suspended', { until: ban.until });
  if (now - session.last_seen > 60_000) app.db.run(`UPDATE sessions SET last_seen=? WHERE token_hash=?`, [now, hash]);
  const unlocked = session.unlocked_until > now;
  if (needUnlock && !unlocked) return fail(403, 'pin_required', 'err.pinRequired');
  return { user, session, unlocked };
}

export function ownedModules(app: App, userId: number): string[] {
  return app.db
    .all<{ module_id: string }>(`SELECT module_id FROM licenses WHERE user_id=? ORDER BY module_id`, [userId])
    .map((r) => r.module_id);
}

export function grantModule(app: App, userId: number, moduleId: string, source: string): void {
  app.db.run(`INSERT OR IGNORE INTO licenses(user_id,module_id,source,created_at) VALUES(?,?,?,?)`, [userId, moduleId, source, app.now()]);
}
