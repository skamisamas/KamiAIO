// Kết nối WebSocket tới agent + trung tâm "nguồn thời gian" (local / plugin).
// Các cửa sổ khác của app (màn karaoke tách riêng) nhận qua BroadcastChannel.
import type { JobInfo, TransportState, WsMessage } from '../shared/contracts.ts';
import { Emitter } from '../core/events.ts';

const LOCAL = 'local';

class Hub {
  private ws: WebSocket | null = null;
  private retry = 0;
  private states = new Map<string, TransportState>();
  private selectedSource = localStorage.getItem('kami.transport.source') ?? LOCAL;
  private connectors: string[] = [];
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
  send(msg: WsMessage) {
    this.ws?.readyState === WebSocket.OPEN && this.ws.send(JSON.stringify(msg));
  }
}

export const hub = new Hub();
