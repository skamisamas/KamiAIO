// Cầu nối BandLab: mở trình duyệt thật của máy (hồ sơ riêng, cổng gỡ lỗi CDP) và tiêm page.ts vào trang BandLab.
// Không extension, không webview. Trang gửi tin qua binding __kamiSend; agent gọi __kamiRun / __kamiChunk.
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Subprocess } from 'bun';
import type { CommandResult } from '../../src/shared/contracts.ts';
import {
  BANDLAB_STUDIO,
  browserArgs,
  chunks,
  dockView,
  EMPTY_DOCK,
  findBrowser,
  isBandlabUrl,
  parseDevToolsActivePort,
  parsePageMessage,
  type DockState,
  type PlayState,
  type WindowBounds,
  isGoogleSignInRejected,
  loginArgs,
  type Project,
} from './logic.ts';
import { pageScript } from './bundle.ts' with { type: 'macro' };
import { BL } from './selectors.ts';

const PAGE_JS: string = pageScript();

export interface BridgeOptions {
  /** thư mục hồ sơ trình duyệt riêng của KamiAIO */
  profileDir: string;
  /** "browser" trong config.txt: default hoặc đường dẫn exe */
  browser: string;
  /** cờ thêm cho trình duyệt (test: trỏ bandlab.com về máy giả lập) */
  extraArgs?: string[];
  onConnected(up: boolean): void;
  onTransport(state: PlayState): void;
  /** tên dịch vụ BandLab không thấy (BandLab đổi giao diện); [] = ổn */
  onBroken?(broken: string[]): void;
  onProject?(project: Project | null): void;
  /** bấm trong Dock: gửi file thứ index / mở KamiAIO */
  onDock?(action: 'send' | 'open', index: number): void;
  log?(msg: string): void;
}

interface Session {
  targetId: string;
  /** URL hiện tại của tab; rời bandlab.com → bỏ phiên (trang lạ không được giữ cầu nối) */
  url: string;
  studio: boolean;
  seen: number;
}

type Pending = { resolve(v: Record<string, unknown>): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> };

export class BandlabBridge {
  private ws: WebSocket | null = null;
  private proc: Subprocess | null = null;
  private seq = 1;
  private pending = new Map<number, Pending>();
  private sessions = new Map<string, Session>();
  private attaching = new Set<string>();
  private results = new Map<string, (r: CommandResult) => void>();
  private up = false;
  private timer: ReturnType<typeof setInterval>;
  private ticks = 0;
  private dock: DockState = { ...EMPTY_DOCK, files: [], labels: {} };
  browserName = '';
  /** lệnh mở trình duyệt lần cuối (test kiểm chế độ app) */
  lastArgs: string[] = [];
  /** cửa sổ đăng nhập (không CDP) đang mở */
  private loginProc: Subprocess | null = null;
  private loginApp = true;
  private autoLoginAt = 0;
  private lastApp = true;
  /** dịch vụ BandLab không thấy */
  broken: string[] = [];
  /** project của tab Studio đang dùng */
  project: Project | null = null;

  constructor(private o: BridgeOptions) {
    this.timer = setInterval(() => {
      this.checkUp();
      // nhắc Dock mỗi 5 s (chấm xanh = app còn nối)
      if (++this.ticks % 5 === 0 && this.dock.enabled) void this.pushDock();
    }, 1000);
    // trình duyệt BandLab còn mở từ lần trước → nối lại luôn
    void this.connectExisting();
  }

