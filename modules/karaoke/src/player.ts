// Thanh phát: chọn nguồn thời gian (phát trong app / plugin như BandLab), nút phát, tua, thời gian.
// Nguồn "local" phát file nhạc của bài trong app và báo thời gian vào hub.
import type { KamiSDK } from '../../../src/shared/sdk-types.ts';
import type { TransportState } from '../../../src/shared/contracts.ts';
import { estimateTime } from '../../../src/shared/clock.ts';
import { formatTime } from '../../../src/shared/lyrics/model.ts';

export interface PlayerHandle {
  el: HTMLElement;
  setMedia(url: string | null): void;
  /** thời gian theo nguồn đang chọn (giây, chưa trừ độ lệch) */
  time(): number;
  playing(): boolean;
  isLocal(): boolean;
  seek(t: number): void;
  toggle(): void;
  destroy(): void;
}

export function createPlayer(sdk: KamiSDK): PlayerHandle {
  const { h, button, icon } = sdk.ui;
  const audio = new Audio();
  audio.preload = 'auto';
  let state: TransportState | null = sdk.transport.current();
  let hasMedia = false;

  const timeEl = h('span', { class: 'time' }, '00:00.00');
  const seekEl = h('input', { attrs: { type: 'range', min: 0, max: 1000, step: 1, value: 0, 'aria-label': sdk.t('karaoke.player.seek') } }) as HTMLInputElement;
  const playBtn = button({ icon: 'play', variant: 'wood', title: 'karaoke.player.play', onClick: () => toggle() });
  const srcSel = h('select', { class: 'input select', style: 'max-width:200px;min-height:40px' }) as HTMLSelectElement;
  const srcNote = h('span', { class: 'small muted' });
  const vol = h('input', { attrs: { type: 'range', min: 0, max: 100, value: Math.round(sdk.storage.get('volume', 0.9) * 100), 'aria-label': sdk.t('karaoke.player.volume') }, style: 'max-width:90px' }) as HTMLInputElement;
  audio.volume = Number(vol.value) / 100;
  vol.addEventListener('input', () => {
    audio.volume = Number(vol.value) / 100;
    sdk.storage.set('volume', audio.volume);
  });

  const isLocal = () => sdk.transport.selected() === 'local';

  const drawSources = () => {
    const list = sdk.transport.sources();
    srcSel.replaceChildren(
      ...list.map((s) => h('option', { attrs: { value: s } }, s === 'local' ? sdk.t('karaoke.player.local') : s === 'bandlab' ? 'BandLab' : s)),
    );
    if (!list.includes(sdk.transport.selected())) sdk.transport.select('local');
    srcSel.value = sdk.transport.selected();
    srcNote.textContent = list.length > 1 ? '' : sdk.t('karaoke.player.noPlugin');
    updateControls();
  };
  srcSel.addEventListener('change', () => {
    if (!isLocal()) audio.pause();
    sdk.transport.select(srcSel.value);
    updateControls();
  });

  const updateControls = () => {
    const local = isLocal();
    playBtn.disabled = local && !hasMedia;
    playBtn.title = sdk.t(local ? 'karaoke.player.play' : 'karaoke.player.playRemote');
    seekEl.disabled = !local || !hasMedia;
    vol.style.display = local ? '' : 'none';
  };

  const publish = () => {
    if (!isLocal()) return;
    sdk.transport.publishLocal({ playing: !audio.paused, timeSec: audio.currentTime });
  };
  audio.addEventListener('play', publish);
  audio.addEventListener('pause', publish);
  audio.addEventListener('seeked', publish);
  audio.addEventListener('loadedmetadata', () => {
    publish();
    updateControls();
  });
  const pubTimer = setInterval(() => !audio.paused && publish(), 500);

  const offT = sdk.transport.subscribe((s) => (state = s));
  const offS = sdk.transport.onSources(drawSources);

  let raf = 0;
  const tick = () => {
    const t = time();
    timeEl.textContent = formatTime(t);
    const dur = isLocal() && Number.isFinite(audio.duration) ? audio.duration : 0;
    if (dur && document.activeElement !== seekEl) seekEl.value = String(Math.round((t / dur) * 1000));
    const p = playing();
    const want = p ? 'pause' : 'play';
    const img = playBtn.querySelector('img');
    if (img && !img.src.endsWith(`/${want}.png`)) img.src = `/assets/ui/icons/${want}.png`;
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  seekEl.addEventListener('input', () => {
    if (isLocal() && Number.isFinite(audio.duration)) audio.currentTime = (Number(seekEl.value) / 1000) * audio.duration;
  });

  function time(): number {
    if (isLocal()) return audio.currentTime;
    return estimateTime(state, performance.now());
  }
  function playing(): boolean {
    return isLocal() ? !audio.paused : !!state?.playing;
  }
  function toggle() {
    if (!isLocal()) {
      // nguồn là plugin (BandLab): bấm phát / dừng ở đây cũng điều khiển BandLab
      const src = sdk.transport.selected();
      void sdk.connectors.send(src, playing() ? 'pause' : 'play').then((r) => !r.ok && sdk.ui.toast('karaoke.player.controlInSource', 'info'));
      return;
    }
    if (!hasMedia) return;
    if (audio.paused) void audio.play().catch(() => sdk.ui.toast('karaoke.err.play', 'error'));
    else audio.pause();
  }

  const el = h('div', { class: 'hotbar kp' }, playBtn, timeEl, seekEl, icon('volume', 2), vol, h('div', { class: 'col', style: 'gap:2px' }, srcSel, srcNote));
  drawSources();

  return {
    el,
    setMedia(url) {
      hasMedia = !!url;
      if (url) {
        if (audio.dataset.src !== url) {
          audio.dataset.src = url;
          audio.src = url;
        }
      } else {
        audio.pause();
        audio.removeAttribute('src');
        delete audio.dataset.src;
      }
      updateControls();
    },
    time,
    playing,
    isLocal,
    seek(t) {
      if (isLocal() && hasMedia) audio.currentTime = Math.max(0, t);
    },
    toggle,
    destroy() {
      cancelAnimationFrame(raf);
      clearInterval(pubTimer);
      offT();
      offS();
      audio.pause();
      audio.removeAttribute('src');
      if (isLocal()) sdk.transport.publishLocal({ playing: false, timeSec: 0 });
    },
  };
}
