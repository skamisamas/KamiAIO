// Logic thuần cho cầu nối BandLab (không DOM, không mạng) — unit test ở tests/unit/bandlab.test.ts.
// Không import node:* — trang BandLab (page.ts) cũng dùng file này.
import { BL } from './selectors.ts';

const join = (...p: string[]) => p.join('\\');

/** tên connector mà app thấy */
export const CONNECTOR_NAME = 'bandlab';
export const BANDLAB_STUDIO = 'https://www.bandlab.com/studio';
export const BANDLAB_LOGIN = 'https://www.bandlab.com/login';
/** cỡ khúc file (byte) gửi vào trang qua CDP */
export const CHUNK_BYTES = 2 * 1024 * 1024;

export interface PlayState {
  playing: boolean;
  timeSec: number;
  bpm?: number;
}

export interface SentMark {
  state: PlayState;
  /** ms, đồng hồ của bên gửi */
  at: number;
}

/** Tin trang BandLab gửi lên agent (qua binding __kamiSend). */
export type FromPage =
  | { type: 'ready'; studio: boolean; broken: string[]; project?: Project | null }
  | { type: 'transport'; state: PlayState }
  | { type: 'result'; id: string; ok: boolean; error?: string }
  | { type: 'dock'; action: 'send'; index: number }
  | { type: 'dock'; action: 'open' };

/** Project BandLab đang mở (mã lấy từ URL, tên từ tiêu đề trang). */
export interface Project {
  id: string;
  name: string;
}

/** Project từ địa chỉ + tiêu đề trang Studio; null nếu không phải trang một project. */
export function projectFrom(href: string, title: string): Project | null {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  if (!u.pathname.startsWith(BL.studioPath)) return null;
  let id = '';
  for (const k of BL.projectParams) {
    const v = u.searchParams.get(k);
    if (v) {
      id = v;
      break;
    }
  }
  if (!id) id = decodeURIComponent(u.pathname.slice(BL.studioPath.length).split('/').filter(Boolean)[0] ?? '');
  return cleanProject({ id, name: title.replace(new RegExp(BL.titleSuffix, 'i'), '') });
}

/** Làm sạch project từ trang (không tin được): mã chỉ chữ / số / - _, tên ≤ 80 ký tự, không ký tự điều khiển. */
export function cleanProject(p: unknown): Project | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  const id = typeof o.id === 'string' ? o.id.trim() : '';
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(id)) return null;
  const name = (typeof o.name === 'string' ? o.name : '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
  return { id, name };
}

/** Một file module đưa lên Dock (đường dẫn tương đối trong thư mục module). */
export interface DockFile {
  module: string;
  path: string;
  name: string;
}

/** Trạng thái Dock app gửi xuống agent. */
export interface DockState {
  enabled: boolean;
  owner: string;
  line: string;
  next: string;
  files: DockFile[];
  /** chữ của Dock theo ngôn ngữ app (trang không có i18n) */
  labels: Record<string, string>;
}

/** Phần trang BandLab được thấy: không có đường dẫn trên máy. */
export interface DockView {
  enabled: boolean;
  owner: string;
  line: string;
  next: string;
  files: { name: string }[];
  labels: Record<string, string>;
}

export const EMPTY_DOCK: DockState = { enabled: false, owner: '', line: '', next: '', files: [], labels: {} };
export const DOCK_LABEL_KEYS = ['title', 'now', 'next', 'files', 'send', 'open', 'empty', 'sending', 'sent', 'failed', 'tracks'] as const;
export const DOCK_MAX_FILES = 6;

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');

/** Làm sạch trạng thái Dock từ app (giới hạn độ dài, bỏ file sai dạng). */
export function sanitizeDock(raw: unknown): DockState {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_DOCK, files: [], labels: {} };
  const r = raw as Record<string, unknown>;
  const files: DockFile[] = [];
  for (const f of Array.isArray(r.files) ? r.files : []) {
    if (files.length >= DOCK_MAX_FILES || !f || typeof f !== 'object') continue;
    const o = f as Record<string, unknown>;
    const module = str(o.module, 40);
    const path = str(o.path, 300);
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(module) || !path || path.includes('..')) continue;
    files.push({ module, path, name: str(o.name, 80) || path.split('/').pop()! });
  }
  const labels: Record<string, string> = {};
  const rl = r.labels && typeof r.labels === 'object' ? (r.labels as Record<string, unknown>) : {};
  for (const k of DOCK_LABEL_KEYS) if (str(rl[k], 60)) labels[k] = str(rl[k], 60);
  return { enabled: r.enabled === true, owner: str(r.owner, 40), line: str(r.line, 200), next: str(r.next, 200), files, labels };
}

