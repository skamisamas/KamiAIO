// Trang một bài hát: Lời | Canh giờ | Nhạc & BandLab | Hiển thị. Thanh phát ở dưới, xem trước ở trên.
import type { KamiSDK } from '../../../src/shared/sdk-types.ts';
import { formatTime, parseTime, shiftLyrics } from '../../../src/shared/lyrics/model.ts';
import { estimateTime } from '../../../src/shared/clock.ts';
import { serializeLrc } from '../../../src/shared/lyrics/lrc.ts';
import { serializeSrt } from '../../../src/shared/lyrics/srt.ts';
import { finishTap, startTap, tap, tapDone, tapEnd, undo, type TapMode, type TapState } from '../../../src/shared/lyrics/tap.ts';
import { createDisplay } from './display.ts';
import { createPlayer } from './player.ts';
import { closePinned, openPinned, openWindow, pinnedDisplay, pipSupported } from './popout.ts';
import { downloadText, loadSong, lyricClock, lyricsText, mergeText, saveSong, type Song } from './song.ts';
import { importVideoInto, readLyricsFile } from './library.ts';

type Tab = 'lyrics' | 'sync' | 'media' | 'display';

export function renderEditor(sdk: KamiSDK, el: HTMLElement, params: Record<string, string>): () => void {
  const { h, button, icon } = sdk.ui;
  const folder = params.song ?? '';
  let song: Song | null = null;
  let tab: Tab = (['lyrics', 'sync', 'media', 'display'] as Tab[]).includes(params.tab as Tab) ? (params.tab as Tab) : 'lyrics';
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;
  const cleanups: (() => void)[] = [];

  const player = createPlayer(sdk);
  cleanups.push(() => player.destroy());
  const preview = createDisplay();
  cleanups.push(() => preview.destroy());

  const saveState = h('span', { class: 'small muted' });
  const titleIn = sdk.ui.field({ label: 'karaoke.song.title' });
  const artistIn = sdk.ui.field({ label: 'karaoke.song.artist' });
  const tabsEl = h('div', { class: 'row kt-tabs' });
  const body = h('div', { class: 'kt-body' });

  const save = (now = false) => {
    if (!song) return;
    saveState.textContent = sdk.t('karaoke.song.unsaved');
    if (saveTimer) clearTimeout(saveTimer);
    const run = async () => {
      if (!song) return;
      try {
        await saveSong(sdk.files, folder, song);
        saveState.textContent = sdk.t('karaoke.song.saved');
      } catch {
        saveState.textContent = sdk.t('karaoke.err.save');
      }
    };
    if (now) void run();
    else saveTimer = setTimeout(run, 700);
  };
  cleanups.push(() => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      if (song) void saveSong(sdk.files, folder, song);
    }
  });

  titleIn.input.addEventListener('input', () => song && ((song.title = titleIn.input.value), save(), refreshPreview()));
  artistIn.input.addEventListener('input', () => song && ((song.artist = artistIn.input.value), save(), refreshPreview()));

  const videoUrl = () => (song?.media.video ? sdk.files.url(`${folder}/${song.media.video}`) : null);
  const audioUrl = () => {
    const m = song?.media;
    const f = m?.audio ?? m?.wav ?? m?.video;
    return f ? sdk.files.url(`${folder}/${f}`) : null;
  };
  const refreshPreview = () => {
    if (!song) return;
    preview.setSong(song, videoUrl());
    pinnedDisplay()?.setSong(song, videoUrl());
  };

  /** giây theo lời (trừ độ lệch khi dùng nguồn ngoài) */
  const lyricTime = () => (song ? lyricClock(song, player.time(), player.isLocal()) : 0);

  // ---- vòng cập nhật khung hình ----
  let raf = 0;
  const onFrame: ((t: number) => void)[] = [];
  const frame = () => {
    if (destroyed) return;
    const t = lyricTime();
    const p = player.playing();
    preview.update(t, p);
    pinnedDisplay()?.update(t, p);
    for (const f of onFrame) f(t);
    raf = requestAnimationFrame(frame);
  };
  cleanups.push(() => cancelAnimationFrame(raf));

  // phím tắt chung: Space = tap (tab canh giờ) hoặc phát/dừng
  let tapKey: ((e: KeyboardEvent) => boolean) | null = null;
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (tapKey && tapKey(e)) {
      e.preventDefault();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      player.toggle();
    }
  };
  document.addEventListener('keydown', onKey);
  cleanups.push(() => document.removeEventListener('keydown', onKey));

  const drawTabs = () => {
    const tabs: [Tab, string, string][] = [
      ['lyrics', 'karaoke.tab.lyrics', 'lyrics'],
      ['sync', 'karaoke.tab.sync', 'keyboard'],
      ['media', 'karaoke.tab.media', 'note'],
      ['display', 'karaoke.tab.display', 'video'],
    ];
    tabsEl.replaceChildren(
      ...tabs.map(([id, label, ic]) =>
        button({ label, icon: ic, variant: id === tab ? 'wood' : 'white', size: 'sm', onClick: () => ((tab = id), drawTabs(), drawBody()) }),
      ),
    );
  };

  const drawBody = () => {
    tapKey = null;
    onFrame.length = 0;
    body.replaceChildren();
    if (!song) return;
    if (tab === 'lyrics') drawLyrics();
    else if (tab === 'sync') drawSync();
    else if (tab === 'media') drawMedia();
    else drawDisplay();
  };

  // ================= Lời =================
  function drawLyrics() {
    const s = song!;
    const ta = sdk.ui.textarea({ label: 'karaoke.lyrics.text', value: lyricsText(s.lyrics), rows: 10, placeholder: 'karaoke.lyrics.textPh' });
    const table = h('div', { class: 'kt-lines' });
    const drawTable = () => {
      table.replaceChildren(
        ...s.lyrics.lines.map((line, i) => {
          const tIn = h('input', { class: 'input kt-time', attrs: { value: Number.isFinite(line.t) ? formatTime(line.t) : '', placeholder: '--:--.--', 'aria-label': sdk.t('karaoke.lyrics.time') } }) as HTMLInputElement;
          tIn.addEventListener('change', () => {
            const v = tIn.value.trim() ? parseTime(tIn.value) : NaN;
            line.t = v;
            line.words = undefined;
            tIn.value = Number.isFinite(v) ? formatTime(v) : '';
            save();
            refreshPreview();
          });
          const nudge = (d: number) => {
            if (!Number.isFinite(line.t)) return;
            line.t = Math.max(0, Math.round((line.t + d) * 1000) / 1000);
            line.words = line.words?.map((w) => ({ ...w, t: Math.max(0, w.t + d) }));
            tIn.value = formatTime(line.t);
            save();
            refreshPreview();
          };
          return h('div', { class: 'kt-line' },
            h('span', { class: 'kt-num small muted' }, String(i + 1)),
            tIn,
            button({ label: '', variant: 'white', size: 'sm', title: 'karaoke.lyrics.earlier', onClick: () => nudge(-0.1) }),
            button({ label: '', variant: 'white', size: 'sm', title: 'karaoke.lyrics.later', onClick: () => nudge(0.1) }),
            button({ icon: 'play', variant: 'white', size: 'sm', title: 'karaoke.lyrics.playFrom', onClick: () => Number.isFinite(line.t) && player.seek(line.t - 1) }),
            h('span', { class: 'kt-text' }, line.text),
          );
        }),
      );
      // ký hiệu − / + cho hai nút chỉnh
      table.querySelectorAll('.kt-line').forEach((row) => {
        const btns = row.querySelectorAll('button');
        btns[0]?.append('-0.1');
        btns[1]?.append('+0.1');
      });
    };
    drawTable();
    const shiftIn = h('input', { class: 'input', attrs: { type: 'number', step: 0.1, value: 0 }, style: 'max-width:110px' }) as HTMLInputElement;
    body.append(
      h('div', { class: 'kt-cols' },
        h('div', { class: 'col' },
          ta.el,
          h('div', { class: 'row' },
            button({
              label: 'karaoke.lyrics.apply', icon: 'tick',
              onClick: () => {
                s.lyrics = mergeText(s.lyrics, ta.input.value);
                drawTable();
                save();
                refreshPreview();
                sdk.ui.toast('karaoke.lyrics.applied', 'ok');
              },
            }),
            button({
              label: 'karaoke.lyrics.import', icon: 'upload', variant: 'white',
              onClick: async () => {
                const f = await sdk.ui.pickFile('.lrc,.srt,.txt');
                if (!f) return;
                const l = await readLyricsFile(f);
                if (!l.lines.length) return sdk.ui.toast('karaoke.err.noLyrics', 'error');
                s.lyrics = { lines: l.lines, offsetMs: l.offsetMs };
                if (!s.title && l.title) s.title = l.title;
                if (!s.artist && l.artist) s.artist = l.artist;
                ta.input.value = lyricsText(s.lyrics);
                drawTable();
                save();
                refreshPreview();
              },
            }),
          ),
          h('div', { class: 'row' },
            button({ label: 'karaoke.lyrics.exportLrc', icon: 'download', variant: 'white', size: 'sm', onClick: () => downloadText(`${s.title || 'lyrics'}.lrc`, serializeLrc({ ...s.lyrics, title: s.title, artist: s.artist })) }),
            button({ label: 'karaoke.lyrics.exportSrt', icon: 'download', variant: 'white', size: 'sm', onClick: () => downloadText(`${s.title || 'lyrics'}.srt`, serializeSrt(s.lyrics)) }),
          ),
          h('div', { class: 'row' },
            h('span', { class: 'small', i18n: 'karaoke.lyrics.shiftAll' }), shiftIn,
            button({
              label: 'karaoke.lyrics.shiftApply', variant: 'white', size: 'sm',
              onClick: () => {
                const d = Number(shiftIn.value);
                if (!d) return;
                s.lyrics = shiftLyrics(s.lyrics, d);
                drawTable();
                save();
                refreshPreview();
              },
            }),
          ),
        ),
        h('div', { class: 'col' }, h('h3', { i18n: 'karaoke.lyrics.lines' }), table),
      ),
    );
  }

  // ================= Canh giờ (tap) =================
  function drawSync() {
    const s = song!;
    let mode: TapMode = sdk.storage.get('tapMode', 'line');
    let st: TapState | null = null;
    const firstUntimed = Math.max(0, s.lyrics.lines.findIndex((l) => !Number.isFinite(l.t)));
    const fromIn = h('input', { class: 'input', attrs: { type: 'number', min: 1, max: Math.max(1, s.lyrics.lines.length), value: firstUntimed + 1 }, style: 'max-width:90px' }) as HTMLInputElement;
    const view = h('div', { class: 'kt-tapview' });
    const info = h('p', { class: 'small' });
    const startBtn = button({ label: 'karaoke.sync.start', icon: 'play', onClick: () => begin() });
    const tapBtn = button({ label: 'karaoke.sync.tap', size: 'lg', variant: 'red', onClick: () => doTap() });
    const undoBtn = button({ label: 'karaoke.sync.undo', icon: 'restart', variant: 'white', onClick: () => st && ((st = undo(st)), drawView()) });
    const endBtn = button({ label: 'karaoke.sync.lineEnd', variant: 'white', onClick: () => st && ((st = tapEnd(st, lyricTime())), drawView()) });
    const stopBtn = button({ label: 'karaoke.sync.finish', icon: 'tick', variant: 'white', onClick: () => finish() });

    const begin = () => {
      if (!s.lyrics.lines.length) return sdk.ui.toast('karaoke.err.noLyrics', 'error');
      const from = Math.max(0, Math.min(s.lyrics.lines.length - 1, Number(fromIn.value) - 1));
      st = startTap(s.lyrics, mode, from);
      if (player.isLocal()) {
        const prev = s.lyrics.lines[from - 1];
        if (prev && Number.isFinite(prev.t)) player.seek(prev.t);
        if (!player.playing()) player.toggle();
      }
      drawView();
    };
    const doTap = () => {
      if (!st) return begin();
      st = tap(st, lyricTime());
      sdk.ui.sfx('clicked-in');
      if (tapDone(st)) finish();
      else drawView();
    };
    const finish = () => {
      if (!st) return;
      s.lyrics = finishTap(st, s.lyrics);
      st = null;
      save(true);
      refreshPreview();
      sdk.ui.toast('karaoke.sync.saved', 'ok');
      drawView();
    };
    tapKey = (e) => {
      if (!st) return false;
      if (e.code === 'Space') return doTap(), true;
      if (e.code === 'Backspace') return (st = undo(st)), drawView(), true;
      if (e.code === 'Enter') return (st = tapEnd(st, lyricTime())), drawView(), true;
      if (e.code === 'Escape') return finish(), true;
      return false;
    };

    const drawView = () => {
      const running = !!st;
      startBtn.style.display = running ? 'none' : '';
      tapBtn.disabled = !running;
      undoBtn.disabled = !running;
      endBtn.disabled = !running;
      stopBtn.disabled = !running;
      view.replaceChildren();
      const lines = st ? st.lines : s.lyrics.lines;
      const cur = st ? st.line : -1;
      const start = Math.max(0, (cur < 0 ? 0 : cur) - 2);
      for (let i = start; i < Math.min(lines.length, start + 7); i++) {
        const l = lines[i]!;
        const row = h('div', { class: `kt-tapline ${i === cur ? 'now' : i < cur ? 'done' : ''}` },
          h('span', { class: 'kt-time small' }, Number.isFinite(l.t) ? formatTime(l.t) : '--:--.--'),
        );
        if (st && i === cur && mode === 'word' && l.words) {
          const words = h('span', { class: 'kt-text' });
          l.words.forEach((w, wi) => words.appendChild(h('span', { class: wi < st!.word ? 'w-done' : wi === st!.word ? 'w-now' : '' }, w.text)));
          row.appendChild(words);
        } else row.appendChild(h('span', { class: 'kt-text' }, l.text));
        view.appendChild(row);
      }
      info.textContent = st ? sdk.t('karaoke.sync.progress', { n: Math.min(st.line + 1, st.lines.length), total: st.lines.length }) : sdk.t('karaoke.sync.ready');
    };
    drawView();

    body.append(
      h('div', { class: 'kt-cols' },
        h('div', { class: 'col' },
          sdk.ui.guide('karaoke.sync.help'),
          sdk.ui.select({
            label: 'karaoke.sync.mode', value: mode,
            options: [{ value: 'line', label: 'karaoke.sync.modeLine' }, { value: 'word', label: 'karaoke.sync.modeWord' }],
            onChange: (v) => {
              mode = v as TapMode;
              sdk.storage.set('tapMode', mode);
            },
          }),
          h('label', { class: 'field' }, h('span', { class: 'field-label', i18n: 'karaoke.sync.fromLine' }), fromIn),
          h('div', { class: 'row' }, startBtn, stopBtn),
        ),
        h('div', { class: 'col' },
          info,
          view,
          h('div', { class: 'row' }, tapBtn, undoBtn, endBtn),
          h('p', { class: 'small muted', i18n: 'karaoke.sync.keys' }),
        ),
      ),
    );
  }

  // ================= Nhạc & BandLab =================
  function drawMedia() {
    const s = song!;
    const list = h('div', { class: 'col' });
    const fileRow = (labelKey: string, name: string | undefined, ic: string) =>
      h('div', { class: 'row' }, icon(ic, 2), h('span', { i18n: labelKey }), h('b', { style: 'user-select:text' }, name ?? '—'));
    const drawList = () =>
      list.replaceChildren(
        fileRow('karaoke.media.video', s.media.video, 'video'),
        fileRow('karaoke.media.wavFile', s.media.wav, 'note'),
        fileRow('karaoke.media.mp3File', s.media.audio, 'note'),
      );
    drawList();
    const prog = sdk.ui.progress(0);
    const progLabel = h('p', { class: 'small' });
    const progBox = h('div', { class: 'col', style: 'display:none' }, progLabel, prog.el);
    const bandlab = () => sdk.connectors.list().find((c) => c.toLowerCase().includes('bandlab'));
    const sendBtn = button({
      label: 'karaoke.media.sendBandlab', icon: 'plug', variant: 'white',
      onClick: async () => {
        const target = bandlab();
        if (!target || !s.media.wav) return;
        sendBtn.disabled = true;
        sdk.ui.toast('karaoke.media.sending', 'info');
        // tên file = tên bài → thành tên track trong BandLab
        const name = `${s.title || folder}.wav`.replace(/[\\/:*?"<>|]+/g, ' ');
        const r = await sdk.connectors.send(target, 'importFile', { url: sdk.files.url(`${folder}/${s.media.wav}`), name, time: Math.max(0, s.offsetMs / 1000) });
        sendBtn.disabled = false;
        if (r.ok) sdk.ui.toast('karaoke.media.sent', 'ok');
        else if (r.error && /^err\.[a-zA-Z]+$/.test(r.error)) sdk.ui.toast(r.error, 'error');
        else sdk.ui.toast('karaoke.media.sendFailed', 'error', { reason: r.error ?? '' });
      },
    });
    const noPlugin = h('p', { class: 'small muted', i18n: 'karaoke.media.noPlugin' });
    const syncPlugin = () => {
      sendBtn.disabled = !bandlab() || !s.media.wav;
      noPlugin.style.display = bandlab() ? 'none' : '';
    };
    syncPlugin();
    const offSrc = sdk.transport.onSources(() => (sendBtn.isConnected ? syncPlugin() : offSrc()));
    const offset = sdk.ui.slider({
      label: 'karaoke.media.offset', min: -30000, max: 30000, step: 10, value: s.offsetMs, format: (v) => `${(v / 1000).toFixed(2)} s`,
      onInput: (v) => {
        s.offsetMs = v;
        save();
      },
    });
    body.append(
      h('div', { class: 'kt-cols' },
        h('div', { class: 'col' },
          h('h3', { i18n: 'karaoke.media.files' }),
          list,
          h('div', { class: 'row' },
            button({
              label: 'karaoke.media.importVideo', icon: 'video',
              onClick: async () => {
                const f = await sdk.ui.pickFile('video/*,.mp4,.mkv,.webm,.mov');
                if (!f) return;
                progBox.style.display = '';
                try {
                  await importVideoInto(sdk, folder, s, f, (key, v) => {
                    progLabel.textContent = sdk.t(key);
                    prog.set(v);
                  });
                  sdk.ui.toast('karaoke.import.done', 'ok');
                } catch {
                  sdk.ui.toast('karaoke.err.extract', 'error');
                }
                drawList();
                player.setMedia(audioUrl());
                refreshPreview();
              },
            }),
            button({
              label: 'karaoke.media.importAudio', icon: 'upload', variant: 'white',
              onClick: async () => {
                const f = await sdk.ui.pickFile('audio/*,.mp3,.wav,.ogg,.m4a,.flac');
                if (!f) return;
                const name = `audio.${(f.name.split('.').pop() ?? 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
                progBox.style.display = '';
                progLabel.textContent = sdk.t('karaoke.import.uploading');
                await sdk.files.writeBlob(`${folder}/${name}`, f, (v) => prog.set(v));
                s.media.audio = name;
                save(true);
                drawList();
                player.setMedia(audioUrl());
              },
            }),
          ),
          progBox,
        ),
        h('div', { class: 'col' },
          h('h3', { i18n: 'karaoke.media.toBandlab' }),
          sdk.ui.guide('karaoke.media.bandlabHelp'),
          h('div', { class: 'row' },
            button({ label: 'karaoke.media.openFolder', icon: 'folder', onClick: () => void sdk.files.openFolder(folder) }),
            sendBtn,
          ),
          noPlugin,
          offset,
          h('p', { class: 'small muted', i18n: 'karaoke.media.offsetHelp' }),
        ),
      ),
    );
  }

  // ================= Hiển thị =================
  function drawDisplay() {
    const s = song!;
    const d = s.display;
    const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => {
      d[k] = v;
      save();
      refreshPreview();
    };
    const color = (labelKey: string, k: 'color' | 'highlight' | 'outline' | 'bgColor') => {
      const inp = h('input', { attrs: { type: 'color', value: d[k] }, style: 'width:52px;height:36px;border:0;background:none' }) as HTMLInputElement;
      inp.addEventListener('input', () => set(k, inp.value));
      return h('label', { class: 'row' }, inp, h('span', { i18n: labelKey }));
    };
    const size = () => sdk.storage.get('popSize', { w: 960, h: 300 });
    body.append(
      h('div', { class: 'kt-cols' },
        h('div', { class: 'col' },
          h('h3', { i18n: 'karaoke.display.open' }),
          h('div', { class: 'row' },
            button({
              label: 'karaoke.display.pinned', icon: 'pin', disabled: !pipSupported(),
              onClick: async () => {
                try {
                  await openPinned(s, videoUrl(), size());
                } catch {
                  sdk.ui.toast('karaoke.err.pip', 'error');
                }
              },
            }),
            button({ label: 'karaoke.display.window', icon: 'video', variant: 'white', onClick: () => openWindow(sdk, folder, size()) }),
            button({ icon: 'cross', variant: 'white', size: 'sm', title: 'karaoke.display.closePinned', onClick: () => closePinned() }),
          ),
          !pipSupported() ? h('p', { class: 'small muted', i18n: 'karaoke.display.noPip' }) : null,
          sdk.ui.guide('karaoke.display.help'),
        ),
        h('div', { class: 'col' },
          h('h3', { i18n: 'karaoke.display.look' }),
          sdk.ui.slider({ label: 'karaoke.display.fontSize', min: 18, max: 120, value: d.fontSize, format: (v) => `${v}px`, onInput: (v) => set('fontSize', v) }),
          sdk.ui.slider({ label: 'karaoke.display.lines', min: 1, max: 4, value: d.lines, onInput: (v) => set('lines', v) }),
          sdk.ui.select({
            label: 'karaoke.display.bg', value: d.bg,
            options: [{ value: 'video', label: 'karaoke.display.bgVideo' }, { value: 'color', label: 'karaoke.display.bgColor' }],
            onChange: (v) => set('bg', v as 'video' | 'color'),
          }),
          sdk.ui.select({
            label: 'karaoke.display.align', value: d.align,
            options: [{ value: 'center', label: 'karaoke.display.center' }, { value: 'left', label: 'karaoke.display.left' }],
            onChange: (v) => set('align', v as 'center' | 'left'),
          }),
          h('div', { class: 'row' }, color('karaoke.display.color', 'color'), color('karaoke.display.highlight', 'highlight')),
          h('div', { class: 'row' }, color('karaoke.display.outline', 'outline'), color('karaoke.display.background', 'bgColor')),
          sdk.ui.checkbox({ label: 'karaoke.display.showTitle', checked: d.showTitle, onChange: (v) => set('showTitle', v) }),
        ),
      ),
    );
  }

  // ---- dựng trang ----
  el.append(
    h('div', { class: 'page-head' },
      button({ icon: 'arrow', variant: 'white', size: 'sm', title: 'common.back', onClick: () => sdk.nav.go('home') }),
      h('h1', { i18n: 'karaoke.song.heading' }),
      saveState,
      button({ label: 'common.save', icon: 'tick', size: 'sm', onClick: () => save(true) }),
    ),
    h('div', { class: 'row kt-meta' }, titleIn.el, artistIn.el),
    h('div', { class: 'kt-preview' }, preview.el),
    player.el,
    tabsEl,
    body,
  );
  (el.querySelector('.page-head .btn img') as HTMLImageElement | null)?.style.setProperty('transform', 'scaleX(-1)');

  void (async () => {
    const s = await loadSong(sdk.files, folder);
    if (destroyed) return;
    if (!s) {
      el.replaceChildren(sdk.ui.empty('karaoke.err.notFound', 'cross'));
      return;
    }
    song = s;
    titleIn.input.value = s.title;
    artistIn.input.value = s.artist;
    player.setMedia(audioUrl());
    refreshPreview();
    drawTabs();
    drawBody();
    saveState.textContent = sdk.t('karaoke.song.saved');
    raf = requestAnimationFrame(frame);
  })();

  return () => {
    destroyed = true;
    for (const c of cleanups) c();
  };
}

/** Route "display": cửa sổ thường chỉ có màn karaoke, nhận thời gian từ cửa sổ chính. */
export function renderDisplayWindow(sdk: KamiSDK, el: HTMLElement, params: Record<string, string>): () => void {
  const folder = params.song ?? '';
  const d = createDisplay();
  el.classList.add('kt-bare');
  el.appendChild(d.el);
  let raf = 0;
  let song: Song | null = null;
  let state = sdk.transport.current();
  const off = sdk.transport.subscribe((s) => (state = s));
  const frame = () => {
    if (song) {
      const local = sdk.transport.selected() === 'local';
      d.update(lyricClock(song, estimateTime(state, performance.now()), local), !!state?.playing);
    }
    raf = requestAnimationFrame(frame);
  };
  void loadSong(sdk.files, folder).then((s) => {
    if (!s) return;
    song = s;
    document.title = s.title || 'Karaoke';
    d.setSong(s, s.media.video ? sdk.files.url(`${folder}/${s.media.video}`) : null);
    raf = requestAnimationFrame(frame);
  });
  const onResize = () => sdk.storage.set('popSize', { w: window.outerWidth, h: window.outerHeight });
  window.addEventListener('resize', onResize);
  return () => {
    cancelAnimationFrame(raf);
    off();
    d.destroy();
    window.removeEventListener('resize', onResize);
  };
}
