// Logic thuần của plugin (không chrome.*, không DOM) — có unit test ở tests/unit/extension.test.ts.

export const DEFAULT_PORT = 17321;
/** tên connector mà app thấy (Karaoke tìm connector có chữ "bandlab") */
export const CONNECTOR_NAME = 'bandlab';
/** cỡ khúc file gửi qua Port (Port của Chrome chỉ chở JSON) */
export const CHUNK_BYTES = 1024 * 1024;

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

/** Đọc số cổng người dùng nhập; null nếu sai. */
export function parsePort(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d{1,5}\s*$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : null;
}

export function wsUrl(port: number): string {
  return `ws://127.0.0.1:${port}/ws`;
}

/** Chỉ tải file qua vé của agent trên máy này (không để lệnh lạ bắt plugin tải chỗ khác). */
export function isTicketUrl(url: unknown, port: number): url is string {
  return typeof url === 'string' && new RegExp(`^http://127\\.0\\.0\\.1:${port}/dl/[A-Za-z0-9_-]{43}$`).test(url);
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Chia file thành các khúc base64. */
export function* chunks(bytes: Uint8Array, size = CHUNK_BYTES): Generator<{ seq: number; offset: number; data: string }> {
  for (let off = 0, seq = 0; off < bytes.length; off += size, seq++) yield { seq, offset: off, data: toBase64(bytes.subarray(off, off + size)) };
}

/** Ghép khúc lại (theo offset), báo đủ khi nhận đủ byte. */
export class Assembler {
  readonly bytes: Uint8Array;
  private got = 0;
  constructor(size: number) {
    this.bytes = new Uint8Array(size);
  }
  add(offset: number, data: string): boolean {
    const part = fromBase64(data);
    if (offset < 0 || offset + part.length > this.bytes.length) throw new Error('chunk out of range');
    this.bytes.set(part, offset);
    this.got += part.length;
    return this.done();
  }
  done(): boolean {
    return this.got >= this.bytes.length;
  }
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
