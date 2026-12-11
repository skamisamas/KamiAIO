// Đọc / ghi SRT.
import { parseTime, round3, sortLines, type Lyrics } from './model.ts';

const ARROW = /^\s*(\d+:\d+:\d+[,.]\d+)\s*-->\s*(\d+:\d+:\d+[,.]\d+)/;

export function parseSrt(text: string): Lyrics {
  const out: Lyrics = { lines: [] };
  const blocks = text.replace(/^﻿/, '').replace(/\r/g, '').split(/\n\s*\n/);
  for (const block of blocks) {
    const rows = block.split('\n').filter((r) => r.trim().length > 0);
    const idx = rows.findIndex((r) => ARROW.test(r));
    if (idx < 0) continue;
    const m = rows[idx]!.match(ARROW)!;
    const t = parseTime(m[1]!.replace(',', '.'));
    const end = parseTime(m[2]!.replace(',', '.'));
    const body = rows
      .slice(idx + 1)
      .map((r) => r.replace(/<[^>]+>/g, '').trim())
      .join(' ')
      .trim();
    if (!body || !Number.isFinite(t)) continue;
    out.lines.push({ t, end: Number.isFinite(end) ? end : undefined, text: body });
  }
  out.lines = sortLines(out.lines);
  return out;
}

function srtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${p2(h)}:${p2(m)}:${p2(s)},${String(r).padStart(3, '0')}`;
}

function p2(n: number): string {
  return String(n).padStart(2, '0');
}

export function serializeSrt(lyrics: Lyrics): string {
  const timed = lyrics.lines.filter((l) => Number.isFinite(l.t));
  const out: string[] = [];
  timed.forEach((l, i) => {
    const next = timed[i + 1];
    const end = l.end ?? (next ? next.t : l.t + 4);
    out.push(String(i + 1), `${srtTime(l.t)} --> ${srtTime(round3(Math.max(end, l.t + 0.1)))}`, l.text, '');
  });
  return out.join('\n');
}
