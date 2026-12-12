// KamiAIO host server: nối các module lại. Chạy: bun server/index.ts
import { join } from 'node:path';
import { loadServerConfig, type ServerConfig } from './config.ts';
import { openDb } from './db.ts';
import { fail, RateLimiter, type App, type Ctx, type Handler } from './http.ts';
import * as auth from './modules/auth.ts';
import * as catalog from './modules/catalog.ts';
import * as pay from './modules/pay.ts';
import * as plan from './modules/plan.ts';
import * as admin from './admin.ts';
import * as pages from './pages.ts';
import * as release from './release.ts';
import * as site from './site.ts';
import { VERSION } from '../src/shared/app-version.ts';
import { listen, type Listening } from './serve.ts';
import { SQL_ENGINE } from './sql.ts';

// admin trước pay: pay trả 404 cho mọi /api/admin/* lạ
const HANDLERS: Handler[] = [catalog.handle, plan.handle, auth.handle, admin.handle, pay.handle, release.handle, pages.handle, site.handle];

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
    // webhook thanh toán không tính vào giới hạn chung (SePay có thể gửi dồn); file tĩnh của trang web (ảnh, css, font — một
    // trang tải ~20 file, đọc từ bộ nhớ) cũng không tính
    const exempt = c.path === '/api/pay/sepay-webhook' || (c.method === 'GET' && (c.path.startsWith('/site/') || c.path === '/favicon.ico'));
    if (!exempt && !app.limiter.allow(`all:${ip}`, app.cfg.rateLimitCount, app.cfg.rateLimitWindowSec * 1000)) {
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
/** IP thật của khách. Chỉ đọc header của proxy khi trust_proxy bật, và (nếu có trusted_proxies) khi kết nối thật sự
 *  đến từ proxy đó — máy chủ PikaMC mở cổng ra ngoài, ai gọi thẳng cổng mà tự đặt header thì không được tin.
 *  X-Forwarded-For: lấy phần tử cuối (do proxy gần nhất thêm vào); các phần tử trước là do khách tự gửi. */
export function clientIp(req: Request, peer: string, trust: string, trusted: string[] = []): string {
  const bare = peer.replace(/^::ffff:/, '');
  if (trusted.length && !trusted.includes(bare) && !trusted.includes(peer)) return bare;
  if (trust === 'cloudflare') return req.headers.get('cf-connecting-ip')?.trim() || bare;
  if (trust === 'yes') {
    const real = req.headers.get('x-real-ip')?.trim();
    const xff = req.headers.get('x-forwarded-for')?.split(',').map((x) => x.trim()).filter(Boolean) ?? [];
    return xff[xff.length - 1] || real || bare;
  }
  return bare;
}

export function startServer(app: App, port = app.cfg.port, hostname = '0.0.0.0'): Promise<Listening> {
  // sau proxy mà chưa khai báo trusted_proxies: in vài IP kết nối đầu để chủ chép vào config
  const seen = new Set<string>();
  const hint = app.cfg.trustProxy !== 'no' && !app.cfg.trustedProxies.length;
  return listen((req, peer) => {
    // log_requests = yes: ghi phương thức + đường dẫn + IP (không header, không body) để dò proxy
    if (app.cfg.logRequests) console.log(`[host] ${req.method} ${new URL(req.url).pathname} from ${peer.replace(/^::ffff:/, '')}`);
    if (hint && seen.size < 5 && !seen.has(peer)) {
      seen.add(peer);
      console.log(`[host] peer ${peer.replace(/^::ffff:/, '')} (put your proxy's IP in trusted_proxies)`);
    }
    return handleRequest(app, req, clientIp(req, peer, app.cfg.trustProxy, app.cfg.trustedProxies));
  }, port, hostname, app.cfg.logRequests);
}

if (import.meta.main) {
  const cfg = loadServerConfig();
  const app = createApp(cfg);
  const srv = await startServer(app);
  console.log(`[host] KamiAIO host ${VERSION} on :${srv.port} (public ${cfg.publicUrl}) sqlite=${SQL_ENGINE} config=${cfg.file}`);
}
