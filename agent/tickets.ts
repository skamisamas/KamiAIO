// Vé tải file một lần cho plugin trình duyệt.
// Plugin (origin chrome-extension://…) không được gọi /api/files; khi app gửi lệnh có url file của module,
// agent đổi url đó thành /dl/<vé> — vé ngẫu nhiên 32 byte, dùng một lần, hết hạn sau ttl.
import { randomBytes } from 'node:crypto';

export const TICKET_TTL_MS = 10 * 60_000;

interface Ticket {
  abs: string;
  name: string;
  expires: number;
}

export class Tickets {
  private map = new Map<string, Ticket>();
  constructor(private now: () => number = Date.now) {}

  issue(abs: string, name: string, ttlMs = TICKET_TTL_MS): string {
    this.sweep();
    const token = randomBytes(32).toString('base64url');
    this.map.set(token, { abs, name, expires: this.now() + ttlMs });
    return token;
  }

  /** Lấy và huỷ vé. null nếu sai / hết hạn. */
  take(token: string): { abs: string; name: string } | null {
    const t = this.map.get(token);
    if (!t) return null;
    this.map.delete(token);
    return t.expires >= this.now() ? { abs: t.abs, name: t.name } : null;
  }

  size(): number {
    this.sweep();
    return this.map.size;
  }

  private sweep() {
    const n = this.now();
    for (const [k, t] of this.map) if (t.expires < n) this.map.delete(k);
  }
}

/** "/api/files/<module>/read?path=…" (tương đối hoặc tuyệt đối) → { mod, path }; còn lại null. */
export function parseFileReadUrl(url: unknown): { mod: string; path: string } | null {
  if (typeof url !== 'string' || url.length > 4096) return null;
  let u: URL;
  try {
    u = new URL(url, 'http://127.0.0.1');
  } catch {
    return null;
  }
  const m = u.pathname.match(/^\/api\/files\/([a-z][a-z0-9-]{1,31})\/read$/);
  const path = u.searchParams.get('path');
  return m && path ? { mod: m[1]!, path } : null;
}
