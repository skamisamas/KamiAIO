// 0.8.0: chống lạm dụng dùng thử — giới hạn tài khoản theo IP, danh sách đen / trắng, khoá tài khoản.
// Dùng chung cho API của app và trang web (0.8.1). Thông báo lỗi cho người dùng luôn chung chung (không nói cách phát hiện).
// Cảnh báo: mạng di động / CGNAT dùng chung một IP cho nhiều người → "ban" có thể khoá nhầm (xem server/README.md).
import type { App } from '../http.ts';

const DAY = 86400_000;
/** thời gian giữ dữ liệu chống lạm dụng — khớp với văn bản quyền riêng tư (legal.privacy) */
export const LOGIN_IP_KEEP_DAYS = 90;
export const FLAG_KEEP_DAYS = 180;

function norm(ip: string): string {
  return ip.replace(/^::ffff:/, '').trim();
}

export function whitelisted(app: App, ip: string): boolean {
  return app.cfg.ipWhitelist.includes(norm(ip));
}

export function ipBlocked(app: App, ip: string): boolean {
  if (whitelisted(app, ip)) return false;
  return !!app.db.get(`SELECT 1 FROM ip_blacklist WHERE ip=?`, [norm(ip)]);
}

/** Đánh dấu để admin xem (mỗi IP + loại tối đa một lần / ngày). */
export function flag(app: App, ip: string, kind: string, detail: string): void {
  const now = app.now();
  if (app.db.get(`SELECT 1 FROM abuse_flags WHERE ip=? AND kind=? AND at>?`, [norm(ip), kind, now - DAY])) return;
  // giữ 180 ngày (điều khoản quyền riêng tư)
  app.db.run(`DELETE FROM abuse_flags WHERE at<?`, [now - FLAG_KEEP_DAYS * DAY]);
  app.db.run(`INSERT INTO abuse_flags(ip,kind,detail,at) VALUES(?,?,?,?)`, [norm(ip), kind, detail.slice(0, 200), now]);
  console.warn(`[abuse] ${kind} from ${norm(ip)}: ${detail}`);
}

/** Được tạo thêm tài khoản từ IP này không (đã trừ danh sách trắng / đen). */
export function registerAllowed(app: App, ip: string): boolean {
  if (whitelisted(app, ip)) return true;
  if (ipBlocked(app, ip)) return false;
  const max = app.cfg.maxAccountsPerIp;
  if (max <= 0) return true;
  const since = app.now() - app.cfg.accountIpWindowDays * DAY;
  const n = app.db.get<{ n: number }>(`SELECT COUNT(*) n FROM users WHERE reg_ip=? AND created_at>?`, [norm(ip), since])!.n;
  if (n >= max) {
    flag(app, ip, 'accounts', `${n + 1} sign-ups in ${app.cfg.accountIpWindowDays} days`);
    return false;
  }
  return true;
}

export interface Ban {
  until: number;
  reason: string;
}

export function userBan(app: App, userId: number): Ban | null {
  const b = app.db.get<Ban>(`SELECT until, reason FROM user_bans WHERE user_id=?`, [userId]);
  return b && b.until > app.now() ? b : null;
}

export function banUser(app: App, userId: number, days: number, reason: string): number {
  const until = app.now() + days * DAY;
  app.db.run(
    `INSERT INTO user_bans(user_id,until,reason,at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET until=excluded.until, reason=excluded.reason, at=excluded.at`,
    [userId, until, reason.slice(0, 200), app.now()],
  );
  // đăng xuất mọi nơi
  app.db.run(`DELETE FROM sessions WHERE user_id=?`, [userId]);
  return until;
}

export function unbanUser(app: App, userId: number): void {
  app.db.run(`DELETE FROM user_bans WHERE user_id=?`, [userId]);
}

export function blockIp(app: App, ip: string, reason: string): void {
  app.db.run(`INSERT INTO ip_blacklist(ip,reason,at) VALUES(?,?,?) ON CONFLICT(ip) DO UPDATE SET reason=excluded.reason`, [norm(ip), reason.slice(0, 200), app.now()]);
}

export function unblockIp(app: App, ip: string): void {
  app.db.run(`DELETE FROM ip_blacklist WHERE ip=?`, [norm(ip)]);
  // xoá lịch sử đăng nhập của IP: không thì lần đăng nhập kế tiếp lại vượt ngưỡng và bị chặn ngay
  app.db.run(`DELETE FROM login_ips WHERE ip=?`, [norm(ip)]);
}

/**
 * Ghi một lần đăng nhập thành công. Quá `max_logins_per_ip` tài khoản khác nhau / IP trong cửa sổ →
 * `flag` (chỉ đánh dấu) hoặc `ban` (chặn IP vĩnh viễn + khoá các tài khoản đó `ban_days` ngày).
 * Trả 'banned' khi lần đăng nhập này phải bị từ chối.
 */
export function noteLogin(app: App, ip: string, userId: number): 'ok' | 'banned' {
  const now = app.now();
  const addr = norm(ip);
  app.db.run(`INSERT INTO login_ips(ip,user_id,at) VALUES(?,?,?) ON CONFLICT(ip,user_id) DO UPDATE SET at=excluded.at`, [addr, userId, now]);
  // IP đăng nhập giữ 90 ngày (điều khoản quyền riêng tư)
  app.db.run(`DELETE FROM login_ips WHERE at<?`, [now - LOGIN_IP_KEEP_DAYS * DAY]);
  const max = app.cfg.maxLoginsPerIp;
  if (whitelisted(app, addr) || max <= 0) return 'ok';
  const since = now - app.cfg.loginIpWindowDays * DAY;
  const users = app.db.all<{ user_id: number }>(`SELECT user_id FROM login_ips WHERE ip=? AND at>?`, [addr, since]);
  if (users.length <= max) return 'ok';
  const detail = `${users.length} accounts in ${app.cfg.loginIpWindowDays} days`;
  if (app.cfg.ipAbuseAction !== 'ban') {
    flag(app, addr, 'logins', detail);
    return 'ok';
  }
  app.db.tx(() => {
    blockIp(app, addr, detail);
    for (const u of users) banUser(app, u.user_id, app.cfg.banDays, 'shared_ip');
  });
  flag(app, addr, 'banned', detail);
  return 'banned';
}