export function dockView(d: DockState): DockView {
  return { enabled: d.enabled, owner: d.owner, line: d.line, next: d.next, files: d.files.map((f) => ({ name: f.name })), labels: { ...d.labels } };
}

export type WindowState = 'normal' | 'maximized' | 'minimized' | 'fullscreen';
export interface WindowBounds {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  windowState?: WindowState;
}

/** Đọc yêu cầu đặt cửa sổ BandLab: số nguyên trong giới hạn; null nếu sai. */
export function parseLayout(raw: unknown): WindowBounds | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const states: WindowState[] = ['normal', 'maximized', 'minimized', 'fullscreen'];
  const state = (r.state ?? 'normal') as WindowState;
  if (!states.includes(state)) return null;
  if (state !== 'normal') return { windowState: state };
  const n = (v: unknown, lo: number, hi: number) => {
    const x = Number(v);
    return Number.isFinite(x) && x >= lo && x <= hi ? Math.round(x) : null;
  };
  const left = n(r.left, -20000, 20000);
  const top = n(r.top, -20000, 20000);
  const width = n(r.width, 200, 20000);
  const height = n(r.height, 150, 20000);
  if (left === null || top === null || width === null || height === null) return null;
  return { left, top, width, height, windowState: 'normal' };
}

/** Cửa sổ đăng nhập: cùng hồ sơ nhưng **không** có cổng điều khiển (CDP) và không dạng app — Google từ chối đăng nhập
 *  ("This browser or app may not be secure") khi trình duyệt đang bị điều khiển. Cookie đăng nhập nằm trong hồ sơ nên lần
 *  mở BandLab sau (có CDP) vẫn đăng nhập sẵn. */
export function loginArgs(o: { exe: string; profileDir: string; extra?: string[] }): string[] {
  return [o.exe, `--user-data-dir=${o.profileDir}`, '--no-first-run', '--no-default-browser-check', ...(o.extra ?? []), '--new-window', BANDLAB_LOGIN];
}

