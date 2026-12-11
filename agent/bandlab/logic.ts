// Logic thuần cho cầu nối BandLab (không DOM, không mạng) — unit test ở tests/unit/bandlab.test.ts.
// Không import node:* — trang BandLab (page.ts) cũng dùng file này.
const join = (...p: string[]) => p.join('\\');

/** tên connector mà app thấy */
export const CONNECTOR_NAME = 'bandlab';
export const BANDLAB_STUDIO = 'https://www.bandlab.com/studio';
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
  | { type: 'ready'; studio: boolean }
  | { type: 'transport'; state: PlayState }
  | { type: 'result'; id: string; ok: boolean; error?: string };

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
  if (m.type === 'ready') return { type: 'ready', studio: m.studio === true };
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
