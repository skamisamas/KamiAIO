// Canh giờ bằng cách "tap theo nhạc". Hàm thuần: nhận trạng thái + hành động, trả trạng thái mới.
import { autoWords, round3, type LyricLine, type Lyrics } from './model.ts';

export type TapMode = 'line' | 'word';

export interface TapState {
  lines: LyricLine[];
  mode: TapMode;
  /** dòng đang chờ tap */
  line: number;
  /** chữ đang chờ tap (chế độ word) */
  word: number;
  /** lịch sử để hoàn tác */
  history: { line: number; word: number; lines: LyricLine[] }[];
}

export function startTap(lyrics: Lyrics, mode: TapMode, fromLine = 0): TapState {
  const lines = lyrics.lines.map((l) => ({
    ...l,
    words:
      mode === 'word'
        ? (l.words && l.words.length ? l.words : autoWords(l.text, 0, 0)).map((w) => ({ ...w }))
        : l.words?.map((w) => ({ ...w })),
  }));
  return { lines, mode, line: Math.max(0, Math.min(fromLine, lines.length)), word: 0, history: [] };
}

export function tapDone(s: TapState): boolean {
  return s.line >= s.lines.length;
}

/** Ghi mốc thời gian t cho vị trí hiện tại rồi tiến tới vị trí kế. */
export function tap(s: TapState, t: number): TapState {
  if (tapDone(s)) return s;
  const time = round3(Math.max(0, t));
  const lines = s.lines.map((l) => ({ ...l, words: l.words?.map((w) => ({ ...w })) }));
  const hist = [...s.history, { line: s.line, word: s.word, lines: s.lines }].slice(-500);
  const cur = lines[s.line]!;
  if (s.mode === 'line') {
    cur.t = time;
    // không ép end; nếu có words cũ thì giãn lại theo dòng mới ở finalize
    return { ...s, lines, line: s.line + 1, word: 0, history: hist };
  }
  const words = cur.words ?? [];
  if (s.word === 0) cur.t = time;
  if (words[s.word]) words[s.word]!.t = time;
  const nextWord = s.word + 1;
  if (nextWord >= words.length) return { ...s, lines, line: s.line + 1, word: 0, history: hist };
  return { ...s, lines, word: nextWord, history: hist };
}

/** Đánh dấu kết thúc dòng trước (khoảng nghỉ giữa hai câu). */
export function tapEnd(s: TapState, t: number): TapState {
  const idx = s.line - 1;
  if (idx < 0) return s;
  const lines = s.lines.map((l, i) => (i === idx ? { ...l, end: round3(t) } : l));
  return { ...s, lines, history: [...s.history, { line: s.line, word: s.word, lines: s.lines }] };
}

export function undo(s: TapState): TapState {
  const last = s.history[s.history.length - 1];
  if (!last) return s;
  return { ...s, lines: last.lines, line: last.line, word: last.word, history: s.history.slice(0, -1) };
}

/** Kết thúc phiên tap: trả về Lyrics; chế độ line thì chia lại chữ đều trong dòng nếu dòng có words. */
export function finishTap(s: TapState, base: Lyrics): Lyrics {
  const lines = s.lines.map((l, i) => {
    if (s.mode === 'line' && l.words && l.words.length && Number.isFinite(l.t)) {
      const next = s.lines[i + 1];
      const end = l.end ?? (next && Number.isFinite(next.t) ? next.t : l.t + 4);
      return { ...l, words: autoWords(l.text, l.t, end) };
    }
    return l;
  });
  return { ...base, lines };
}
