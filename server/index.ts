// KamiAIO host server: nối các module lại. Chạy: bun server/index.ts
import { join } from 'node:path';
import { loadServerConfig, type ServerConfig } from './config.ts';
import { openDb } from './db.ts';
import { fail, RateLimiter, type App, type Ctx, type Handler } from './http.ts';
import * as auth from './modules/auth.ts';
import * as catalog from './modules/catalog.ts';
import * as pay from './modules/pay.ts';
import * as admin from './admin.ts';
import * as pages from './pages.ts';
import * as release from './release.ts';
import { VERSION } from '../src/shared/app-version.ts';
import { listen, type Listening } from './serve.ts';
import { SQL_ENGINE } from './sql.ts';

// admin trước pay: pay trả 404 cho mọi /api/admin/* lạ
const HANDLERS: Handler[] = [catalog.handle, auth.handle, admin.handle, pay.handle, release.handle, pages.handle];

export function createApp(cfg: ServerConfig, opts: { dbFile?: string; now?: () => number } = {}): App {
  const now = opts.now ?? (() => Date.now());
  const dbFile = opts.dbFile ?? join(cfg.dataDir, 'kamiaio.db');
  return {
    db: openDb(dbFile),
    dbFile,
    cfg,
    version: VERSION,
    now,
    limiter: new RateLimiter(now),
  };
}

export async function handleRequest(app: App, req: Request, ip: string): Promise<Response> {
  const url = new URL(req.url);
  const c: Ctx = { req, url, method: req.method, path: url.pathname, ip };
  let res: Response | null = null;
  try {
    // webhook thanh toán không tính vào giới hạn chung (SePay có thể gửi dồn)
    if (c.path !== '/api/pay/sepay-webhook' && !app.limiter.allow(`all:${ip}`, app.cfg.rateLimitCount, app.cfg.rateLimitWindowSec * 1000)) {
      res = fail(429, 'rate_limited', 'err.rateLimited', { retryAfterSec: app.cfg.rateLimitWindowSec });
    } else {
      for (const h of HANDLERS) {
        res = await h(c, app);
        if (res) break;
      }
    }
  } catch (e) {
    console.error('[host] error', c.method, c.path, e);
    res = fail(500, 'server_error', 'err.server');
  }
  res ??= fail(404, 'not_found');
  res.headers.set('x-app-version', app.version);
  res.headers.set('x-public-url', app.cfg.publicUrl);
  return res;
}

/** IP thật của người dùng. Chỉ tin header của proxy khi config bật `trust_proxy` (cloudflare / yes). */
export function clientIp(req: Request, peer: string, trust: string): string {
  if (trust === 'cloudflare') return req.headers.get('cf-connecting-ip')?.trim() || peer;
  if (trust === 'yes') return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || peer;
  return peer;
}

export function startServer(app: App, port = app.cfg.port, hostname = '0.0.0.0'): Promise<Listening> {
  return listen((req, peer) => handleRequest(app, req, clientIp(req, peer, app.cfg.trustProxy)), port, hostname);
}

if (import.meta.main) {
  const cfg = loadServerConfig();
  const app = createApp(cfg);
  const srv = await startServer(app);
  console.log(`[host] KamiAIO host ${VERSION} on :${srv.port} (public ${cfg.publicUrl}) sqlite=${SQL_ENGINE} config=${cfg.file}`);
}
