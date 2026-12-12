// KamiAIO agent — tiến trình chạy ngầm cạnh app KamiAIO.exe (đóng thành KamiAIO-agent.exe).
// API cho app: tài khoản (giữ token, chuyển tiếp lên host), module, ngôn ngữ, ffmpeg, WebSocket nguồn thời gian,
// cầu nối BandLab (mở trình duyệt thật + tiêm script qua CDP, xem bandlab/).
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync, copyFileSync, readFileSync } from 'node:fs';
import { basename, join, normalize } from 'node:path';
import type { ServerWebSocket } from 'bun';
import type { AgentStatus, WsMessage } from '../src/shared/contracts.ts';
import { VERSION } from '../src/shared/app-version.ts';
import { safeName } from '../src/shared/validate.ts';
import { isValidModuleId } from '../src/shared/version.ts';
import { loadAgentConfig, saveConfigValue, type AgentConfig } from './config.ts';
import { HostLink, sessionFilePath } from './hostlink.ts';
import { FileSpace } from './files.ts';
import { Jobs } from './jobs.ts';
import { convertVideo, extractAudio, ffmpegAvailable } from './ffmpeg.ts';
import { checkAudioRequest, runAudio, ToolError } from './tooljobs.ts';
import { ModuleStore } from './modules.ts';
import { LangStore } from './lang.ts';
import { openFolder } from './open.ts';
import { RotatingLog, teeConsole } from './log.ts';
import { autostartArgs, cleanup, cleanupTargets, diskUsage, exportAgentSettings, parseAutostart, sanitizeImport, SETTINGS_KIND } from './system.ts';
import { BandlabBridge } from './bandlab/bridge.ts';
import { DEFAULT_HOST_URL, UPDATE_MANIFEST_URL } from './build-info.ts';
import { checkManifest, downloadRelease, isNewer, parseLatest, runInstaller, setupFileName, type LatestRelease } from './update.ts';
import { CONNECTOR_NAME, parseLayout, sanitizeDock } from './bandlab/logic.ts';
import { deviceId } from './device.ts';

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
  bandlab: BandlabBridge;
}