/** Lệnh mở trình duyệt: hồ sơ riêng, CDP cổng ngẫu nhiên (chỉ 127.0.0.1), BandLab dạng app nếu app = true. */
export function browserArgs(o: { exe: string; profileDir: string; app: boolean; extra?: string[]; url?: string }): string[] {
  const url = o.url ?? BANDLAB_STUDIO;
  return [
    o.exe,
    '--remote-debugging-port=0',
    `--user-data-dir=${o.profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    ...(o.extra ?? []),
    o.app ? `--app=${url}` : url,
  ];
}

/** Có nên gửi trạng thái mới không: đổi phát/dừng, tua, đổi bpm, hoặc tới hạn nhắc lại. */
export function shouldSend(last: SentMark | null, cur: PlayState, nowMs: number): boolean {
  if (!last) return true;
  const p = last.state;
  if (p.playing !== cur.playing) return true;
  if ((p.bpm ?? 0) !== (cur.bpm ?? 0)) return true;
  const elapsed = (nowMs - last.at) / 1000;
  const expected = p.playing ? p.timeSec + elapsed : p.timeSec;
  if (Math.abs(cur.timeSec - expected) > 0.3) return true;
  return elapsed >= (cur.playing ? 1 : 3);
}

/** Đọc tin từ trang; null nếu sai dạng (trang là nơi không tin được). */
export function parsePageMessage(payload: string): FromPage | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  if (m.type === 'ready') {
    const broken = Array.isArray(m.broken) ? m.broken.filter((x): x is string => typeof x === 'string').slice(0, 20).map((x) => x.slice(0, 60)) : [];
    return { type: 'ready', studio: m.studio === true, broken, project: cleanProject(m.project) };
  }
  if (m.type === 'dock') {
    if (m.action === 'open') return { type: 'dock', action: 'open' };
    const i = Number(m.index);
    if (m.action === 'send' && Number.isInteger(i) && i >= 0 && i < DOCK_MAX_FILES) return { type: 'dock', action: 'send', index: i };
    return null;
  }
  if (m.type === 'transport') {
    const s = m.state as Record<string, unknown> | undefined;
    const t = Number(s?.timeSec);
    if (!s || !Number.isFinite(t)) return null;
    const bpm = Number(s.bpm);
    return { type: 'transport', state: { playing: s.playing === true, timeSec: Math.max(0, t), bpm: Number.isFinite(bpm) && bpm > 0 ? bpm : undefined } };
  }
  if (m.type === 'result' && typeof m.id === 'string') {
    return { type: 'result', id: m.id.slice(0, 64), ok: m.ok === true, error: typeof m.error === 'string' ? m.error.slice(0, 300) : undefined };
  }
  return null;
}

/** Trang thuộc BandLab (https, bandlab.com hoặc tên miền con). */
/** Trang "Couldn't sign you in — This browser or app may not be secure" của Google (chặn vì trình duyệt đang có CDP). */
export function isGoogleSignInRejected(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'accounts.google.com' && /\/(rejected|deniedsigninrejected)\b/.test(u.pathname);
  } catch {
    return false;
  }
}

export function isBandlabUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === 'bandlab.com' || u.hostname.endsWith('.bandlab.com'));
  } catch {
    return false;
  }
}

/** Đọc file DevToolsActivePort: dòng 1 = cổng, dòng 2 = đường dẫn WS của trình duyệt. */
export function parseDevToolsActivePort(text: string): { port: number; path: string } | null {
  const [a, b] = text.split(/\r?\n/);
  const port = Number(a);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !b || !b.startsWith('/devtools/browser/')) return null;
  return { port, path: b.trim() };
}

/** Các chỗ trình duyệt hay nằm trên Windows (Chrome trước, rồi Edge, Cốc Cốc). */
export function browserCandidates(env: Record<string, string | undefined>): { name: string; path: string }[] {
  const pf = env.ProgramFiles ?? 'C:\\Program Files';
  const pf86 = env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const local = env.LOCALAPPDATA ?? '';
  const out: { name: string; path: string }[] = [
    { name: 'Chrome', path: join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe') },
    { name: 'Chrome', path: join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe') },
    { name: 'Edge', path: join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
    { name: 'Edge', path: join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
  ];
  if (local) {
    out.splice(2, 0, { name: 'Chrome', path: join(local, 'Google', 'Chrome', 'Application', 'chrome.exe') });
    out.push({ name: 'Cốc Cốc', path: join(local, 'CocCoc', 'Browser', 'Application', 'browser.exe') });
  }
  return out;
}

/** Chọn trình duyệt: KAMI_BROWSER → "browser" trong config (đường dẫn) → tự tìm. */
export function findBrowser(configured: string, env: Record<string, string | undefined>, exists: (p: string) => boolean, platform: string): { name: string; path: string } | null {
  for (const p of [env.KAMI_BROWSER, configured]) {
    if (p && p !== 'default' && exists(p)) return { name: 'Browser', path: p };
  }
  if (platform !== 'win32') {
    for (const p of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']) {
      if (exists(p)) return { name: 'Chrome', path: p };
    }
  }
  return browserCandidates(env).find((c) => exists(c.path)) ?? null;
}

/** Tên track gọn: bỏ đuôi file, cắt 60 ký tự. */
export function trackName(name: unknown): string {
  const s = (typeof name === 'string' ? name : '').replace(/\.[a-z0-9]{2,4}$/i, '').trim();
  return (s || 'KamiAIO').slice(0, 60);
}

export function mimeOf(name: string): string {
  const ext = name.toLowerCase().split('.').pop();
  return ({ wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', flac: 'audio/flac', mid: 'audio/midi' } as Record<string, string>)[ext ?? ''] ?? 'application/octet-stream';
}

/** Chia byte thành các khúc base64 để gửi qua Runtime.evaluate. */
export function* chunks(bytes: Uint8Array, size = CHUNK_BYTES): Generator<string> {
  for (let off = 0; off < bytes.length; off += size) yield (globalThis as unknown as { Buffer: { from(b: Uint8Array): { toString(e: string): string } } }).Buffer.from(bytes.subarray(off, off + size)).toString('base64');
}
