// Cầu nối BandLab: mở trình duyệt thật của máy (hồ sơ riêng, cổng gỡ lỗi CDP) và tiêm page.ts vào trang BandLab.
// Không extension, không webview. Trang gửi tin qua binding __kamiSend; agent gọi __kamiRun / __kamiChunk.
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Subprocess } from 'bun';
import type { CommandResult } from '../../src/shared/contracts.ts';
import { BANDLAB_STUDIO, chunks, findBrowser, isBandlabUrl, parseDevToolsActivePort, parsePageMessage, type PlayState } from './logic.ts';
import { pageScript } from './bundle.ts' with { type: 'macro' };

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
  log?(msg: string): void;
}

interface Session {
  targetId: string;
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
  browserName = '';

  constructor(private o: BridgeOptions) {
    this.timer = setInterval(() => this.checkUp(), 1000);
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
  async open(): Promise<{ ok: boolean; error?: string; browser?: string }> {
    if (!this.running && !(await this.connectExisting())) {
      const b = findBrowser(this.o.browser, process.env, existsSync, process.platform);
      if (!b) return { ok: false, error: 'err.noBrowser' };
      mkdirSync(this.o.profileDir, { recursive: true });
      rmSync(this.portFile(), { force: true });
      const args = [
        b.path,
        '--remote-debugging-port=0',
        `--user-data-dir=${this.o.profileDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        ...(this.o.extraArgs ?? []),
        BANDLAB_STUDIO,
      ];
      this.log(`start ${b.name}`);
      this.proc = Bun.spawn(args, { stdout: 'ignore', stderr: 'ignore' });
      this.browserName = b.name;
      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline && !this.running) {
        await Bun.sleep(250);
        if (existsSync(this.portFile())) await this.connectExisting();
      }
      if (!this.running) return { ok: false, error: 'err.browserStart' };
      return { ok: true, browser: this.browserName };
    }
    await this.focus();
    return { ok: true, browser: this.browserName };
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
      case 'Target.targetInfoChanged':
        this.maybeAttach(params.targetInfo as TargetInfo);
        break;
      case 'Target.targetDestroyed':
        for (const [sid, s] of this.sessions) if (s.targetId === params.targetId) this.sessions.delete(sid);
        break;
      case 'Target.detachedFromTarget':
        this.sessions.delete(String(params.sessionId));
        break;
      case 'Runtime.executionContextCreated': {
        // trang mới nạp (tải lại / chuyển trang): chèn lại nếu script tự chạy chưa kịp (có chặn chạy hai lần)
        const ctx = params.context as { id?: number; auxData?: { isDefault?: boolean } } | undefined;
        if (m.sessionId && this.sessions.has(m.sessionId) && ctx?.auxData?.isDefault && typeof ctx.id === 'number') {
          void this.send('Runtime.evaluate', { expression: PAGE_JS, contextId: ctx.id }, m.sessionId).catch(() => undefined);
        }
        break;
      }
      case 'Runtime.bindingCalled':
        if (params.name === '__kamiSend' && m.sessionId) this.onPage(m.sessionId, String(params.payload ?? ''));
        break;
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
        this.sessions.set(sid, { targetId: t.targetId, studio: false, seen: Date.now() });
        await this.send('Page.enable', {}, sid);
        await this.send('Runtime.enable', {}, sid);
        await this.send('Runtime.addBinding', { name: '__kamiSend' }, sid);
        await this.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_JS }, sid);
        await this.send('Runtime.evaluate', { expression: PAGE_JS }, sid);
        this.log(`injected into ${new URL(t.url).pathname}`);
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
    if (!s || !m) return;
    s.seen = Date.now();
    if (m.type === 'ready') {
      s.studio = m.studio;
      this.checkUp();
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
    for (const [sid, s] of this.sessions) if (s.studio && now - s.seen < 6000 && s.seen > at) (pick = sid), (at = s.seen);
    return pick;
  }

  private checkUp() {
    const up = this.running && this.best() !== null;
    if (up !== this.up) {
      this.up = up;
      this.o.onConnected(up);
    }
  }

  private async focus() {
    try {
      const sid = this.best() ?? [...this.sessions.keys()].at(-1);
      const s = sid ? this.sessions.get(sid) : undefined;
      if (s) await this.send('Target.activateTarget', { targetId: s.targetId });
      else await this.send('Target.createTarget', { url: BANDLAB_STUDIO });
    } catch (e) {
      this.log(`focus failed: ${(e as Error).message}`);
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
