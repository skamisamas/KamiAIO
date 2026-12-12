// Tiện ích HTTP dùng chung cho các module server.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Db } from './sql.ts';
import type { ServerConfig } from './config.ts';

export interface Ctx {
  req: Request;
  url: URL;
  method: string;
  path: string;
  ip: string;
}

export interface App {
  db: Db;
  /** đường dẫn file DB (':memory:' khi test) */
  dbFile: string;
  cfg: ServerConfig;
  version: string;
  now(): number;
  limiter: RateLimiter;
}

export type Handler = (c: Ctx, app: App) => Promise<Response | null> | Response | null;

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

/** Lỗi: mã máy + khoá i18n để client hiển thị. */
export function fail(status: number, error: string, message = `err.${error}`, extra: Record<string, unknown> = {}): Response {
  return json({ error, message, ...extra }, status);
}

export async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 64 * 1024): Promise<T | null> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > maxBytes) return null;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return null;
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? (v as T) : null;
  } catch {
    return null;
  }
}

/** Giới hạn tần suất theo cửa sổ trượt đơn giản. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private now: () => number) {}

  /** true = cho qua; false = vượt giới hạn */
  allow(key: string, count: number, windowMs: number): boolean {
    const t = this.now();
    const arr = (this.hits.get(key) ?? []).filter((x) => t - x < windowMs);
    if (arr.length >= count) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(t);
    this.hits.set(key, arr);
    if (this.hits.size > 50_000) this.sweep(windowMs);
    return true;
  }

  private sweep(windowMs: number) {
    const t = this.now();
    for (const [k, arr] of this.hits) if (!arr.some((x) => t - x < windowMs)) this.hits.delete(k);
  }
}

export function sha256Hex(s: string | Uint8Array): string {
  return createHash('sha256').update(s).digest('hex');
}

export function randomToken(bytes = 32): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return Buffer.from(b).toString('hex');
}

/** So sánh chuỗi không lộ thời gian. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}
