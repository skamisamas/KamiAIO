// Đọc / ghi LRC (cả LRC mở rộng có mốc từng chữ <mm:ss.xx>).
import { formatTime, parseTime, round3, sortLines, type Lyrics, type LyricLine, type LyricWord } from './model.ts';

const TIME_TAG = /\[(\d+:\d+(?:[.:]\d+)?)\]/g;
const META_TAG = /^\[(ti|ar|al|by|offset|length|re|ve):(.*)\]$/i;
const WORD_TAG = /<(\d+:\d+(?:[.:]\d+)?)>/g;

function tagToSec(tag: string): number {
  // "mm:ss.xx" hoặc "mm:ss:xx"
  const fixed = tag.replace(/^(\d+:\d+):(\d+)$/, '$1.$2');
  return parseTime(fixed);
}

export function parseLrc(text: string): Lyrics {
  const out: Lyrics = { lines: [] };
  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const meta = line.match(META_TAG);
    if (meta) {
      const key = meta[1]!.toLowerCase();
      const val = meta[2]!.trim();
      if (key === 'ti') out.title = val;
      else if (key === 'ar') out.artist = val;
      else if (key === 'offset') {
        const n = parseInt(val, 10);
        if (Number.isFinite(n)) out.offsetMs = n;
      }
      continue;
    }
    const times: number[] = [];
    TIME_TAG.lastIndex = 0;
    let rest = line;
    let m: RegExpExecArray | null;
    // các thẻ thời gian liền nhau ở đầu dòng
    while ((m = /^\[(\d+:\d+(?:[.:]\d+)?)\]/.exec(rest))) {
      const t = tagToSec(m[1]!);
      if (Number.isFinite(t)) times.push(t);
      rest = rest.slice(m[0].length);
    }
    if (!times.length) continue;
    const { text: plain, words } = parseWords(rest);
    for (const t of times) {
      const l: LyricLine = { t, text: plain };
      if (words.length) l.words = words.map((w) => ({ ...w }));
      out.lines.push(l);
    }
  }
  out.lines = sortLines(out.lines);
  return out;
}

function parseWords(s: string): { text: string; words: LyricWord[] } {
  WORD_TAG.lastIndex = 0;
  if (!WORD_TAG.test(s)) return { text: s.trim(), words: [] };
  WORD_TAG.lastIndex = 0;
  const words: LyricWord[] = [];
  const pieces = s.split(WORD_TAG); // [trước, tag, chữ, tag, chữ...]
  let text = pieces[0] ?? '';
  for (let i = 1; i < pieces.length; i += 2) {
    const t = tagToSec(pieces[i]!);
    const w = pieces[i + 1] ?? '';
    if (w.length && Number.isFinite(t)) words.push({ t, text: w });
    text += w;
  }
  // chữ đầu dòng không có thẻ → gộp vào chữ đầu
  const trimmed = text.replace(/\s+$/, '');
  if (words.length) {
    const last = words[words.length - 1]!;
    last.text = last.text.replace(/\s+$/, '');
  }
  return { text: trimmed.replace(/^\s+/, ''), words };
}

export function serializeLrc(lyrics: Lyrics, opts: { words?: boolean } = {}): string {
  const out: string[] = [];
  if (lyrics.title) out.push(`[ti:${lyrics.title}]`);
  if (lyrics.artist) out.push(`[ar:${lyrics.artist}]`);
  if (lyrics.offsetMs) out.push(`[offset:${lyrics.offsetMs}]`);
  out.push('[re:KamiAIO]');
  for (const l of lyrics.lines) {
    if (!Number.isFinite(l.t)) continue;
    let body = l.text;
    if (opts.words !== false && l.words && l.words.length) {
      body = l.words.map((w) => `<${formatTime(round3(w.t))}>${w.text}`).join('');
    }
    out.push(`[${formatTime(l.t)}]${body}`);
  }
  return out.join('\n') + '\n';
}
