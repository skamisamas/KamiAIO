// Phụ đề ASS cho video karaoke MP4: chữ chạy màu từng chữ (\kf), hai dòng luân phiên ở cuối khung, font BoldPixels.
// Hàm thuần — dữ liệu lời giống module Karaoke (modules/karaoke/lyrics.gd). Unit test ở tests/unit/audio.test.ts.

export interface AssWord {
  t: number;
  text: string;
}
export interface AssLine {
  t: number | null;
  end?: number | null;
  text: string;
  words?: AssWord[] | null;
}
export interface AssDisplay {
  font_size?: number;
  color?: string;
  highlight?: string;
  outline?: string;
  align?: string;
  show_title?: boolean;
}
export interface AssInput {
  lines: AssLine[];
  /** [offset] của LRC (ms, dương = lời hiện sớm hơn) */
  offsetMs?: number;
  display?: AssDisplay;
  title?: string;
  artist?: string;
  fontName: string;
  width?: number;
  height?: number;
}

const MAX_LINES = 2000;
const timed = (t: unknown): t is number => typeof t === 'number' && Number.isFinite(t);

/** "#rrggbb" → "&H00BBGGRR" (màu của ASS). */
export function assColor(hex: string | undefined, def: string): string {
  const h = /^#[0-9a-f]{6}$/i.test(hex ?? '') ? hex! : def;
  return `&H00${h.slice(5, 7)}${h.slice(3, 5)}${h.slice(1, 3)}`.toUpperCase();
}

/** giây → "h:mm:ss.cc" */
export function assTime(sec: number): string {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

/** Bỏ ký tự điều khiển của ASS trong lời ({ } \ và xuống dòng). */
export function assText(s: string): string {
  return String(s).replace(/[\r\n]+/g, ' ').replace(/\\/g, '/').replace(/\{/g, '(').replace(/\}/g, ')');
}

/** Chia đều thời gian dòng cho từng chữ theo độ dài (giống auto_words của Karaoke). */
export function autoWords(text: string, start: number, end: number): AssWord[] {
  const tokens: string[] = [];
  for (const m of text.matchAll(/\S+\s*|\s+/g)) {
    const p = m[0];
    if (p.trim() === '' && tokens.length) tokens[tokens.length - 1] += p;
    else if (p.trim() !== '') tokens.push(p);
  }
  const total = Math.max(1, tokens.reduce((a, w) => a + Math.max(1, w.trim().length), 0));
  const span = Math.max(0, end - start);
  let acc = 0;
  return tokens.map((w) => {
    const r = { t: start + (span * acc) / total, text: w };
    acc += Math.max(1, w.trim().length);
    return r;
  });
}

export function karaokeAss(o: AssInput): string {
  const W = o.width ?? 1280;
  const H = o.height ?? 720;
  const d = o.display ?? {};
  const fs = Math.round(Math.min(160, Math.max(16, Number(d.font_size ?? 44) * 1.4)));
  const shift = (o.offsetMs ?? 0) / 1000;
  const lines = o.lines.filter((l) => timed(l.t) && String(l.text ?? '').trim() !== '').slice(0, MAX_LINES);
  lines.sort((a, b) => a.t! - b.t!);
  const primary = assColor(d.highlight, '#f3c13a');
  const secondary = assColor(d.color, '#fff8e4');
  const outline = assColor(d.outline, '#2b1f24');
  const font = assText(o.fontName).replace(/,/g, ' ');
  const marginV = Math.round(H * 0.07);
  const out = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${W}`,
    `PlayResY: ${H}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Lyric,${font},${fs},${primary},${secondary},${outline},&H64000000,0,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(fs / 12))},0,${d.align === 'left' ? 1 : 2},${Math.round(W * 0.05)},${Math.round(W * 0.05)},${marginV},1`,
    `Style: Title,${font},${Math.round(fs * 1.3)},${primary},${primary},${outline},&H64000000,0,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(fs / 10))},0,5,40,40,0,1`,
    `Style: Artist,${font},${Math.round(fs * 0.7)},${secondary},${secondary},${outline},&H64000000,0,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(fs / 14))},0,5,40,40,0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const at = (t: number) => t - shift;
  const first = lines.length ? at(lines[0]!.t!) : 0;
  if (d.show_title !== false && o.title && first > 2.5) {
    const end = assTime(first - 1);
    out.push(`Dialogue: 0,${assTime(0)},${end},Title,,0,0,0,,{\\pos(${W / 2},${Math.round(H * 0.45)})}${assText(o.title)}`);
    if (o.artist) out.push(`Dialogue: 0,${assTime(0)},${end},Artist,,0,0,0,,{\\pos(${W / 2},${Math.round(H * 0.58)})}${assText(o.artist)}`);
  }
  // hai chỗ luân phiên: dòng chẵn ở trên, dòng lẻ ở dưới; dòng hiện trước khi hát (từ lúc dòng trước bắt đầu)
  const lineH = Math.round(fs * 1.25);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    const start = at(l.t!);
    const endRaw = timed(l.end) ? l.end : i + 1 < lines.length ? lines[i + 1]!.t! : l.t! + 4;
    const end = Math.max(start + 0.2, at(endRaw));
    const show = Math.max(0, i === 0 ? start - 2 : Math.min(start, at(lines[i - 1]!.t!)));
    const words = l.words && l.words.length ? l.words.filter((w) => timed(w.t)) : autoWords(l.text, l.t!, endRaw);
    let k = `{\\k${Math.round((start - show) * 100)}}`;
    for (let w = 0; w < words.length; w++) {
      const wt = at(words[w]!.t);
      const wend = w + 1 < words.length ? at(words[w + 1]!.t) : end;
      k += `{\\kf${Math.max(1, Math.round((wend - wt) * 100))}}${assText(words[w]!.text)}`;
    }
    const slotMargin = i % 2 === 0 ? marginV + lineH : marginV;
    out.push(`Dialogue: 0,${assTime(show)},${assTime(end + 0.3)},Lyric,,0,0,${slotMargin},,${k}`);
  }
  return `${out.join('\n')}\n`;
}
