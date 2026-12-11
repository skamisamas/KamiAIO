// Màn hiển thị karaoke: lời chạy màu theo chữ + video nền chạy khớp thời gian.
import { autoWords, findLineIndex, lineEnd, type LyricLine } from '../../../src/shared/lyrics/model.ts';
import type { Song } from './song.ts';

export interface DisplayHandle {
  el: HTMLElement;
  setSong(song: Song, videoUrl: string | null): void;
  /** t = giây theo lời bài hát (đã trừ độ lệch) */
  update(t: number, playing: boolean): void;
  destroy(): void;
}

interface LineView {
  idx: number;
  el: HTMLElement;
  words: { el: HTMLElement; t: number; end: number }[];
}

export function createDisplay(doc: Document = document): DisplayHandle {
  const el = doc.createElement('div');
  el.className = 'kd';
  const video = doc.createElement('video');
  video.className = 'kd-video';
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const shade = doc.createElement('div');
  shade.className = 'kd-shade';
  const titleEl = doc.createElement('div');
  titleEl.className = 'kd-title';
  const linesEl = doc.createElement('div');
  linesEl.className = 'kd-lines';
  el.append(video, shade, titleEl, linesEl);

  let song: Song | null = null;
  let lines: LyricLine[] = [];
  let shownKey = '';
  let views: LineView[] = [];
  let hasVideo = false;

  const buildLine = (idx: number, current: boolean): LineView => {
    const line = lines[idx]!;
    const lineEl = doc.createElement('div');
    lineEl.className = `kd-line${current ? ' kd-current' : ''}`;
    const end = lineEnd(lines, idx);
    const words = line.words && line.words.length ? line.words : autoWords(line.text, line.t, end);
    const wv: LineView['words'] = [];
    words.forEach((w, i) => {
      const span = doc.createElement('span');
      span.className = 'kd-word';
      span.textContent = w.text;
      span.dataset.text = w.text;
      lineEl.appendChild(span);
      wv.push({ el: span, t: w.t, end: i + 1 < words.length ? words[i + 1]!.t : end });
    });
    return { idx, el: lineEl, words: wv };
  };

  const applyStyle = () => {
    if (!song) return;
    const d = song.display;
    el.style.setProperty('--kd-size', `${d.fontSize}px`);
    el.style.setProperty('--kd-color', d.color);
    el.style.setProperty('--kd-hl', d.highlight);
    el.style.setProperty('--kd-outline', d.outline);
    el.style.setProperty('--kd-bg', d.bgColor);
    el.classList.toggle('kd-left', d.align === 'left');
    const useVideo = d.bg === 'video' && hasVideo;
    video.style.display = useVideo ? '' : 'none';
    shade.style.display = useVideo ? '' : 'none';
  };

  return {
    el,
    setSong(s, videoUrl) {
      song = s;
      lines = s.lyrics.lines.filter((l) => Number.isFinite(l.t));
      shownKey = '';
      hasVideo = !!videoUrl;
      if (videoUrl && video.dataset.src !== videoUrl) {
        video.dataset.src = videoUrl;
        video.src = videoUrl;
      } else if (!videoUrl) {
        video.removeAttribute('src');
        delete video.dataset.src;
      }
      titleEl.replaceChildren();
      const tt = doc.createElement('div');
      tt.className = 'kd-title-main';
      tt.textContent = s.title;
      const ar = doc.createElement('div');
      ar.className = 'kd-title-sub';
      ar.textContent = s.artist;
      titleEl.append(tt, ar);
      applyStyle();
    },
    update(t, playing) {
      if (!song) return;
      applyStyle();
      // ---- video nền ----
      if (hasVideo && song.display.bg === 'video' && video.readyState >= 1) {
        const target = Math.max(0, t);
        const diff = target - video.currentTime;
        if (playing && t >= 0) {
          if (video.paused) void video.play().catch(() => undefined);
          if (Math.abs(diff) > 0.35) video.currentTime = target;
          else video.playbackRate = 1 + Math.max(-0.05, Math.min(0.05, diff * 0.5));
        } else {
          if (!video.paused) video.pause();
          if (Math.abs(diff) > 0.04) video.currentTime = target;
        }
      }
      // ---- lời ----
      const cur = findLineIndex(lines, t);
      const first = Math.max(0, cur);
      const count = Math.max(1, Math.min(4, song.display.lines));
      // Thẻ tên bài chỉ hiện trước dòng đầu; 2.5 s trước dòng đầu thì nhường chỗ cho lời sắp hát.
      const firstStart = lines.length ? lines[0]!.t : Infinity;
      const showTitle = song.display.showTitle && cur < 0 && !!song.title && (!Number.isFinite(firstStart) || t < firstStart - 2.5);
      titleEl.style.display = showTitle ? '' : 'none';
      linesEl.style.visibility = showTitle ? 'hidden' : '';
      const key = `${cur}|${count}|${lines.length}`;
      if (key !== shownKey) {
        shownKey = key;
        views = [];
        linesEl.replaceChildren();
        for (let i = first; i < Math.min(lines.length, first + count); i++) {
          const v = buildLine(i, i === cur);
          views.push(v);
          linesEl.appendChild(v.el);
        }
      }
      for (const v of views) {
        for (const w of v.words) {
          const f = v.idx < cur ? 1 : v.idx > cur ? 0 : t <= w.t ? 0 : t >= w.end ? 1 : (t - w.t) / Math.max(0.001, w.end - w.t);
          w.el.style.setProperty('--p', `${(f * 100).toFixed(1)}%`);
        }
      }
    },
    destroy() {
      video.pause();
      video.removeAttribute('src');
      el.remove();
    },
  };
}

