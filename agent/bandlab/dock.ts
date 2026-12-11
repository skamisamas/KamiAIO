// KamiAIO Dock: bảng nhỏ nằm trong trang BandLab Studio (Shadow DOM đóng, không ảnh hưởng CSS của BandLab).
// Chỉ dựng bằng createElement + textContent (không innerHTML với dữ liệu ngoài), không gọi mạng.
// Nhận dữ liệu từ agent qua update(); bấm nút → post() (binding __kamiSend). Vị trí / thu gọn nhớ trong localStorage.
import type { DockView } from './logic.ts';

export interface DockLabels {
  title: string;
  now: string;
  next: string;
  files: string;
  send: string;
  open: string;
  empty: string;
  sending: string;
  tracks: string;
}

const DEFAULT_LABELS: DockLabels = {
  title: 'KamiAIO',
  now: 'Now',
  next: 'Next',
  files: 'Send to this project',
  send: 'Send',
  open: 'Open KamiAIO',
  empty: 'Open a song in KamiAIO',
  sending: 'Sending…',
  tracks: '{n} tracks',
};

const KEY = 'kamiDock';
const CSS = `
:host { all: initial; }
.dock { position: fixed; z-index: 2147483000; width: 300px; font: 13px/1.35 "Segoe UI", system-ui, sans-serif;
  color: #f3e2c0; background: #2a1c21; border: 3px solid #8a5a3c; border-radius: 6px;
  box-shadow: 0 6px 24px rgba(0,0,0,.45); user-select: none; }
.head { display: flex; align-items: center; gap: 8px; padding: 6px 8px; background: #4a3036; cursor: grab; border-radius: 3px 3px 0 0; }
.head:active { cursor: grabbing; }
.dot { width: 10px; height: 10px; border-radius: 50%; background: #c0504d; flex: none; }
.dot.on { background: #6fbf5a; }
.title { font-weight: 700; flex: 1; letter-spacing: .5px; }
.time { font-variant-numeric: tabular-nums; opacity: .8; font-size: 12px; }
button { font: inherit; color: #2a1c21; background: #f3e2c0; border: 2px solid #8a5a3c; border-radius: 4px;
  min-height: 36px; padding: 2px 12px; cursor: pointer; }
button:hover { background: #ffd98a; }
button:disabled { opacity: .55; cursor: default; }
.icon { min-width: 36px; padding: 0; font-weight: 700; }
.body { padding: 8px 10px 10px; display: flex; flex-direction: column; gap: 8px; }
.dock.collapsed .body { display: none; }
.lbl { font-size: 11px; text-transform: uppercase; opacity: .65; letter-spacing: .6px; }
.line { font-size: 16px; font-weight: 700; color: #ffd98a; min-height: 21px; word-wrap: break-word; }
.next { opacity: .75; min-height: 18px; word-wrap: break-word; }
.files { display: flex; flex-direction: column; gap: 4px; }
.file { display: flex; align-items: center; gap: 8px; }
.file span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.empty { opacity: .65; font-style: italic; }
.status { font-size: 12px; min-height: 16px; opacity: .85; }
.open { width: 100%; }
`;

type Post = (m: Record<string, unknown>) => void;

export class Dock {
  private host: HTMLDivElement | null = null;
  private root!: HTMLDivElement;
  private el: Record<string, HTMLElement> = {};
  private view: DockView | null = null;
  private labels: DockLabels = { ...DEFAULT_LABELS };
  private studioOk = false;
  private lastPush = 0;
  private sending = -1;

  constructor(private post: Post) {}

  /** dữ liệu mới từ agent */
  update(view: DockView) {
    this.view = view;
    this.lastPush = Date.now();
    if (view.labels) for (const k of Object.keys(DEFAULT_LABELS) as (keyof DockLabels)[]) {
      const v = (view.labels as Partial<DockLabels>)[k];
      this.labels[k] = typeof v === 'string' && v ? v.slice(0, 60) : DEFAULT_LABELS[k];
    }
    this.render();
  }

  /** kết quả gửi file từ agent */
  status(text: string) {
    this.sending = -1;
    if (this.el.status) this.el.status.textContent = text.slice(0, 120);
    this.render();
  }

  /** gọi mỗi nhịp: trang có ổn không + playhead / số track */
  tick(studioOk: boolean, timeSec: number | null, tracks: number | null) {
    this.studioOk = studioOk;
    const show = studioOk && !!this.view?.enabled;
    if (!show) {
      if (this.host) this.host.style.display = 'none';
      return;
    }
    this.mount();
    this.host!.style.display = '';
    this.el.dot!.classList.toggle('on', Date.now() - this.lastPush < 12_000);
    if (timeSec !== null) {
      const m = Math.floor(timeSec / 60);
      const s = Math.floor(timeSec % 60);
      this.el.time!.textContent = `${m}:${String(s).padStart(2, '0')}${tracks !== null ? ` · ${this.labels.tracks.replace('{n}', String(tracks))}` : ''}`;
    }
  }

