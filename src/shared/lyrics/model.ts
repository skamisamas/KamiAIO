// Mô hình lời bài hát + tiện ích thời gian. Thuần, không DOM.

export interface LyricWord {
  /** giây bắt đầu */
  t: number;
  text: string;
}

export interface LyricLine {
  /** giây bắt đầu; NaN = chưa canh giờ */
  t: number;
  /** giây kết thúc (nếu có) */
  end?: number;
  text: string;
  words?: LyricWord[];
}

export interface Lyrics {
  title?: string;
  artist?: string;
  /** [offset] của LRC, ms (dương = lời hiện sớm hơn, theo chuẩn LRC) */
  offsetMs?: number;
  lines: LyricLine[];
}

export function emptyLyrics(): Lyrics {
  return { lines: [] };
}

/** Sắp xếp theo thời gian, dòng chưa canh giờ giữ nguyên vị trí tương đối ở cuối. */
export function sortLines(lines: LyricLine[]): LyricLine[] {
  const timed = lines.filter((l) => Number.isFinite(l.t)).sort((a, b) => a.t - b.t);
  const untimed = lines.filter((l) => !Number.isFinite(l.t));
  return [...timed, ...untimed];
}

/** Thời điểm kết thúc của dòng i (end riêng, hoặc đầu dòng sau, hoặc +4 giây). */
export function lineEnd(lines: LyricLine[], i: number): number {
  const line = lines[i];
  if (!line) return 0;
  if (line.end !== undefined && Number.isFinite(line.end)) return line.end;
  const next = lines[i + 1];
  if (next && Number.isFinite(next.t)) return next.t;
  return line.t + 4;
}

/** Chỉ số dòng đang hát tại thời điểm t (giây), -1 nếu chưa tới dòng đầu. Tìm nhị phân. */
export function findLineIndex(lines: LyricLine[], t: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const lt = lines[mid]!.t;
    if (Number.isFinite(lt) && lt <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/** Chia đều thời gian trong dòng cho từng chữ theo độ dài chữ. */
export function autoWords(text: string, start: number, end: number): LyricWord[] {
  const parts = text.split(/(\s+)/).filter((p) => p.length > 0);
  const tokens: string[] = [];
  for (const p of parts) {
    if (/^\s+$/.test(p) && tokens.length) tokens[tokens.length - 1] += p;
    else tokens.push(p);
  }
  const weights = tokens.map((w) => Math.max(1, w.trim().length));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const span = Math.max(0, end - start);
  const out: LyricWord[] = [];
  let acc = 0;
  for (let i = 0; i < tokens.length; i++) {
    out.push({ t: round3(start + (span * acc) / total), text: tokens[i]! });
    acc += weights[i]!;
  }
  return out;
}

/**
 * Tiến độ tô màu của dòng tại thời điểm t: số ký tự (có phần lẻ) đã "hát".
 * Có words thì theo từng chữ; không có thì chia đều theo ký tự.
 */
export function sungChars(lines: LyricLine[], i: number, t: number): number {
  const line = lines[i];
  if (!line || !Number.isFinite(line.t)) return 0;
  const end = lineEnd(lines, i);
  const len = line.text.length;
  if (t <= line.t) return 0;
  if (t >= end) return len;
  const words = line.words && line.words.length ? line.words : null;
  if (!words) return (len * (t - line.t)) / Math.max(0.001, end - line.t);
  let chars = 0;
  for (let w = 0; w < words.length; w++) {
    const word = words[w]!;
    const wEnd = w + 1 < words.length ? words[w + 1]!.t : end;
    if (t >= wEnd) {
      chars += word.text.length;
      continue;
    }
    if (t > word.t) chars += (word.text.length * (t - word.t)) / Math.max(0.001, wEnd - word.t);
    break;
  }
  return Math.min(len, chars);
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Dịch mọi mốc thời gian một khoảng (giây). */
export function shiftLyrics(lyrics: Lyrics, deltaSec: number): Lyrics {
  return {
    ...lyrics,
    lines: lyrics.lines.map((l) => ({
      ...l,
      t: Number.isFinite(l.t) ? round3(Math.max(0, l.t + deltaSec)) : l.t,
      end: l.end !== undefined ? round3(Math.max(0, l.end + deltaSec)) : undefined,
      words: l.words?.map((w) => ({ ...w, t: round3(Math.max(0, w.t + deltaSec)) })),
    })),
  };
}

/** Tạo lời chưa canh giờ từ văn bản thô (mỗi dòng không rỗng = một dòng lời). */
export function fromPlainText(text: string): Lyrics {
  return {
    lines: text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .map((s) => ({ t: NaN, text: s })),
  };
}

/** Chuỗi mm:ss.xx */
export function formatTime(sec: number, sep = '.'): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const cs = Math.round(sec * 100);
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${pad(m)}:${pad(s)}${sep}${pad(c)}`;
}

/** Đọc "mm:ss.xx", "m:ss", "hh:mm:ss.xxx", "ss.x" → giây; NaN nếu sai. */
export function parseTime(s: string): number {
  const m = s.trim().match(/^(?:(\d+):)?(?:(\d+):)?(\d+(?:[.,]\d+)?)$/);
  if (!m) return NaN;
  const nums = [m[1], m[2], m[3]].filter((x) => x !== undefined) as string[];
  let total = 0;
  for (const n of nums) total = total * 60 + parseFloat(n.replace(',', '.'));
  return round3(total);
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}