/** CSS của màn hiển thị (chèn vào trang và vào cửa sổ ghim). */
export const DISPLAY_CSS = `
.kd { position: relative; width: 100%; height: 100%; min-height: 180px; overflow: hidden; background: var(--kd-bg, #1d1418);
  display: flex; flex-direction: column; justify-content: flex-end; font-family: 'BoldPixels', system-ui, sans-serif; border-radius: 10px; }
.kd-video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #000; }
.kd-shade { position: absolute; inset: 0; background: linear-gradient(to top, rgba(0,0,0,.65), rgba(0,0,0,0) 55%); pointer-events: none; }
.kd-title { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; padding: 16px; }
.kd-title-main { font-size: calc(var(--kd-size, 44px) * 1.2); color: var(--kd-hl, #f3c13a); text-shadow: 3px 3px 0 var(--kd-outline, #2b1f24); }
.kd-title-sub { font-size: calc(var(--kd-size, 44px) * .6); color: var(--kd-color, #fff); text-shadow: 2px 2px 0 var(--kd-outline, #2b1f24); }
.kd-lines { position: relative; display: flex; flex-direction: column; gap: calc(var(--kd-size, 44px) * .25); padding: 4% 5% 6%; text-align: center; }
.kd-left .kd-lines { text-align: left; }
.kd-line { font-size: calc(var(--kd-size, 44px) * .78); line-height: 1.2; opacity: .8; word-wrap: break-word; }
.kd-line.kd-current { font-size: var(--kd-size, 44px); opacity: 1; }
.kd-word { white-space: pre-wrap; color: transparent; -webkit-text-stroke: 0; paint-order: stroke fill;
  background: linear-gradient(to right, var(--kd-hl, #f3c13a) var(--p, 0%), var(--kd-color, #fff) var(--p, 0%));
  -webkit-background-clip: text; background-clip: text;
  filter: drop-shadow(2px 0 0 var(--kd-outline)) drop-shadow(-2px 0 0 var(--kd-outline)) drop-shadow(0 2px 0 var(--kd-outline)) drop-shadow(0 -2px 0 var(--kd-outline)); }
`;
