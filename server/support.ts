// Hộp thư hỗ trợ (0.8.2): người dùng gửi ở trang web /support (kể cả khi chưa đăng nhập / bị khoá / IP bị chặn — đó là lúc cần
// hỗ trợ nhất), chủ đọc và trả lời ở /admin. Không gửi mail (chưa có SMTP): người đã đăng nhập thấy câu trả lời ở /support,
// người chưa đăng nhập được chủ trả lời qua email họ để lại.
import type { App } from './http.ts';
import { checkEmail, normalizeEmail } from '../src/shared/validate.ts';

export const SUPPORT_TOPICS = ['payment', 'account', 'bug', 'other'] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];
export const SUPPORT_MAX_BODY = 2000;
/** mỗi IP tối đa bấy nhiêu tin / ngày (chống spam hộp thư) */
export const SUPPORT_PER_IP_DAY = 8;

export interface SupportRow {
  id: number;
  user_id: number | null;
  email: string;
  topic: string;
  body: string;
  order_code: string | null;
  ip: string;
  at: number;
  status: string;
  reply: string | null;
  replied_at: number | null;
}

export type SupportResult = { ok: true; id: number } | { ok: false; error: 'email' | 'topic' | 'body' | 'limit' };

export function addSupport(
  app: App,
  m: { userId: number | null; email: string; topic: string; body: string; orderCode?: string; ip: string },
): SupportResult {
  if (checkEmail(m.email)) return { ok: false, error: 'email' };
  if (!(SUPPORT_TOPICS as readonly string[]).includes(m.topic)) return { ok: false, error: 'topic' };
  const body = m.body.replace(/\r\n/g, '\n').trim();
  if (body.length < 5 || body.length > SUPPORT_MAX_BODY) return { ok: false, error: 'body' };
  const ip = m.ip.replace(/^::ffff:/, '');
  const now = app.now();
  const n = app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM support_msgs WHERE ip=? AND at>?`, [ip, now - 86400_000])!.n;
  if (n >= SUPPORT_PER_IP_DAY) return { ok: false, error: 'limit' };
  const code = (m.orderCode ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24) || null;
  const r = app.db.run(`INSERT INTO support_msgs(user_id,email,topic,body,order_code,ip,at) VALUES(?,?,?,?,?,?,?)`, [
    m.userId, normalizeEmail(m.email), m.topic, body, code, ip, now,
  ]);
  return { ok: true, id: Number(r.lastInsertRowid) };
}

export function mySupport(app: App, userId: number): SupportRow[] {
  return app.db.all<SupportRow>(`SELECT * FROM support_msgs WHERE user_id=? ORDER BY at DESC LIMIT 20`, [userId]);
}

export function listSupport(app: App, openOnly: boolean): (SupportRow & { username: string | null })[] {
  return app.db.all(
    `SELECT s.*, u.username FROM support_msgs s LEFT JOIN users u ON u.id=s.user_id ${openOnly ? `WHERE s.status='open'` : ''} ORDER BY s.at DESC LIMIT 200`,
  );
}

export function replySupport(app: App, id: number, reply: string, done: boolean): boolean {
  const text = reply.trim().slice(0, SUPPORT_MAX_BODY);
  const r = app.db.run(`UPDATE support_msgs SET reply=COALESCE(NULLIF(?, ''), reply), replied_at=CASE WHEN ?<>'' THEN ? ELSE replied_at END, status=? WHERE id=?`, [
    text, text, app.now(), done ? 'done' : 'open', id,
  ]);
  return Number(r.changes) > 0;
}

/** Xoá tin cũ hơn 1 năm (dữ liệu cá nhân không giữ mãi). */
export function purgeSupport(app: App): void {
  app.db.run(`DELETE FROM support_msgs WHERE at<?`, [app.now() - 365 * 86400_000]);
}