  get running(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  get connected(): boolean {
    return this.up;
  }

  private log(m: string) {
    this.o.log?.(`[bandlab] ${m}`);
  }

  private portFile(): string {
    return join(this.o.profileDir, 'DevToolsActivePort');
  }

  /** Mở BandLab Studio: dùng trình duyệt đang mở nếu có, không thì khởi động. */
  async open(opts: { app?: boolean } = {}): Promise<{ ok: boolean; error?: string; browser?: string; app?: boolean }> {
    const app = opts.app !== false;
    this.lastApp = app;
    // cùng hồ sơ không chạy hai trình duyệt được: chờ người dùng đóng cửa sổ đăng nhập
    if (this.loginProc) return { ok: false, error: 'err.bandlabLoginOpen' };
    if (!this.running && !(await this.connectExisting())) {
      const b = findBrowser(this.o.browser, process.env, existsSync, process.platform);
      if (!b) return { ok: false, error: 'err.noBrowser' };
      mkdirSync(this.o.profileDir, { recursive: true });
      rmSync(this.portFile(), { force: true });
      const args = browserArgs({ exe: b.path, profileDir: this.o.profileDir, app, extra: this.o.extraArgs });
      this.lastArgs = args;
      this.log(`start ${b.name}${app ? ' (app window)' : ''}`);
      this.proc = Bun.spawn(args, { stdout: 'ignore', stderr: 'ignore' });
      this.browserName = b.name;
      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline && !this.running) {
        await Bun.sleep(250);
        if (existsSync(this.portFile())) await this.connectExisting();
      }
      if (!this.running) return { ok: false, error: 'err.browserStart' };
      return { ok: true, browser: this.browserName, app };
    }
    await this.focus(app);
    return { ok: true, browser: this.browserName, app };
  }

  get loggingIn(): boolean {
    return !!this.loginProc;
  }

  /** Đăng nhập BandLab (Google, Apple…): đóng trình duyệt đang điều khiển, mở cùng hồ sơ **không** CDP để Google cho đăng
   *  nhập; người dùng đóng cửa sổ đó → mở lại BandLab như thường (đã đăng nhập). */
  async login(opts: { app?: boolean } = {}): Promise<{ ok: boolean; error?: string }> {
    if (this.loginProc) return { ok: true };
    const b = findBrowser(this.o.browser, process.env, existsSync, process.platform);
    if (!b) return { ok: false, error: 'err.noBrowser' };
    this.loginApp = opts.app !== false;
    if (this.running || (await this.connectExisting())) {
      try {
        await this.send('Browser.close', {}, undefined, 5000);
      } catch {
        /* đã đóng */
      }
    }
    if (this.proc) await Promise.race([this.proc.exited, Bun.sleep(8000)]);
    this.proc = null;
    await Bun.sleep(800); // trình duyệt nhả khoá hồ sơ
    rmSync(this.portFile(), { force: true });
    mkdirSync(this.o.profileDir, { recursive: true });
    const args = loginArgs({ exe: b.path, profileDir: this.o.profileDir, extra: this.o.extraArgs });
    this.lastArgs = args;
    this.browserName = b.name;
    this.log(`login window (${b.name}, no remote control)`);
    const proc = Bun.spawn(args, { stdout: 'ignore', stderr: 'ignore' });
    this.loginProc = proc;
    const started = Date.now();
    void proc.exited.then(async () => {
      if (this.loginProc !== proc) return;
      this.loginProc = null;
      // thoát ngay = trình duyệt cùng hồ sơ vẫn còn chạy và nhận cửa sổ thay → không tự mở lại
      if (Date.now() - started < 3000) {
        this.log('login window handed off to a running browser');
        return;
      }
      this.log('login window closed — reopening BandLab');
      const r = await this.open({ app: this.loginApp });
      if (!r.ok) this.log(`reopen failed: ${r.error}`);
    });
    return { ok: true };
  }

  /** Nối CDP qua file DevToolsActivePort của hồ sơ. */
  private async connectExisting(): Promise<boolean> {
    if (this.running) return true;
    let info: ReturnType<typeof parseDevToolsActivePort> = null;
    try {
      info = parseDevToolsActivePort(readFileSync(this.portFile(), 'utf8'));
    } catch {
      return false;
    }
    if (!info) return false;
    const ws = new WebSocket(`ws://127.0.0.1:${info.port}${info.path}`);
    const ok = await new Promise<boolean>((resolve) => {
      const t = setTimeout(() => resolve(false), 3000);
      ws.onopen = () => (clearTimeout(t), resolve(true));
      ws.onerror = () => (clearTimeout(t), resolve(false));
    });
    if (!ok) {
      try {
        ws.close();
      } catch {
        /* đã đóng */
      }
      return false;
    }
    this.ws = ws;
    if (!this.browserName) this.browserName = 'Browser';
    ws.onmessage = (e) => this.onMessage(String(e.data));
    ws.onclose = () => this.onClose(ws);
    ws.onerror = () => undefined;
    try {
      await this.send('Target.setDiscoverTargets', { discover: true });
      const r = await this.send('Target.getTargets', {});
      for (const t of (r.targetInfos as TargetInfo[] | undefined) ?? []) this.maybeAttach(t);
    } catch (e) {
      this.log(`discover failed: ${(e as Error).message}`);
    }
    this.log('connected to browser');
    return true;
  }

