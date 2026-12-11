// KamiAIO host server: nối các module lại. Chạy: bun server/index.ts
import { join } from 'node:path';
import { loadServerConfig, type ServerConfig } from './config.ts';
import { openDb } from './db.ts';
import { fail, RateLimiter, type App, type Ctx, type Handler } from './http.ts';
import * as auth from './modules/auth.ts';
import * as catalog from './modules/catalog.ts';
import * as pay from './modules/pay.ts';
import { VERSION } from '../src/shared/app-version.ts';

const HANDLERS: Handler[] = [catalog.handle, auth.handle, pay.handle];

export function createApp(cfg: ServerConfig, opts: { dbFile?: string; now?: () => number } = {}): App {
  const now = opts.now ?? (() => Date.now());
  return {
    db: openDb(opts.dbFile ?? join(cfg.dataDir, 'kamiaio.db')),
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

export function startServer(app: App, port = app.cfg.port, hostname = '0.0.0.0') {
  return Bun.serve({
    port,
    hostname,
    fetch(req, server) {
      const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || server.requestIP(req)?.address || '?';
      return handleRequest(app, req, ip);
    },
  });
}

if (import.meta.main) {
  const cfg = loadServerConfig();
  const app = createApp(cfg);
  const srv = startServer(app);
  console.log(`[host] KamiAIO host ${VERSION} on :${srv.port} (public ${cfg.publicUrl}) config=${cfg.file}`);
}
