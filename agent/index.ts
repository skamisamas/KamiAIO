// KamiAIO agent — chương trình chạy trên máy người dùng (đóng thành KamiAIO.exe).
// Phục vụ giao diện app, module, ngôn ngữ; giữ kết nối host; quản lý file; chạy ffmpeg; WebSocket cho plugin.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import type { ServerWebSocket } from 'bun';
import type { AgentStatus, WsMessage } from '../src/shared/contracts.ts';
import { VERSION } from '../src/shared/app-version.ts';
import { safeName } from '../src/shared/validate.ts';
import { isValidModuleId } from '../src/shared/version.ts';
import { loadAgentConfig, saveConfigValue, type AgentConfig } from './config.ts';
import { HostLink, sessionFilePath } from './hostlink.ts';
import { FileSpace, serveFile } from './files.ts';
import { Jobs } from './jobs.ts';
import { extractAudio, ffmpegAvailable } from './ffmpeg.ts';
import { ModuleStore } from './modules.ts';
import { LangStore } from './lang.ts';
import { openFolder, openUrl } from './open.ts';
import { Tickets, parseFileReadUrl } from './tickets.ts';

interface WsData {
  role: 'ui' | 'connector' | 'unknown';
  name: string;
  since: number;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const err = (status: number, error: string, message = `err.${error}`, extra: Record<string, unknown> = {}) => json({ error, message, ...extra }, status);

async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    const v = await req.json();
    return (v && typeof v === 'object' ? v : {}) as T;
  } catch {
    return {} as T;
  }
}

export interface AgentHandle {
  port: number;
  url: string;
  stop(): void;
  cfg: AgentConfig;
}

