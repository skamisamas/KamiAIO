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

export function createSession(app: App, userId: number, appVersion: string | null): string {
  const token = randomToken();
  const now = app.now();
  app.db.run(
    `INSERT INTO sessions(token_hash,user_id,created_at,expires_at,unlocked_until,last_seen,app_version) VALUES(?,?,?,?,0,?,?)`,
    [sha256Hex(token), userId, now, now + app.cfg.sessionDays * 86400_000, now, appVersion],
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
  const session = app.db.query<SessionRow, [string]>(`SELECT * FROM sessions WHERE token_hash=?`).get(hash);
  const now = app.now();
  if (!session || session.expires_at < now) {
    if (session) app.db.run(`DELETE FROM sessions WHERE token_hash=?`, [hash]);
    return fail(401, 'unauthorized', 'err.sessionExpired');
  }
  const user = app.db.query<UserRow, [number]>(`SELECT * FROM users WHERE id=?`).get(session.user_id);
  if (!user) return fail(401, 'unauthorized', 'err.unauthorized');
  if (now - session.last_seen > 60_000) app.db.run(`UPDATE sessions SET last_seen=? WHERE token_hash=?`, [now, hash]);
  const unlocked = session.unlocked_until > now;
  if (needUnlock && !unlocked) return fail(403, 'pin_required', 'err.pinRequired');
  return { user, session, unlocked };
}

export function ownedModules(app: App, userId: number): string[] {
  return app.db
    .query<{ module_id: string }, [number]>(`SELECT module_id FROM licenses WHERE user_id=? ORDER BY module_id`)
    .all(userId)
    .map((r) => r.module_id);
}

export function grantModule(app: App, userId: number, moduleId: string, source: string): void {
  app.db.run(`INSERT OR IGNORE INTO licenses(user_id,module_id,source,created_at) VALUES(?,?,?,?)`, [userId, moduleId, source, app.now()]);
}
