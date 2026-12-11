// Kết nối WebSocket tới agent + trung tâm "nguồn thời gian" (local / plugin).
// Các cửa sổ khác của app (màn karaoke tách riêng) nhận qua BroadcastChannel.
import type { CommandResult, JobInfo, TransportState, WsMessage } from '../shared/contracts.ts';
import { Emitter } from '../core/events.ts';

const LOCAL = 'local';

class Hub {
  private ws: WebSocket | null = null;
  private retry = 0;
  private states = new Map<string, TransportState>();
  private selectedSource = localStorage.getItem('kami.transport.source') ?? LOCAL;
  private connectors: string[] = [];
  private pending = new Map<string, { done: (r: CommandResult) => void; timer: ReturnType<typeof setTimeout> }>();
  private seq = 0;
  private bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('kami-transport') : null;
  readonly transport = new Emitter<TransportState | null>();
  readonly sourcesChanged = new Emitter<string[]>();
  readonly jobs = new Emitter<JobInfo>();
  readonly online = new Emitter<boolean>();

  constructor() {
    this.bc?.addEventListener('message', (e) => {
      const s = e.data as TransportState;
      if (s && typeof s.timeSec === 'number') this.accept({ ...s, sentAt: performance.now() - (Date.now() - s.sentAt) }, false);
    });
  }

  connect() {
    const ws = new WebSocket(`ws://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      ws.send(JSON.stringify({ type: 'hello', role: 'ui', name: 'app' } satisfies WsMessage));
    };
    ws.onmessage = (e) => {
      let m: WsMessage;
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (m.type === 'transport') this.accept({ ...m.state, sentAt: performance.now() }, true);
      else if (m.type === 'connectors') {
        this.connectors = m.list.map((c) => c.name);
        this.sourcesChanged.emit(this.sources());
      } else if (m.type === 'job') this.jobs.emit(m.job);
      else if (m.type === 'status') this.online.emit(m.online);
      else if (m.type === 'result') this.finish(m.id, { ok: m.ok, error: m.error, data: m.data });
    };
    ws.onclose = () => {
      this.ws = null;
      setTimeout(() => this.connect(), Math.min(5000, 500 * 2 ** this.retry++));
    };
  }

  /** sentAt dùng đồng hồ performance.now() của cửa sổ này */
  private accept(s: TransportState, rebroadcast: boolean) {
    this.states.set(s.source, s);
    if (rebroadcast) this.bc?.postMessage({ ...s, sentAt: Date.now() - (performance.now() - s.sentAt) });
    if (s.source === this.selectedSource) this.transport.emit(s);
  }

  sources(): string[] {
    return [LOCAL, ...this.connectors];
  }
  connectorNames(): string[] {
    return [...this.connectors];
  }
  selected(): string {
    return this.selectedSource;
  }
  select(src: string) {
    this.selectedSource = src;
    localStorage.setItem('kami.transport.source', src);
    this.transport.emit(this.states.get(src) ?? null);
  }
  current(): TransportState | null {
    return this.states.get(this.selectedSource) ?? null;
  }
  publishLocal(s: Omit<TransportState, 'source' | 'sentAt'>) {
    this.accept({ ...s, source: LOCAL, sentAt: performance.now() }, true);
  }
  /** Gửi lệnh tới connector, chờ kết quả (hết giờ → lỗi err.timeout). */
  command(target: string, command: string, args?: unknown, timeoutMs = 120_000): Promise<CommandResult> {
    if (!this.connectors.includes(target) || this.ws?.readyState !== WebSocket.OPEN) return Promise.resolve({ ok: false, error: 'err.noConnector' });
    const id = `c${Date.now().toString(36)}${(this.seq++).toString(36)}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.finish(id, { ok: false, error: 'err.timeout' }), timeoutMs);
      this.pending.set(id, { done: resolve, timer });
      this.send({ type: 'command', target, command, args, id });
    });
  }
  private finish(id: string, r: CommandResult) {
    const p = this.pending.get(id);
    if (!p) return;
    clearTimeout(p.timer);
    this.pending.delete(id);
    p.done(r);
  }
  send(msg: WsMessage) {
    this.ws?.readyState === WebSocket.OPEN && this.ws.send(JSON.stringify(msg));
  }
}

export const hub = new Hub();