  private onClose(ws: WebSocket) {
    if (this.ws !== ws) return;
    this.ws = null;
    this.sessions.clear();
    this.attaching.clear();
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('browser closed'));
    }
    this.pending.clear();
    for (const done of this.results.values()) done({ ok: false, error: 'err.noConnector' });
    this.results.clear();
    this.setBroken([]);
    this.checkUp();
    this.log('browser closed');
  }

  private send(method: string, params: Record<string, unknown>, sessionId?: string, timeoutMs = 15_000): Promise<Record<string, unknown>> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('not connected'));
    const id = this.seq++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timeout`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
    });
  }

  private onMessage(raw: string) {
    let m: { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message?: string }; sessionId?: string };
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof m.id === 'number') {
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      clearTimeout(p.timer);
      if (m.error) p.reject(new Error(m.error.message ?? 'cdp error'));
      else p.resolve(m.result ?? {});
      return;
    }
    const params = m.params ?? {};
    switch (m.method) {
      case 'Target.targetCreated':
      case 'Target.targetInfoChanged': {
        // Google từ chối đăng nhập trong trình duyệt bị điều khiển → tự mở cửa sổ đăng nhập không CDP (tối đa 1 lần / phút)
        const ti = params.targetInfo as TargetInfo | undefined;
        if (ti?.type === 'page' && isGoogleSignInRejected(ti.url) && Date.now() - this.autoLoginAt > 60_000) {
          this.autoLoginAt = Date.now();
          this.log('Google refused sign-in in the controlled browser — switching to the sign-in window');
          void this.login({ app: this.lastApp });
        }
        this.leaveIfNotBandlab(params.targetInfo as TargetInfo);
        this.maybeAttach(params.targetInfo as TargetInfo);
        break;
      }
      case 'Target.targetDestroyed':
        for (const [sid, s] of this.sessions) if (s.targetId === params.targetId) this.sessions.delete(sid);
        break;
      case 'Target.detachedFromTarget':
        this.sessions.delete(String(params.sessionId));
        break;
      case 'Runtime.executionContextCreated': {
        // trang mới nạp (tải lại / chuyển trang): chèn lại nếu script tự chạy chưa kịp (có chặn chạy hai lần)
        const ctx = params.context as { id?: number; origin?: string; auxData?: { isDefault?: boolean } } | undefined;
        if (m.sessionId && this.sessions.has(m.sessionId) && ctx?.auxData?.isDefault && typeof ctx.id === 'number' && isBandlabUrl(ctx.origin ?? '')) {
          void this.send('Runtime.evaluate', { expression: PAGE_JS, contextId: ctx.id }, m.sessionId).catch(() => undefined);
        }
        break;
      }
      case 'Runtime.bindingCalled':
        if (params.name === '__kamiSend' && m.sessionId) this.onPage(m.sessionId, String(params.payload ?? ''));
        break;
    }
  }

  /** Tab đã gắn chuyển sang trang không phải BandLab (bấm link, chuyển hướng): tháo CDP, quên phiên. Binding
   *  `__kamiSend` và script tiêm vẫn còn trong tab đó nếu không tháo → trang lạ có thể giả làm Studio và nhận file. */
  private leaveIfNotBandlab(t: TargetInfo | undefined) {
    if (!t) return;
    for (const [sid, s] of this.sessions) {
      if (s.targetId !== t.targetId) continue;
      s.url = t.url;
      if (isBandlabUrl(t.url)) continue;
      this.sessions.delete(sid);
      void this.send('Target.detachFromTarget', { sessionId: sid }).catch(() => undefined);
      this.log('tab left bandlab.com — detached');
      this.checkUp();
    }
  }

  private maybeAttach(t: TargetInfo | undefined) {
    if (!t || t.type !== 'page' || !isBandlabUrl(t.url)) return;
    if (this.attaching.has(t.targetId) || [...this.sessions.values()].some((s) => s.targetId === t.targetId)) return;
    this.attaching.add(t.targetId);
    void (async () => {
      try {
        const r = await this.send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
        const sid = String(r.sessionId);
        this.sessions.set(sid, { targetId: t.targetId, url: t.url, studio: false, seen: Date.now() });
        await this.send('Page.enable', {}, sid);
        await this.send('Runtime.enable', {}, sid);
        await this.send('Runtime.addBinding', { name: '__kamiSend' }, sid);
        await this.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_JS }, sid);
        await this.send('Runtime.evaluate', { expression: PAGE_JS }, sid);
        this.log(`injected into ${new URL(t.url).pathname}`);
        void this.pushDock(sid);
      } catch (e) {
        this.log(`attach failed: ${(e as Error).message}`);
      } finally {
        this.attaching.delete(t.targetId);
      }
    })();
  }

  private onPage(sid: string, payload: string) {
    const s = this.sessions.get(sid);
    const m = parsePageMessage(payload);
    if (!s || !m || !isBandlabUrl(s.url)) return;
    s.seen = Date.now();
    if (m.type === 'ready') {
      const was = s.studio;
      s.studio = m.studio;
      if (m.studio) this.setBroken([]);
      else if (m.broken.length) this.setBroken(m.broken);
      this.checkUp();
      if (m.studio && !was) void this.pushDock(sid);
      if (this.best() === sid) this.setProject(m.project ?? null);
      else if (!this.best()) this.setProject(null);
    } else if (m.type === 'dock') {
      this.o.onDock?.(m.action, m.action === 'send' ? m.index : -1);
    } else if (m.type === 'transport') {
      s.studio = true;
      this.checkUp();
      if (this.best() === sid) this.o.onTransport(m.state);
    } else if (m.type === 'result') {
      const done = this.results.get(m.id);
      this.results.delete(m.id);
      done?.({ ok: m.ok, error: m.error });
    }
  }

  /** Tab Studio mới nhất còn sống. */
  private best(): string | null {
    let pick: string | null = null;
    let at = 0;
    const now = Date.now();
    for (const [sid, s] of this.sessions) if (s.studio && isBandlabUrl(s.url) && now - s.seen < 6000 && s.seen > at) (pick = sid), (at = s.seen);
    return pick;
  }

  private checkUp() {
    const up = this.running && this.best() !== null;
    if (up !== this.up) {
      this.up = up;
      if (!up) this.setProject(null);
      this.o.onConnected(up);
    }
  }

  private setProject(p: Project | null) {
    if ((p?.id ?? '') === (this.project?.id ?? '') && (p?.name ?? '') === (this.project?.name ?? '')) return;
    this.project = p;
    this.o.onProject?.(p);
  }

  private setBroken(list: string[]) {
    if (list.join(',') === this.broken.join(',')) return;
    this.broken = list;
    if (list.length) this.log(`BandLab changed: missing ${list.join(', ')}`);
    this.o.onBroken?.(list);
  }

  private async focus(newWindow = false) {
    try {
      const sid = this.best() ?? [...this.sessions.keys()].at(-1);
      const s = sid ? this.sessions.get(sid) : undefined;
      if (s) await this.send('Target.activateTarget', { targetId: s.targetId });
      else await this.send('Target.createTarget', { url: BANDLAB_STUDIO, newWindow });
    } catch (e) {
      this.log(`focus failed: ${(e as Error).message}`);
    }
  }

  // ---------------------------------------------------------------- Dock
  get dockState(): DockState {
    return this.dock;
  }

  setDock(d: DockState) {
    this.dock = d;
    void this.pushDock();
  }

  /** đưa dữ liệu Dock (không có đường dẫn trên máy) vào trang Studio */
  private async pushDock(only?: string) {
    const js = `window.__kamiDock && window.__kamiDock(${JSON.stringify(dockView(this.dock))})`;
    for (const sid of only ? [only] : [...this.sessions.keys()]) {
      await this.send('Runtime.evaluate', { expression: js }, sid).catch(() => undefined);
    }
  }

  /** dòng trạng thái ngắn trong Dock (kết quả gửi file) */
  async dockStatus(text: string) {
    const js = `window.__kamiDockStatus && window.__kamiDockStatus(${JSON.stringify(text.slice(0, 120))})`;
    for (const sid of this.sessions.keys()) await this.send('Runtime.evaluate', { expression: js }, sid).catch(() => undefined);
  }

  /** playhead hiện tại của Studio (giây) — để Dock gửi file vào đúng chỗ */
  async playhead(): Promise<number> {
    const sid = this.best();
    if (!sid) return 0;
    try {
      const r = await this.send('Runtime.evaluate', { expression: `(() => { try { return Number(angular.element(document).injector().get(${JSON.stringify(BL.services.state)}).crTime) || 0 } catch { return 0 } })()`, returnByValue: true }, sid);
      const v = Number((r.result as { value?: unknown } | undefined)?.value);
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch {
      return 0;
    }
  }

  // ---------------------------------------------------------------- cửa sổ
  private async windowId(): Promise<{ windowId: number; bounds: WindowBounds } | null> {
    const sid = this.best() ?? [...this.sessions.keys()].at(-1);
    const s = sid ? this.sessions.get(sid) : undefined;
    if (!s) return null;
    const r = await this.send('Browser.getWindowForTarget', { targetId: s.targetId });
    return { windowId: Number(r.windowId), bounds: r.bounds as WindowBounds };
  }

  /** Vị trí / cỡ cửa sổ BandLab (toạ độ màn hình theo DIP). */
  async getWindow(): Promise<{ ok: boolean; bounds?: WindowBounds; error?: string }> {
    try {
      const w = await this.windowId();
      return w ? { ok: true, bounds: w.bounds } : { ok: false, error: 'err.noConnector' };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  /** Đặt cửa sổ BandLab: bounds (normal) hoặc phóng to / toàn màn / thu nhỏ. */
  async setWindow(b: WindowBounds): Promise<{ ok: boolean; bounds?: WindowBounds; error?: string }> {
    try {
      const w = await this.windowId();
      if (!w) return { ok: false, error: 'err.noConnector' };
      if (b.windowState === 'normal') {
        // đang phóng to / toàn màn thì phải về normal trước rồi mới đặt được cỡ
        if (w.bounds.windowState && w.bounds.windowState !== 'normal') await this.send('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
        await this.send('Browser.setWindowBounds', { windowId: w.windowId, bounds: { left: b.left, top: b.top, width: b.width, height: b.height } });
      } else {
        if (w.bounds.windowState === 'minimized' || (w.bounds.windowState !== 'normal' && b.windowState !== w.bounds.windowState)) {
          await this.send('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
        }
        await this.send('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: b.windowState } });
      }
      if (b.windowState !== 'minimized') await this.focus();
      return await this.getWindow();
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  /** Gửi lệnh vào tab Studio; file (nếu có) đi trước theo từng khúc. */
  async command(id: string, command: string, args: Record<string, unknown>, file?: Uint8Array, timeoutMs = 120_000): Promise<CommandResult> {
    const sid = this.best();
    if (!sid) return { ok: false, error: 'err.noConnector' };
    try {
      let fileId: string | undefined;
      if (file) {
        fileId = `f${id}`;
        for (const part of chunks(file)) {
          await this.send('Runtime.evaluate', { expression: `window.__kamiChunk(${JSON.stringify(fileId)},${JSON.stringify(part)})` }, sid, 60_000);
        }
      }
      const result = new Promise<CommandResult>((resolve) => {
        const t = setTimeout(() => {
          this.results.delete(id);
          resolve({ ok: false, error: 'err.timeout' });
        }, timeoutMs);
        this.results.set(id, (r) => (clearTimeout(t), resolve(r)));
      });
      await this.send('Runtime.evaluate', { expression: `window.__kamiRun(${JSON.stringify({ id, command, args, fileId })})` }, sid);
      if (command === 'importFile') void this.focus();
      return await result;
    } catch (e) {
      this.results.delete(id);
      return { ok: false, error: (e as Error).message };
    }
  }

  stop() {
    clearInterval(this.timer);
    try {
      this.ws?.close();
    } catch {
      /* đã đóng */
    }
    this.ws = null;
  }

  /** chỉ dùng cho test: tắt trình duyệt do bridge mở */
  killBrowser() {
    this.proc?.kill();
  }
}

interface TargetInfo {
  targetId: string;
  type: string;
  url: string;
}