  private mount() {
    if (this.host) return;
    const host = document.createElement('div');
    host.id = 'kami-dock-host';
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);
    const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement | ShadowRoot): HTMLElementTagNameMap[K] => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      parent.appendChild(e);
      return e;
    };
    const root = mk('div', 'dock', shadow);
    const head = mk('div', 'head', root);
    this.el.dot = mk('span', 'dot', head);
    this.el.title = mk('span', 'title', head);
    this.el.time = mk('span', 'time', head);
    const fold = mk('button', 'icon', head);
    fold.title = 'Collapse';
    const body = mk('div', 'body', root);
    this.el.nowLbl = mk('div', 'lbl', body);
    this.el.line = mk('div', 'line', body);
    this.el.nextLbl = mk('div', 'lbl', body);
    this.el.next = mk('div', 'next', body);
    this.el.filesLbl = mk('div', 'lbl', body);
    this.el.files = mk('div', 'files', body);
    this.el.status = mk('div', 'status', body);
    const open = mk('button', 'open', body);
    open.addEventListener('click', () => this.post({ type: 'dock', action: 'open' }));
    this.el.open = open;
    this.el.fold = fold;
    this.root = root;

    const saved = this.load();
    root.classList.toggle('collapsed', saved.c);
    fold.textContent = saved.c ? '+' : '–';
    fold.addEventListener('click', () => {
      const c = !root.classList.contains('collapsed');
      root.classList.toggle('collapsed', c);
      fold.textContent = c ? '+' : '–';
      this.save();
    });
    this.place(saved.x, saved.y);
    // kéo bằng thanh tiêu đề
    head.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).tagName === 'BUTTON') return;
      const r = root.getBoundingClientRect();
      const dx = e.clientX - r.left;
      const dy = e.clientY - r.top;
      head.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => this.place(ev.clientX - dx, ev.clientY - dy);
      const up = () => {
        head.removeEventListener('pointermove', move);
        head.removeEventListener('pointerup', up);
        this.save();
      };
      head.addEventListener('pointermove', move);
      head.addEventListener('pointerup', up);
    });
    window.addEventListener('resize', () => {
      const r = root.getBoundingClientRect();
      this.place(r.left, r.top);
    });
    (document.body ?? document.documentElement).appendChild(host);
    this.host = host;
    this.render();
  }

  private place(x: number, y: number) {
    const w = this.root.offsetWidth || 300;
    const h = this.root.offsetHeight || 60;
    const cx = Math.min(Math.max(0, x), Math.max(0, innerWidth - w));
    const cy = Math.min(Math.max(0, y), Math.max(0, innerHeight - h));
    this.root.style.left = `${Math.round(cx)}px`;
    this.root.style.top = `${Math.round(cy)}px`;
  }

  private load(): { x: number; y: number; c: boolean } {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) return { x: v.x, y: v.y, c: v.c === true };
    } catch {
      /* hỏng thì về mặc định */
    }
    return { x: innerWidth - 320, y: 80, c: false };
  }

  private save() {
    const r = this.root.getBoundingClientRect();
    try {
      localStorage.setItem(KEY, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top), c: this.root.classList.contains('collapsed') }));
    } catch {
      /* không lưu được cũng không sao */
    }
  }

  private render() {
    if (!this.host || !this.view) return;
    const v = this.view;
    const L = this.labels;
    this.el.title!.textContent = v.owner ? `${L.title} · ${v.owner}` : L.title;
    this.el.nowLbl!.textContent = L.now;
    this.el.nextLbl!.textContent = L.next;
    this.el.filesLbl!.textContent = L.files;
    this.el.open!.textContent = L.open;
    this.el.line!.textContent = v.line || '—';
    this.el.next!.textContent = v.next;
    const box = this.el.files!;
    while (box.firstChild) box.removeChild(box.firstChild);
    if (!v.files.length) {
      const e = document.createElement('div');
      e.className = 'empty';
      e.textContent = L.empty;
      box.appendChild(e);
    }
    v.files.forEach((f, i) => {
      const row = document.createElement('div');
      row.className = 'file';
      const name = document.createElement('span');
      name.textContent = f.name;
      name.title = f.name;
      const b = document.createElement('button');
      b.textContent = this.sending === i ? L.sending : L.send;
      b.disabled = this.sending !== -1;
      b.dataset.kamiSend = String(i);
      b.addEventListener('click', () => {
        this.sending = i;
        this.el.status!.textContent = '';
        this.render();
        this.post({ type: 'dock', action: 'send', index: i });
      });
      row.append(name, b);
      box.appendChild(row);
    });
  }

  /** chỉ cho test: đọc chữ đang hiện */
  snapshot(): { visible: boolean; line: string; next: string; files: string[]; status: string } {
    return {
      visible: !!this.host && this.host.style.display !== 'none' && this.studioOk,
      line: this.el.line?.textContent ?? '',
      next: this.el.next?.textContent ?? '',
      files: [...(this.el.files?.querySelectorAll('.file span') ?? [])].map((e) => e.textContent ?? ''),
      status: this.el.status?.textContent ?? '',
    };
  }

  /** chỉ cho test: bấm Send file thứ i */
  clickSend(i: number): boolean {
    const b = this.el.files?.querySelector<HTMLButtonElement>(`button[data-kami-send="${i}"]`);
    if (!b || b.disabled) return false;
    b.click();
    return true;
  }
}