export async function startAgent(cfgIn?: AgentConfig): Promise<AgentHandle> {
  const cfg = cfgIn ?? loadAgentConfig();
  const kamiDir = join(cfg.homeDir, '.kami');
  mkdirSync(kamiDir, { recursive: true });

  // ---- host (thật hoặc host thử chạy kèm) ----
  let hostUrl = cfg.hostUrl;
  let embeddedStop: (() => void) | null = null;
  if (hostUrl === 'embedded') {
    const { loadServerConfig } = await import('../server/config.ts');
    const { createApp, startServer } = await import('../server/index.ts');
    const dataDir = join(kamiDir, 'testhost');
    const pkgSrc = join(cfg.installDir, 'packages');
    if (existsSync(pkgSrc)) {
      for (const f of readdirSync(pkgSrc)) {
        const m = f.match(/^([a-z][a-z0-9-]+)-(\d+\.\d+\.\d+)\.kpkg\.json$/);
        if (!m) continue;
        mkdirSync(join(dataDir, 'modules', m[1]!), { recursive: true });
        copyFileSync(join(pkgSrc, f), join(dataDir, 'modules', m[1]!, `${m[2]}.kpkg.json`));
      }
    }
    const scfg = loadServerConfig(join(kamiDir, 'testhost-config.txt'), { data_dir: dataDir, rate_limit_count: '400', auth_limit_per_min: '60' });
    scfg.dataDir = dataDir;
    const happ = createApp(scfg);
    const srv = startServer(happ, 0, '127.0.0.1');
    hostUrl = `http://127.0.0.1:${srv.port}`;
    happ.cfg.publicUrl = hostUrl;
    embeddedStop = () => srv.stop(true);
    console.log(`[agent] embedded test host at ${hostUrl}`);
  }

  const host = new HostLink(hostUrl, sessionFilePath(cfg.homeDir));
  const modules = new ModuleStore(join(cfg.installDir, 'app', 'modules'), join(cfg.homeDir, 'modules'), join(kamiDir, 'modules.json'));
  const langs = new LangStore(join(cfg.installDir, 'lang'), join(cfg.homeDir, 'lang'), () =>
    modules.list(host.state.owned).map((m) => join(m.dir, 'lang')),
  );
  try {
    langs.prepareUserFolder();
  } catch (e) {
    console.warn('[agent] lang folder:', (e as Error).message);
  }
  const hasFfmpeg = await ffmpegAvailable(cfg.ffmpegPath);
  const setupFile = join(kamiDir, 'setup.json');

  const sockets = new Set<ServerWebSocket<WsData>>();
  const broadcast = (msg: WsMessage, role: 'ui' | 'connector' | 'all' = 'ui') => {
    const s = JSON.stringify(msg);
    for (const ws of sockets) if (role === 'all' || ws.data.role === role) ws.send(s);
  };
  const connectorList = () => [...sockets].filter((w) => w.data.role === 'connector').map((w) => ({ name: w.data.name, since: w.data.since }));
  const jobs = new Jobs((job) => broadcast({ type: 'job', job }));
  const tickets = new Tickets();
  /** id lệnh → socket UI đã gửi (để trả kết quả đúng chỗ) */
  const waiting = new Map<string, { ws: ServerWebSocket<WsData>; at: number }>();
  const extensionDir = join(cfg.installDir, 'extension');
  const replyResult = (ws: ServerWebSocket<WsData>, id: string | undefined, ok: boolean, error?: string) => {
    if (id) ws.send(JSON.stringify({ type: 'result', id, ok, error } satisfies WsMessage));
  };
  /** Lệnh từ UI → connector. url file của module được đổi thành vé /dl/ (plugin không đọc được file khác). */
  const relayCommand = (from: ServerWebSocket<WsData>, msg: Extract<WsMessage, { type: 'command' }>, port: number) => {
    const targets = [...sockets].filter((s) => s.data.role === 'connector' && s.data.name === msg.target);
    if (!targets.length) return replyResult(from, msg.id, false, 'err.noConnector');
    let args = msg.args;
    if (args && typeof args === 'object' && 'url' in args) {
      const f = parseFileReadUrl((args as { url: unknown }).url);
      const fs = f && !ready() ? space(f.mod) : null;
      const abs = f && fs ? fs.resolve(f.path) : null;
      if (!abs || !existsSync(abs) || statSync(abs).isDirectory()) return replyResult(from, msg.id, false, 'err.notFound');
      const name = abs.split(/[\\/]/).pop() ?? 'file';
      args = { ...(args as object), url: `http://127.0.0.1:${port}/dl/${tickets.issue(abs, name)}` };
    }
    if (msg.id) {
      const now = Date.now();
      for (const [k, v] of waiting) if (now - v.at > 10 * 60_000) waiting.delete(k);
      waiting.set(msg.id, { ws: from, at: now });
    }
    // gửi cho connector mới nhất (một tab BandLab đang mở)
    targets.at(-1)!.send(JSON.stringify({ ...msg, args } satisfies WsMessage));
  };
  host.onChange(() => broadcast({ type: 'status', online: host.state.online }));

  const status = (): AgentStatus => ({
    version: VERSION,
    online: host.state.online,
    hostUrl: cfg.hostUrl === 'embedded' ? 'embedded' : hostUrl,
    loggedIn: host.loggedIn,
    unlocked: host.state.unlocked,
    user: host.state.user,
    lang: cfg.lang,
    dataDir: cfg.dataDir,
    ffmpeg: hasFfmpeg,
    lastOnlineAt: host.state.lastOnlineAt,
    appConfig: host.state.appConfig,
  });

  /** Sẵn sàng dùng tính năng: có mạng + đã đăng nhập + đã mở PIN. */
  const ready = (): Response | null => {
    if (!host.state.online) return err(503, 'offline', 'err.offline');
    if (!host.loggedIn) return err(401, 'unauthorized', 'err.unauthorized');
    if (!host.state.unlocked) return err(403, 'pin_required', 'err.pinRequired');
    return null;
  };

  const space = (mod: string): FileSpace | null => {
    if (!isValidModuleId(mod)) return null;
    const m = modules.get(mod, host.state.owned);
    if (!m || !m.allowed) return null;
    return new FileSpace(cfg.dataDir, mod);
  };

  const appDir = join(cfg.installDir, 'app');
  const allowedHosts = (port: number) => new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

  async function handleApi(req: Request, url: URL, port: number): Promise<Response> {
    const p = url.pathname;
    const method = req.method;

    if (p === '/api/status') return json(status());

    if (p === '/api/setup' && method === 'GET') {
      return json({ firstRun: !existsSync(setupFile), homeDir: cfg.homeDir, dataDir: cfg.dataDir, lang: cfg.lang, configFile: cfg.configFile });
    }
    if (p === '/api/setup' && method === 'POST') {
      const b = await body<{ lang?: string; dataDir?: string }>(req);
      if (typeof b.lang === 'string' && /^[a-z]{2,3}(-[a-z0-9]+)?$/i.test(b.lang)) {
        cfg.lang = b.lang.toLowerCase();
        saveConfigValue(cfg, 'lang', cfg.lang);
      }
      if (typeof b.dataDir === 'string' && b.dataDir.trim()) {
        const d = normalize(b.dataDir.trim());
        try {
          mkdirSync(d, { recursive: true });
          cfg.dataDir = d;
          saveConfigValue(cfg, 'data_dir', d);
        } catch {
          return err(400, 'bad_folder', 'setup.err.folder');
        }
      }
      writeFileSync(setupFile, JSON.stringify({ done: Date.now(), version: VERSION }));
      return json({ ok: true, dataDir: cfg.dataDir });
    }

    if (p === '/api/lang' && method === 'GET') return json({ current: cfg.lang, list: langs.list() });
    const lm = p.match(/^\/api\/lang\/([a-z]{2,3}(?:-[a-z0-9]+)?)$/i);
    if (lm && method === 'GET') return json(langs.dict(lm[1]!.toLowerCase()));

    if (p === '/api/settings' && method === 'POST') {
      const b = await body<{ lang?: string; openBrowser?: boolean }>(req);
      if (typeof b.lang === 'string' && langs.list().some((l) => l.code === b.lang)) {
        cfg.lang = b.lang;
        saveConfigValue(cfg, 'lang', b.lang);
      }
      if (typeof b.openBrowser === 'boolean') {
        cfg.openBrowser = b.openBrowser;
        saveConfigValue(cfg, 'open_browser', b.openBrowser ? 'yes' : 'no');
      }
      return json({ ok: true });
    }
    if (p === '/api/open-config' && method === 'POST') {
      openFolder(cfg.homeDir);
      return json({ ok: true });
    }

    // ---- tài khoản (chuyển tiếp tới host) ----
    const am = p.match(/^\/api\/auth\/(register|login|pin|lock|logout|change-password|change-pin|me)$/);
    if (am) {
      const action = am[1]!;
      if (action === 'me') return json({ user: host.state.user, unlocked: host.state.unlocked, owned: host.state.owned });
      const b = await body(req);
      const r = await host.call('POST', `/api/auth/${action}`, b);
      if (r.status === 0) return err(503, 'offline', 'err.offline');
      if ((action === 'register' || action === 'login') && r.status < 300) host.applyAuth(r.body as never);
      if (action === 'pin' && r.status === 200) host.applyAuth({ unlocked: true });
      if (action === 'lock' && r.status === 200) host.applyAuth({ unlocked: false });
      if (action === 'logout') {
        host.logoutLocal();
        return json({ ok: true });
      }
      if (action === 'register' || action === 'login') {
        const rb = r.body as Record<string, unknown>;
        // token chỉ giữ trong agent, không đưa cho giao diện
        const { token: _t, ...rest } = rb;
        void _t;
        return json(rest, r.status);
      }
      return json(r.body, r.status);
    }

    if (!host.state.online) return err(503, 'offline', 'err.offline');

    // ---- module ----
    if (p === '/api/modules' && method === 'GET') {
      if (!host.loggedIn) return err(401, 'unauthorized');
      return json(
        modules.list(host.state.owned).map((m) => ({
          manifest: m.manifest,
          source: m.source,
          enabled: m.enabled,
          allowed: m.allowed,
          base: `/modules/${m.manifest.id}/`,
        })),
      );
    }
    const mm = p.match(/^\/api\/modules\/([a-z][a-z0-9-]{1,31})\/(enable|disable|install|uninstall)$/);
    if (mm && method === 'POST') {
      const nr = ready();
      if (nr) return nr;
      const [, id, action] = mm as unknown as [string, string, string];
      if (action === 'enable' || action === 'disable') {
        modules.setEnabled(id, action === 'enable');
        return json({ ok: true });
      }
      if (action === 'uninstall') return json({ ok: modules.uninstall(id) });
      const r = await host.call('GET', `/api/modules/${id}/package`, undefined, 60_000);
      if (r.status !== 200) return json(r.body, r.status || 503);
      const raw = Buffer.from(r.body as ArrayBuffer);
      const sha = new Bun.CryptoHasher('sha256').update(raw).digest('hex');
      if (r.headers?.get('x-sha256') && r.headers.get('x-sha256') !== sha) return err(502, 'bad_package', 'store.err.badPackage');
      try {
        const m = modules.install(JSON.parse(raw.toString('utf8')));
        modules.setEnabled(id, true);
        return json({ ok: true, version: m.version });
      } catch (e) {
        return err(502, 'bad_package', 'store.err.badPackage', { detail: (e as Error).message });
      }
    }

    // ---- kho module + thanh toán ----
    if (p === '/api/store' && method === 'GET') {
      const r = await host.call('GET', '/api/catalog');
      if (r.status !== 200) return json(r.body, r.status || 503);
      const installed = new Map(modules.list(host.state.owned).map((m) => [m.manifest.id, m.manifest.version]));
      const list = (r.body as { modules: Record<string, unknown>[] }).modules.map((x) => ({ ...x, installed: installed.get(x.id as string) ?? null }));
      return json({ modules: list });
    }
    if (p === '/api/store/order' && method === 'POST') {
      const nr = ready();
      if (nr) return nr;
      const r = await host.call('POST', '/api/pay/order', await body(req));
      return json(r.body, r.status || 503);
    }
    const om = p.match(/^\/api\/store\/order\/([A-Z0-9]{4,40})$/);
    if (om && method === 'GET') {
      const r = await host.call('GET', `/api/pay/order/${om[1]}`);
      if (r.status === 200 && (r.body as { status: string }).status === 'paid') await host.tick();
      return json(r.body, r.status || 503);
    }

    // ---- file theo module ----
    const fm = p.match(/^\/api\/files\/([a-z][a-z0-9-]{1,31})\/(list|read|write|mkdir|delete|rename|open|unique)$/);
    if (fm) {
      const nr = ready();
      if (nr) return nr;
      const fs = space(fm[1]!);
      if (!fs) return err(403, 'forbidden', 'err.forbidden');
      fs.ensure();
      const rel = url.searchParams.get('path') ?? '';
      switch (fm[2]) {
        case 'list': {
          const l = fs.list(rel);
          return l ? json({ root: fs.root, entries: l }) : err(400, 'bad_path');
        }
        case 'read': {
          const abs = fs.resolve(rel);
          if (!abs || !existsSync(abs) || statSync(abs).isDirectory()) return err(404, 'not_found');
          return serveFile(abs, req);
        }
        case 'write': {
          if (method !== 'PUT' && method !== 'POST') return err(405, 'method');
          const abs = fs.resolve(rel);
          if (!abs || abs === fs.root) return err(400, 'bad_path');
          const len = Number(req.headers.get('content-length') ?? '0');
          if (len > 8 * 1024 ** 3) return err(413, 'too_large');
          mkdirSync(join(abs, '..'), { recursive: true });
          const n = await Bun.write(abs, new Response(req.body));
          return json({ ok: true, path: fs.rel(abs), size: n });
        }
        case 'mkdir': {
          const abs = fs.mkdir(rel);
          return abs ? json({ ok: true, path: fs.rel(abs) }) : err(400, 'bad_path');
        }
        case 'delete':
          return json({ ok: fs.remove(rel) });
        case 'rename':
          return json({ ok: fs.rename(rel, url.searchParams.get('to') ?? '') });
        case 'unique':
          return json({ name: fs.uniqueName(rel, url.searchParams.get('name') ?? 'untitled') });
        case 'open': {
          const abs = fs.resolve(rel);
          if (!abs) return err(400, 'bad_path');
          mkdirSync(abs, { recursive: true });
          openFolder(abs);
          return json({ ok: true, folder: abs });
        }
      }
    }

    // ---- công cụ ----
    if (p === '/api/tools/extract-audio' && method === 'POST') {
      const nr = ready();
      if (nr) return nr;
      if (!hasFfmpeg) return err(503, 'no_ffmpeg', 'err.noFfmpeg');
      const b = await body<{ module?: string; input?: string; outDir?: string; baseName?: string }>(req);
      const fs = space(String(b.module ?? ''));
      if (!fs) return err(403, 'forbidden');
      const input = fs.resolve(String(b.input ?? ''));
      const outDir = fs.resolve(String(b.outDir ?? ''));
      if (!input || !outDir || !existsSync(input)) return err(400, 'bad_path');
      const base = safeName(String(b.baseName ?? 'audio'), 'audio');
      const job = jobs.create('extract-audio');
      const wav = join(outDir, `${base}.wav`);
      const mp3 = join(outDir, `${base}.mp3`);
      void (async () => {
        jobs.update(job.id, { state: 'running' });
        const r = await extractAudio({
          bin: cfg.ffmpegPath, input, wavOut: wav, mp3Out: mp3, sampleRate: cfg.audioSampleRate, mp3Bitrate: cfg.mp3Bitrate,
          onProgress: (f) => jobs.update(job.id, { progress: f }),
        });
        if (r.ok) jobs.update(job.id, { state: 'done', progress: 1, result: { wav: fs.rel(wav), mp3: fs.rel(mp3), duration: r.duration } });
        else jobs.update(job.id, { state: 'error', message: r.error ?? 'err.server' });
      })();
      return json(job, 202);
    }
    const jm = p.match(/^\/api\/jobs\/([a-z0-9]+)$/);
    if (jm) return jobs.get(jm[1]!) ? json(jobs.get(jm[1]!)) : err(404, 'not_found');

    if (p === '/api/connectors') return json(connectorList());
    if (p === '/api/extension' && method === 'GET') return json({ path: extensionDir, exists: existsSync(join(extensionDir, 'manifest.json')) });
    if (p === '/api/extension/open' && method === 'POST') {
      if (!existsSync(extensionDir)) return err(404, 'not_found');
      openFolder(extensionDir);
      return json({ ok: true });
    }
    void port;
    return err(404, 'not_found');
  }

  const MIME: Record<string, string> = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.json': 'application/json' };

  function serveStatic(root: string, rel: string): Response | null {
    const clean = normalize(decodeURIComponent(rel)).replace(/^([/\\])+/, '');
    if (clean.startsWith('..') || clean.includes(`..${sep}`)) return null;
    const abs = join(root, clean);
    if (!abs.startsWith(root) || !existsSync(abs) || statSync(abs).isDirectory()) return null;
    const type = MIME[extname(abs)];
    return new Response(Bun.file(abs), { headers: type ? { 'content-type': type, 'cache-control': 'no-cache' } : { 'cache-control': 'no-cache' } });
  }

  const server = Bun.serve<WsData, never>({
    port: cfg.port,
    hostname: '127.0.0.1',
    maxRequestBodySize: 8 * 1024 ** 3,
    idleTimeout: 120,
    async fetch(req, srv) {
      const url = new URL(req.url);
      const port = srv.port;
      // chống DNS rebinding + web lạ gọi vào máy người dùng
      if (!allowedHosts(port!).has(req.headers.get('host') ?? '')) return new Response('bad host', { status: 421 });
      const origin = req.headers.get('origin');
      const sameOrigin = !origin || origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
      const extOrigin = !!origin && /^chrome-extension:\/\/[a-p]{32}$/.test(origin);

      // vé tải file cho plugin (xem tickets.ts)
      const dl = url.pathname.match(/^\/dl\/([A-Za-z0-9_-]{43})$/);
      if (dl && req.method === 'GET') {
        const tk = tickets.take(dl[1]!);
        if (!tk || !existsSync(tk.abs)) return new Response('gone', { status: 410 });
        const r = serveFile(tk.abs, new Request(req.url));
        r.headers.set('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(tk.name)}`);
        r.headers.set('cache-control', 'no-store');
        return r;
      }
      if (url.pathname === '/ws') {
        if (!sameOrigin && !extOrigin) return new Response('forbidden', { status: 403 });
        return srv.upgrade(req, { data: { role: 'unknown', name: '', since: Date.now() } }) ? undefined : new Response('upgrade failed', { status: 400 });
      }
      if (url.pathname.startsWith('/api/')) {
        if (!sameOrigin) return err(403, 'forbidden');
        try {
          return await handleApi(req, url, port!);
        } catch (e) {
          console.error('[agent] api error', url.pathname, e);
          return err(500, 'server_error', 'err.server');
        }
      }
      const mod = url.pathname.match(/^\/modules\/([a-z][a-z0-9-]{1,31})\/(.+)$/);
      if (mod) {
        const m = modules.get(mod[1]!, host.state.owned);
        if (!m || !m.allowed) return new Response('not found', { status: 404 });
        return serveStatic(m.dir, mod[2]!) ?? new Response('not found', { status: 404 });
      }
      if (req.method !== 'GET') return new Response('method', { status: 405 });
      return serveStatic(appDir, url.pathname === '/' ? 'index.html' : url.pathname) ?? serveStatic(appDir, 'index.html') ?? new Response('KamiAIO UI missing', { status: 500 });
    },
    websocket: {
      open(ws) {
        sockets.add(ws);
      },
      message(ws, raw) {
        let msg: WsMessage;
        try {
          msg = JSON.parse(String(raw));
        } catch {
          return;
        }
        if (msg.type === 'hello') {
          ws.data.role = msg.role === 'connector' ? 'connector' : 'ui';
          ws.data.name = String(msg.name ?? '').slice(0, 40);
          ws.send(JSON.stringify({ type: 'status', online: host.state.online } satisfies WsMessage));
          if (ws.data.role === 'ui') ws.send(JSON.stringify({ type: 'connectors', list: connectorList() } satisfies WsMessage));
          else broadcast({ type: 'connectors', list: connectorList() });
          return;
        }
        if (msg.type === 'transport' && ws.data.role === 'connector' && msg.state && typeof msg.state.timeSec === 'number') {
          broadcast({ type: 'transport', state: { ...msg.state, source: ws.data.name, sentAt: Date.now() } });
          return;
        }
        if (msg.type === 'command' && ws.data.role === 'ui') {
          // lệnh từ module gửi tới plugin (vd: nhập file vào BandLab)
          relayCommand(ws, msg, server.port!);
          return;
        }
        if (msg.type === 'result' && ws.data.role === 'connector' && typeof msg.id === 'string') {
          const w = waiting.get(msg.id);
          waiting.delete(msg.id);
          if (w && sockets.has(w.ws)) w.ws.send(JSON.stringify({ type: 'result', id: msg.id, ok: !!msg.ok, error: typeof msg.error === 'string' ? msg.error.slice(0, 300) : undefined } satisfies WsMessage));
          return;
        }
        if (msg.type === 'ping') ws.send(JSON.stringify({ type: 'ping' } satisfies WsMessage));
      },
      close(ws) {
        sockets.delete(ws);
        if (ws.data.role === 'connector') broadcast({ type: 'connectors', list: connectorList() });
      },
    },
  });

  host.start();
  const url = `http://127.0.0.1:${server.port}/`;
  console.log(`[agent] KamiAIO ${VERSION} → ${url}  (home ${cfg.homeDir})`);
  return {
    port: server.port!,
    url,
    cfg,
    stop() {
      host.stop();
      server.stop(true);
      embeddedStop?.();
    },
  };
}

/** Đã có KamiAIO chạy ở cổng này? */
async function existingInstance(port: number): Promise<boolean> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/status`, { signal: AbortSignal.timeout(1500), headers: { host: `127.0.0.1:${port}` } });
    const b = (await r.json()) as { version?: string };
    return typeof b.version === 'string';
  } catch {
    return false;
  }
}

if (import.meta.main) {
  const cfg = loadAgentConfig();
  if (await existingInstance(cfg.port)) {
    console.log('[agent] already running — opening browser');
    openUrl(`http://127.0.0.1:${cfg.port}/`, cfg.browser);
    process.exit(0);
  }
  try {
    const a = await startAgent(cfg);
    if (cfg.openBrowser) openUrl(a.url, cfg.browser);
    void readFileSync;
  } catch (e) {
    console.error('[agent] cannot start:', (e as Error).message);
    console.error(`Check "port" in ${cfg.configFile}`);
    process.exit(1);
  }
}
