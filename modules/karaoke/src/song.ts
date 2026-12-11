// Bài hát karaoke: lưu ở Karaoke/<tên bài>/song.json (+ lyrics.lrc, lyrics.srt để dùng nơi khác).
import type { FilesApi } from '../../../src/shared/sdk-types.ts';
import type { Lyrics } from '../../../src/shared/lyrics/model.ts';
import { serializeLrc } from '../../../src/shared/lyrics/lrc.ts';
import { serializeSrt } from '../../../src/shared/lyrics/srt.ts';

export interface DisplaySettings {
  fontSize: number;
  color: string;
  highlight: string;
  outline: string;
  bg: 'video' | 'color';
  bgColor: string;
  lines: number;
  align: 'center' | 'left';
  showTitle: boolean;
}

export interface Song {
  version: 1;
  title: string;
  artist: string;
  lyrics: Lyrics;
  /** vị trí (ms) bài hát bắt đầu trên timeline nguồn ngoài (BandLab) */
  offsetMs: number;
  media: { video?: string; audio?: string; wav?: string };
  display: DisplaySettings;
  createdAt: number;
  updatedAt: number;
}

/** Thời gian theo lời bài hát từ thời gian nguồn phát.
 * - nguồn ngoài (BandLab): trừ vị trí bài bắt đầu trên timeline (offsetMs của bài)
 * - [offset] của LRC: dương = lời hiện sớm hơn (chuẩn LRC) */
export function lyricClock(song: Song, transportSec: number, local: boolean): number {
  return transportSec - (local ? 0 : song.offsetMs / 1000) + (song.lyrics.offsetMs ?? 0) / 1000;
}

export function defaultDisplay(): DisplaySettings {
  return { fontSize: 44, color: '#fff8e4', highlight: '#f3c13a', outline: '#2b1f24', bg: 'video', bgColor: '#1d1418', lines: 2, align: 'center', showTitle: true };
}

export function newSong(title: string): Song {
  const now = Date.now();
  return { version: 1, title, artist: '', lyrics: { lines: [] }, offsetMs: 0, media: {}, display: defaultDisplay(), createdAt: now, updatedAt: now };
}

/** JSON không chứa NaN → ghi dòng chưa canh giờ là null rồi đọc lại thành NaN. */
export function toJson(song: Song): string {
  return JSON.stringify(song, (_k, v) => (typeof v === 'number' && Number.isNaN(v) ? null : v), 2);
}

export function fromJson(text: string): Song | null {
  try {
    const s = JSON.parse(text) as Song;
    if (!s || !s.lyrics || !Array.isArray(s.lyrics.lines)) return null;
    s.lyrics.lines = s.lyrics.lines.map((l) => ({ ...l, t: l.t === null || l.t === undefined ? NaN : l.t }));
    s.display = { ...defaultDisplay(), ...(s.display ?? {}) };
    s.media ??= {};
    s.offsetMs ??= 0;
    s.title ??= '';
    s.artist ??= '';
    return s;
  } catch {
    return null;
  }
}

export async function loadSong(files: FilesApi, folder: string): Promise<Song | null> {
  const txt = await files.readText(`${folder}/song.json`);
  return txt ? fromJson(txt) : null;
}

export async function saveSong(files: FilesApi, folder: string, song: Song): Promise<void> {
  song.updatedAt = Date.now();
  const lyr = { ...song.lyrics, title: song.title || undefined, artist: song.artist || undefined };
  await files.writeText(`${folder}/song.json`, toJson(song));
  if (song.lyrics.lines.some((l) => Number.isFinite(l.t))) {
    await files.writeText(`${folder}/lyrics.lrc`, serializeLrc(lyr));
    await files.writeText(`${folder}/lyrics.srt`, serializeSrt(lyr));
  }
}

/** Giữ mốc thời gian cũ khi người dùng sửa chữ (theo thứ tự dòng). */
export function mergeText(old: Lyrics, text: string): Lyrics {
  const rows = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  return {
    ...old,
    lines: rows.map((r, i) => {
      const prev = old.lines[i];
      if (!prev) return { t: NaN, text: r };
      return prev.text === r ? prev : { t: prev.t, end: prev.end, text: r };
    }),
  };
}

export function lyricsText(l: Lyrics): string {
  return l.lines.map((x) => x.text).join('\n');
}

export function downloadText(name: string, text: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