/** Font BoldPixels cho video karaoke: cạnh bản cài (fonts/) hoặc trong mã nguồn app (dev). */
function fontFile(installDir: string): string | null {
  for (const f of [join(installDir, 'fonts', 'boldpixels.ttf'), join(import.meta.dir, '..', 'app', 'assets', 'ui', 'font', 'boldpixels.ttf')]) if (existsSync(f)) return f;
  return null;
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
    // e2e: tua giờ của host thử (file chứa số ms cộng thêm) để thử gói hết hạn
    const fakeNow = process.env.KAMI_FAKE_NOW_FILE;
    const happ = createApp(scfg, fakeNow ? { now: () => Date.now() + (Number((() => { try { return readFileSync(fakeNow, 'utf8'); } catch { return '0'; } })()) || 0) } : {});
    const srv = await startServer(happ, 0, '127.0.0.1');
    hostUrl = `http://127.0.0.1:${srv.port}`;
    happ.cfg.publicUrl = hostUrl;
    embeddedStop = () => srv.stop();
    console.log(`[agent] embedded test host at ${hostUrl}`);
    if (process.env.KAMI_E2E_HOST_FILE) writeFileSync(process.env.KAMI_E2E_HOST_FILE, hostUrl);
  }

  const host = new HostLink(hostUrl, sessionFilePath(cfg.homeDir), () => Date.now(), deviceId(cfg.homeDir));
  if (host.insecure) console.error(`[agent] host_url is not https:// — refusing to talk to it (only https or this computer is allowed)`);
  const modules = new ModuleStore(join(cfg.installDir, 'modules'), join(cfg.homeDir, 'modules'), join(kamiDir, 'modules.json'));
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
  const updateDir = join(kamiDir, 'updates');
  let latestRelease: LatestRelease | null = null;

  const sockets = new Set<ServerWebSocket<WsData>>();
  const broadcast = (msg: WsMessage, role: 'ui' | 'connector' | 'all' = 'ui') => {
    const s = JSON.stringify(msg);
    for (const ws of sockets) if (role === 'all' || ws.data.role === role) ws.send(s);
  };
  const jobs = new Jobs((job) => broadcast({ type: 'job', job }));
  const bandlab = new BandlabBridge({
    profileDir: join(kamiDir, 'browser'),
    browser: cfg.browser,
    extraArgs: (process.env.KAMI_BROWSER_ARGS ?? '').split('\n').map((x) => x.trim()).filter(Boolean),
    onConnected: () => broadcast({ type: 'connectors', list: connectorList() }),
    onTransport: (st) => broadcast({ type: 'transport', state: { ...st, source: CONNECTOR_NAME, sentAt: Date.now() } }),
    onBroken: (broken) => broadcast({ type: 'bandlab', broken }),
    onProject: (project) => broadcast({ type: 'project', project }),
    onDock: (action, index) => {
      if (action === 'open') broadcast({ type: 'focus' });
      else void dockSend(index);
    },
    log: (m) => console.log(m),
  });
  /** Send từ Dock: file của module (chỉ trong thư mục module) vào Studio ở playhead hiện tại. */
  const dockSend = async (index: number) => {
    const d = bandlab.dockState;
    const f = d.files[index];
    const done = async (ok: boolean, error?: string) => {
      await bandlab.dockStatus(ok ? `${d.labels.sent ?? 'Sent'}: ${f?.name ?? ''}` : `${d.labels.failed ?? 'Could not send'}${error && !error.startsWith('err.') ? ` (${error})` : ''}`);
      broadcast({ type: 'dockSent', ok, error, name: f?.name });
    };
    if (!f) return done(false, 'err.notFound');
    if (ready()) return done(false, 'err.unauthorized');
    const abs = space(f.module)?.resolve(f.path);
    if (!abs || !existsSync(abs) || statSync(abs).isDirectory()) return done(false, 'err.notFound');
    const file = new Uint8Array(await Bun.file(abs).arrayBuffer());
    const time = await bandlab.playhead();
    const r = await bandlab.command(`d${Date.now().toString(36)}`, 'importFile', { name: abs.split(/[\\/]/).pop() ?? 'audio.wav', time }, file);
    return done(r.ok, r.error);
  };
  const bandlabSince = { at: 0 };
  const connectorList = () => {
    const list = [...sockets].filter((w) => w.data.role === 'connector').map((w) => ({ name: w.data.name, since: w.data.since }));
    if (bandlab.connected) list.unshift({ name: CONNECTOR_NAME, since: (bandlabSince.at ||= Date.now()) });
    else bandlabSince.at = 0;
    return list;
  };
  /** id lệnh → socket UI đã gửi (để trả kết quả đúng chỗ) */
  const waiting = new Map<string, { ws: ServerWebSocket<WsData>; at: number }>();
  const replyResult = (ws: ServerWebSocket<WsData>, id: string | undefined, ok: boolean, error?: string) => {
    if (id && sockets.has(ws)) ws.send(JSON.stringify({ type: 'result', id, ok, error } satisfies WsMessage));
  };
  /** Lệnh từ app → connector. BandLab: agent tự đọc file (chỉ trong thư mục của module) rồi đưa vào trang. */
  const relayCommand = async (from: ServerWebSocket<WsData>, msg: Extract<WsMessage, { type: 'command' }>) => {
    const id = msg.id ?? `c${Date.now().toString(36)}`;
    if (msg.target === CONNECTOR_NAME) {
      const a = (msg.args && typeof msg.args === 'object' ? msg.args : {}) as Record<string, unknown>;
      let file: Uint8Array | undefined;
      let args: Record<string, unknown> = a;
      if (msg.command === 'importFile') {
        if (ready()) return replyResult(from, msg.id, false, 'err.unauthorized');
        const fs = space(String(a.module ?? ''));
        const abs = fs?.resolve(String(a.path ?? ''));
        if (!abs || !existsSync(abs) || statSync(abs).isDirectory()) return replyResult(from, msg.id, false, 'err.notFound');
        file = new Uint8Array(await Bun.file(abs).arrayBuffer());
        args = { name: String(a.name ?? abs.split(/[\\/]/).pop() ?? 'audio.wav'), time: Math.max(0, Number(a.time) || 0) };
      }
      const r = await bandlab.command(id, msg.command, args, file);
      return replyResult(from, msg.id, r.ok, r.error);
    }
    const targets = [...sockets].filter((s) => s.data.role === 'connector' && s.data.name === msg.target);
    if (!targets.length) return replyResult(from, msg.id, false, 'err.noConnector');
    if (msg.id) {
      const now = Date.now();
      for (const [k, v] of waiting) if (now - v.at > 10 * 60_000) waiting.delete(k);
      waiting.set(msg.id, { ws: from, at: now });
    }
    targets.at(-1)!.send(JSON.stringify(msg satisfies WsMessage));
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
    hostError: host.insecure ? 'err.hostInsecure' : null,
    plans: host.state.plans,
    owned: host.state.owned,
    suspendedUntil: host.state.suspendedUntil,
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
      const b = await body<{ lang?: string }>(req);
      if (typeof b.lang === 'string' && langs.list().some((l) => l.code === b.lang)) {
        cfg.lang = b.lang;
        saveConfigValue(cfg, 'lang', b.lang);
      }
      return json({ ok: true });
    }
    if (p === '/api/open-config' && method === 'POST') {
      openFolder(cfg.homeDir);
      return json({ ok: true });
    }

    // ---- hệ thống (Cài đặt → Dữ liệu / Cửa sổ) ----
    // ---- tự cập nhật (0.7.0) ----
    if (p === '/api/update' && method === 'GET') {
      if (!host.state.online) return err(503, 'offline', 'err.offline');
      const r = await host.call('GET', '/api/app/latest');
      if (r.status !== 200) return err(502, 'update_check', 'err.updateCheck');
      latestRelease = parseLatest(r.body, DEFAULT_HOST_URL);
      // máy chủ ghi link theo public_url (tên miền); luôn tải từ đúng địa chỉ app đang dùng
      if (latestRelease) {
        try {
          const path = new URL(latestRelease.url).pathname;
          if (/^\/download\/KamiAIO-Setup-\d+\.\d+\.\d+\.exe$/.test(path)) latestRelease.url = `${host.hostUrl}${path}`;
        } catch {
          /* parseLatest đã kiểm URL */
        }
      }
      if (latestRelease && isNewer(latestRelease.version, VERSION) && !(await checkManifest(latestRelease, UPDATE_MANIFEST_URL))) {
        console.warn(`[agent] update ${latestRelease.version} ignored: sha256 not in the HTTPS release list`);
        latestRelease = null;
      }
      const newer = !!latestRelease && isNewer(latestRelease.version, VERSION);
      const file = latestRelease ? join(updateDir, setupFileName(latestRelease.version)) : '';
      return json({
        current: VERSION,
        latest: latestRelease ? { version: latestRelease.version, notes: latestRelease.notes, size: latestRelease.size } : null,
        newer,
        downloaded: newer && existsSync(file),
        canInstall: process.platform === 'win32' || process.env.KAMI_UPDATE_DRY_RUN === '1',
      });
    }
    if (p === '/api/update/download' && method === 'POST') {
      const rel = latestRelease;
      if (!rel || !isNewer(rel.version, VERSION)) return err(400, 'no_update', 'err.updateNone');
      const job = jobs.create('update-download');
      void (async () => {
        jobs.update(job.id, { state: 'running' });
        try {
          const file = await downloadRelease(rel, updateDir, (f) => jobs.update(job.id, { progress: f }), fetch, DEFAULT_HOST_URL);
          console.log(`[agent] update ${rel.version} downloaded and verified (sha256 ok)`);
          jobs.update(job.id, { state: 'done', progress: 1, result: { version: rel.version, file: basename(file) } });
        } catch (e) {
          const m = String((e as Error).message ?? e);
          console.warn(`[agent] update download failed: ${m}`);
          jobs.update(job.id, { state: 'error', message: m.startsWith('err.') ? m : 'err.updateDownload' });
        }
      })();
      return json({ jobId: job.id }, 202);
    }
    if (p === '/api/update/install' && method === 'POST') {
      const b = (await req.json().catch(() => null)) as { version?: string } | null;
      const rel = latestRelease;
      if (!rel || b?.version !== rel.version) return err(400, 'no_update', 'err.updateNone');
      try {
        await runInstaller(join(updateDir, setupFileName(rel.version)), rel.sha256);
      } catch (e) {
        return err(400, 'update_install', String((e as Error).message ?? 'err.updateDownload'));
      }
      console.log(`[agent] installer ${rel.version} started (/S /RELAUNCH)`);
      return json({ ok: true });
    }
    if (p === '/api/system/open-logs' && method === 'POST') {
      mkdirSync(logDir(cfg), { recursive: true });
      openFolder(logDir(cfg));
      return json({ ok: true, dir: logDir(cfg) });
    }
    if (p === '/api/system/disk' && method === 'GET') {
      const browserDir = join(kamiDir, 'browser');
      const u = diskUsage(cfg.dataDir, { logs: logDir(cfg), browser: browserDir });
      const tmp = cleanupTargets(cfg.dataDir, bandlab.running ? undefined : browserDir);
      return json({ ...u, cleanable: tmp.reduce((a, t) => a + t.bytes, 0), cleanableCount: tmp.length, browserBusy: bandlab.running });
    }
    if (p === '/api/system/cleanup' && method === 'POST') {
      const r = cleanup(cfg.dataDir, bandlab.running ? undefined : join(kamiDir, 'browser'));
      console.log(`[agent] cleanup: ${r.removed} folder(s), ${r.bytes} bytes`);
      return json({ ok: true, ...r });
    }
    if (p === '/api/system/autostart') {
      if (process.platform !== 'win32') return json({ supported: false, enabled: false });
      if (method === 'POST') {
        const b = await body<{ enabled?: boolean }>(req);
        const args = b.enabled ? autostartArgs('add', join(cfg.installDir, 'KamiAIO.exe')) : autostartArgs('delete');
        const r = Bun.spawnSync(['reg', ...args], { stdout: 'pipe', stderr: 'pipe' });
        if (b.enabled && r.exitCode !== 0) return err(500, 'autostart', 'err.autostart');
      }
      const q = Bun.spawnSync(['reg', ...autostartArgs('query')], { stdout: 'pipe', stderr: 'pipe' });
      return json({ supported: true, enabled: q.exitCode === 0 && parseAutostart(q.stdout.toString()) });
    }
    if (p === '/api/system/export' && method === 'GET') {
      const agent = exportAgentSettings({ lang: cfg.lang, browser: cfg.browser, mp3_bitrate: cfg.mp3Bitrate, audio_sample_rate: String(cfg.audioSampleRate) });
      return json({ kind: SETTINGS_KIND, version: VERSION, exportedAt: new Date().toISOString(), agent });
    }
    if (p === '/api/system/import' && method === 'POST') {
      const b = await body<{ kind?: string; agent?: unknown }>(req);
      if (b.kind !== SETTINGS_KIND) return err(400, 'bad_settings', 'settings.err.importKind');
      const { values, skipped } = sanitizeImport(b.agent);
      for (const [k, v] of Object.entries(values)) {
        if (k === 'lang' && !langs.list().some((l) => l.code === v)) {
          skipped.push(k);
          continue;
        }
        saveConfigValue(cfg, k, v);
        if (k === 'lang') cfg.lang = v;
        if (k === 'browser') cfg.browser = v;
        if (k === 'mp3_bitrate') cfg.mp3Bitrate = v;
        if (k === 'audio_sample_rate') cfg.audioSampleRate = Number(v);
      }
      return json({ ok: true, applied: Object.keys(values).filter((k) => !skipped.includes(k)), skipped });
    }

    // ---- tài khoản (chuyển tiếp tới host) ----
    const am = p.match(/^\/api\/auth\/(register|login|pin|lock|logout|change-password|change-pin|me|send-code|verify-email)$/);
    if (am) {
      const action = am[1]!;
      if (action === 'me') return json({ user: host.state.user, unlocked: host.state.unlocked, owned: host.state.owned, plans: host.state.plans });
      // trang web lạ gửi GET không có Origin (<img src=…>) → không được đăng xuất / khoá; POST lạ thì có Origin và bị chặn ở trên
      if (method !== 'POST') return err(405, 'method_not_allowed');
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
          dir: m.dir,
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
      const r = await host.call('GET', `/api/modules/${id}/package`, undefined, 60_000, true);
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

    // ---- 0.8.0: gói thuê bao ----
    if (p === '/api/plans' && method === 'GET') {
      const r = await host.call('GET', '/api/plans');
      return json(r.body, r.status || 503);
    }
    if (p === '/api/plan' && method === 'GET') {
      if (!host.loggedIn) return err(401, 'unauthorized');
      const r = await host.call('GET', `/api/plan/me?lang=${encodeURIComponent(cfg.lang)}`);
      return json(r.body, r.status || 503);
    }
    if (p === '/api/plan/order' && method === 'POST') {
      const nr = ready();
      if (nr) return nr;
      const r = await host.call('POST', '/api/plan/order', await body(req));
      return json(r.body, r.status || 503);
    }
    if (p === '/api/plan/trial' && method === 'POST') {
      if (!host.loggedIn) return err(401, 'unauthorized');
      const r = await host.call('POST', '/api/plan/trial', {});
      if (r.status === 200) await host.tick();
      return json(r.body, r.status || 503);
    }

    // ---- kho module + thanh toán ----
    if (p === '/api/store' && method === 'GET') {
      const r = await host.call('GET', `/api/catalog?lang=${encodeURIComponent(cfg.lang)}`);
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

    // ---- công cụ ----
    if (p === '/api/tools/extract-audio' && method === 'POST') {
      const nr = ready();
      if (nr) return nr;
      if (!hasFfmpeg) return err(503, 'no_ffmpeg', 'err.noFfmpeg');
      const b = await body<{ module?: string; input?: string; outDir?: string; baseName?: string; video?: boolean }>(req);
      const fs = space(String(b.module ?? ''));
      if (!fs) return err(403, 'forbidden');
      const input = fs.resolve(String(b.input ?? ''));
      const outDir = fs.resolve(String(b.outDir ?? ''));
      if (!input || !outDir || !existsSync(input)) return err(400, 'bad_path');
      const base = safeName(String(b.baseName ?? 'audio'), 'audio');
      const withVideo = b.video === true;
      const job = jobs.create('extract-audio');
      const wav = join(outDir, `${base}.wav`);
      const mp3 = join(outDir, `${base}.mp3`);
      const ogv = join(outDir, 'video.ogv');
      void (async () => {
        jobs.update(job.id, { state: 'running' });
        const part = withVideo ? 0.5 : 1;
        const r = await extractAudio({
          bin: cfg.ffmpegPath, input, wavOut: wav, mp3Out: mp3, sampleRate: cfg.audioSampleRate, mp3Bitrate: cfg.mp3Bitrate,
          onProgress: (f) => jobs.update(job.id, { progress: f * part }),
        });
        if (!r.ok) return jobs.update(job.id, { state: 'error', message: r.error ?? 'err.server' });
        const result: Record<string, unknown> = { wav: fs.rel(wav), mp3: fs.rel(mp3), duration: r.duration };
        if (withVideo) {
          // hình hỏng / không có hình thì vẫn giữ phần tiếng
          const v = await convertVideo(cfg.ffmpegPath, input, ogv, (f) => jobs.update(job.id, { progress: 0.5 + f * 0.5 }));
          if (v.ok) result.ogv = fs.rel(ogv);
        }
        jobs.update(job.id, { state: 'done', progress: 1, result });
      })();
      return json(job, 202);
    }
    if (p === '/api/tools/audio' && method === 'POST') {
      const nr = ready();
      if (nr) return nr;
      if (!hasFfmpeg) return err(503, 'no_ffmpeg', 'err.noFfmpeg');
      const b = await body<Record<string, unknown>>(req);
      const fs = space(String(b.module ?? ''));
      if (!fs) return err(403, 'forbidden');
      let r;
      try {
        r = checkAudioRequest(fs, b);
      } catch (e) {
        return err(400, 'bad_request', e instanceof ToolError ? e.message : 'tools.err.badRequest');
      }
      const job = jobs.create(`audio-${r.op}`);
      void (async () => {
        jobs.update(job.id, { state: 'running' });
        try {
          const res = await runAudio({ ffmpeg: cfg.ffmpegPath, fontFile: fontFile(cfg.installDir), mp3Bitrate: cfg.mp3Bitrate }, r, (f) => jobs.update(job.id, { progress: f }));
          if (typeof res.output === 'string') res.output = fs.rel(res.output);
          jobs.update(job.id, { state: 'done', progress: 1, result: res });
        } catch (e) {
          jobs.update(job.id, { state: 'error', message: e instanceof ToolError ? e.message : String((e as Error).message ?? e).slice(0, 300) });
        }
      })();
      return json(job, 202);
    }
    const jm = p.match(/^\/api\/jobs\/([a-z0-9]+)$/);
    if (jm) return jobs.get(jm[1]!) ? json(jobs.get(jm[1]!)) : err(404, 'not_found');

    if (p === '/api/connectors') return json(connectorList());

    // ---- BandLab (trình duyệt thật của máy, tiêm script qua CDP) ----
    if (p === '/api/bandlab' && method === 'GET') return json({ running: bandlab.running, connected: bandlab.connected, loggingIn: bandlab.loggingIn, browser: bandlab.browserName, broken: bandlab.broken, project: bandlab.project });
    if (p === '/api/bandlab/open' && method === 'POST') {
      const nr = ready();
      if (nr) return nr;
      const body = (await req.json().catch(() => ({}))) as { app?: unknown };
      const r = await bandlab.open({ app: body?.app !== false });
      return r.ok ? json(r) : err(503, 'bandlab', r.error ?? 'err.server');
    }
    if (p === '/api/bandlab/login' && method === 'POST') {
      const nr = ready();
      if (nr) return nr;
      const body = (await req.json().catch(() => ({}))) as { app?: unknown };
      const r = await bandlab.login({ app: body?.app !== false });
      return r.ok ? json(r) : err(503, 'bandlab', r.error ?? 'err.server');
    }
    if (p === '/api/bandlab/layout') {
      if (method === 'GET') {
        const r = await bandlab.getWindow();
        return r.ok ? json(r) : err(409, 'bandlab', r.error ?? 'err.noConnector');
      }
      if (method === 'POST') {
        const nr = ready();
        if (nr) return nr;
        const b = parseLayout(await req.json().catch(() => null));
        if (!b) return err(400, 'bad_request');
        const r = await bandlab.setWindow(b);
        return r.ok ? json(r) : err(409, 'bandlab', r.error ?? 'err.noConnector');
      }
    }

    void port;
    return err(404, 'not_found');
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

      if (url.pathname === '/ws') {
        // trang web lạ (kể cả BandLab) không được nối; app KamiAIO nối không có Origin
        if (!sameOrigin) return new Response('forbidden', { status: 403 });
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
      return new Response('not found', { status: 404 });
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
          if (ws.data.role === 'ui') {
            ws.send(JSON.stringify({ type: 'connectors', list: connectorList() } satisfies WsMessage));
            ws.send(JSON.stringify({ type: 'bandlab', broken: bandlab.broken } satisfies WsMessage));
            ws.send(JSON.stringify({ type: 'project', project: bandlab.project } satisfies WsMessage));
          } else broadcast({ type: 'connectors', list: connectorList() });
          return;
        }
        if (msg.type === 'transport' && ws.data.role === 'connector' && msg.state && typeof msg.state.timeSec === 'number') {
          broadcast({ type: 'transport', state: { ...msg.state, source: ws.data.name, sentAt: Date.now() } });
          return;
        }
        if (msg.type === 'command' && ws.data.role === 'ui') {
          // lệnh từ module gửi tới plugin (vd: nhập file vào BandLab)
          void relayCommand(ws, msg);
          return;
        }
        if (msg.type === 'result' && ws.data.role === 'connector' && typeof msg.id === 'string') {
          const w = waiting.get(msg.id);
          waiting.delete(msg.id);
          if (w) replyResult(w.ws, msg.id, !!msg.ok, typeof msg.error === 'string' ? msg.error.slice(0, 300) : undefined);
          return;
        }
        if (msg.type === 'dock' && ws.data.role === 'ui') {
          bandlab.setDock(sanitizeDock(msg.state));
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
    bandlab,
    stop() {
      bandlab.stop();
      host.stop();
      server.stop(true);
      embeddedStop?.();
    },
  };
}

/** Thư mục log: KAMI_LOG_DIR (app đặt, chung với log của app) hoặc <home>/logs. */
export function logDir(cfg: AgentConfig): string {
  return process.env.KAMI_LOG_DIR || join(cfg.homeDir, 'logs');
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

/** Chạy dưới app desktop: app tắt (kể cả bị tắt ngang) thì agent cũng tắt. */
function watchParent(pid: number) {
  setInterval(() => {
    try {
      process.kill(pid, 0);
    } catch {
      process.exit(0);
    }
  }, 2000).unref?.();
}

/** Chế độ app: ghi địa chỉ agent ra file KAMI_URL_FILE (app Godot đọc file này). */
function announce(url: string) {
  console.log(`KAMI_URL=${url}`);
  const f = process.env.KAMI_URL_FILE;
  if (f) writeFileSync(f, url);
}

if (import.meta.main) {
  const cfg = loadAgentConfig();
  teeConsole(new RotatingLog(logDir(cfg), { name: 'agent', maxBytes: 1_000_000, files: 5 }));
  if (await existingInstance(cfg.port)) {
    announce(`http://127.0.0.1:${cfg.port}/`);
    console.log('[agent] already running');
    process.exit(0);
  }
  try {
    const a = await startAgent(cfg);
    announce(a.url);
    const ppid = Number(process.env.KAMI_PARENT_PID);
    if (ppid > 0) watchParent(ppid);
  } catch (e) {
    console.error('[agent] cannot start:', (e as Error).message);
    console.error(`Check "port" in ${cfg.configFile}`);
    process.exit(1);
  }
}
