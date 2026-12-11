// Thư viện bài karaoke + nhập bài mới (tạo trống, từ LRC/SRT, từ video MP4).
import type { KamiSDK } from '../../../src/shared/sdk-types.ts';
import { parseLrc } from '../../../src/shared/lyrics/lrc.ts';
import { parseSrt } from '../../../src/shared/lyrics/srt.ts';
import { fromPlainText } from '../../../src/shared/lyrics/model.ts';
import { loadSong, newSong, saveSong, type Song } from './song.ts';

export function renderLibrary(sdk: KamiSDK, el: HTMLElement): void {
  const { h, button, card, icon, empty } = sdk.ui;
  const grid = h('div', { class: 'grid' });
  el.append(
    h('div', { class: 'page-head' },
      icon('mic', 3),
      h('h1', { i18n: 'karaoke.library.title' }),
      button({ label: 'karaoke.library.guide', icon: 'book', variant: 'white', size: 'sm', onClick: () => sdk.nav.go('guide') }),
      button({ label: 'karaoke.library.openFolder', icon: 'folder', variant: 'white', size: 'sm', onClick: () => void sdk.files.openFolder('') }),
    ),
    h('div', { class: 'row', style: 'margin-bottom:18px' },
      button({ label: 'karaoke.library.new', icon: 'edit', onClick: () => void createEmpty(sdk) }),
      button({ label: 'karaoke.library.importLyrics', icon: 'lyrics', variant: 'white', onClick: () => void importLyrics(sdk) }),
      button({ label: 'karaoke.library.importVideo', icon: 'video', variant: 'white', onClick: () => void importVideo(sdk) }),
    ),
    grid,
  );

  const load = async () => {
    grid.replaceChildren(h('p', { i18n: 'common.loading' }));
    const entries = (await sdk.files.list('')).filter((e) => e.dir);
    const songs: { folder: string; song: Song }[] = [];
    for (const e of entries) {
      const s = await loadSong(sdk.files, e.path);
      if (s) songs.push({ folder: e.path, song: s });
    }
    songs.sort((a, b) => b.song.updatedAt - a.song.updatedAt);
    grid.replaceChildren();
    if (!songs.length) {
      grid.appendChild(empty('karaoke.library.empty', 'mic'));
      return;
    }
    for (const { folder, song } of songs) {
      const timed = song.lyrics.lines.filter((l) => Number.isFinite(l.t)).length;
      grid.appendChild(
        card(
          [icon('note', 2), h('span', null, song.title || folder)],
          [
            h('div', { class: 'small muted' }, song.artist || ' '),
            h('div', { class: 'row small' },
              h('span', { class: 'badge', i18n: 'karaoke.library.lines', i18nParams: { n: song.lyrics.lines.length, t: timed } }),
              song.media.video ? h('span', { class: 'badge badge-gold', i18n: 'karaoke.library.hasVideo' }) : null,
              song.media.audio ? h('span', { class: 'badge badge-ok', i18n: 'karaoke.library.hasAudio' }) : null,
            ),
            h('div', { class: 'row' },
              button({ label: 'karaoke.library.open', icon: 'play', onClick: () => sdk.nav.go('song', { song: folder }) }),
              button({
                icon: 'trash', variant: 'white', size: 'sm', title: 'karaoke.library.delete',
                onClick: async () => {
                  if (!(await sdk.ui.confirm('karaoke.library.deleteTitle', 'karaoke.library.deleteBody', { name: song.title || folder }))) return;
                  await sdk.files.remove(folder);
                  void load();
                },
              }),
            ),
          ],
        ),
      );
    }
  };
  load().catch(() => grid.replaceChildren(empty('err.server', 'cross')));
}

async function makeFolder(sdk: KamiSDK, title: string): Promise<string> {
  const name = await sdk.files.unique('', title || sdk.t('karaoke.library.untitled'));
  await sdk.files.mkdir(name);
  return name;
}

async function createEmpty(sdk: KamiSDK) {
  const f = sdk.ui.field({ label: 'karaoke.song.title', placeholder: 'karaoke.library.untitled' });
  const m = sdk.ui.modal({
    title: 'karaoke.library.new',
    body: [f.el],
    actions: [
      { label: 'common.cancel', variant: 'white', onClick: () => m.close() },
      {
        label: 'common.create',
        onClick: async () => {
          const title = f.input.value.trim() || sdk.t('karaoke.library.untitled');
          const folder = await makeFolder(sdk, title);
          await saveSong(sdk.files, folder, newSong(title));
          m.close();
          sdk.nav.go('song', { song: folder, tab: 'lyrics' });
        },
      },
    ],
  });
}

export async function readLyricsFile(file: File) {
  const text = await file.text();
  const ext = file.name.toLowerCase().split('.').pop();
  if (ext === 'srt') return parseSrt(text);
  if (ext === 'lrc') return parseLrc(text);
  // .txt: lời thô chưa canh giờ
  return fromPlainText(text);
}

async function importLyrics(sdk: KamiSDK) {
  const file = await sdk.ui.pickFile('.lrc,.srt,.txt');
  if (!file) return;
  const lyrics = await readLyricsFile(file);
  if (!lyrics.lines.length) {
    sdk.ui.toast('karaoke.err.noLyrics', 'error');
    return;
  }
  const title = lyrics.title || file.name.replace(/\.[^.]+$/, '');
  const folder = await makeFolder(sdk, title);
  const song = newSong(title);
  song.artist = lyrics.artist ?? '';
  song.lyrics = { lines: lyrics.lines, offsetMs: lyrics.offsetMs };
  await sdk.files.writeText(`${folder}/${file.name.replace(/[^\w.\- ]/g, '_')}`, await file.text());
  await saveSong(sdk.files, folder, song);
  sdk.ui.toast('karaoke.library.imported', 'ok');
  sdk.nav.go('song', { song: folder, tab: 'lyrics' });
}

/** Nhập video karaoke: tải lên → tách WAV + MP3 → mở bài. Dùng chung cho trang bài hát. */
export async function importVideoInto(sdk: KamiSDK, folder: string, song: Song, file: File, report: (key: string, f: number) => void): Promise<void> {
  const ext = (file.name.split('.').pop() ?? 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
  const videoName = `video.${ext}`;
  report('karaoke.import.uploading', 0);
  await sdk.files.writeBlob(`${folder}/${videoName}`, file, (f) => report('karaoke.import.uploading', f));
  song.media.video = videoName;
  await saveSong(sdk.files, folder, song);
  if (!sdk.tools.hasFfmpeg()) {
    report('karaoke.err.noFfmpeg', 1);
    return;
  }
  report('karaoke.import.extracting', 0);
  const base = song.title || 'audio';
  const job = await sdk.tools.extractAudio({ input: `${folder}/${videoName}`, outDir: folder, baseName: base }, (f) => report('karaoke.import.extracting', f));
  const r = job.result as { wav: string; mp3: string };
  song.media.wav = r.wav.split('/').pop();
  song.media.audio = r.mp3.split('/').pop();
  await saveSong(sdk.files, folder, song);
  report('karaoke.import.done', 1);
}

async function importVideo(sdk: KamiSDK) {
  const file = await sdk.ui.pickFile('video/*,.mp4,.mkv,.webm,.mov');
  if (!file) return;
  const { h } = sdk.ui;
  const title = file.name.replace(/\.[^.]+$/, '');
  const folder = await makeFolder(sdk, title);
  const song = newSong(title);
  await saveSong(sdk.files, folder, song);
  const label = h('p', { i18n: 'karaoke.import.uploading' });
  const bar = sdk.ui.progress(0);
  const m = sdk.ui.modal({ title: 'karaoke.library.importVideo', body: [label, bar.el, h('p', { class: 'small muted', i18n: 'karaoke.import.wait' })] });
  try {
    await importVideoInto(sdk, folder, song, file, (key, f) => {
      label.dataset.i18n = key;
      label.textContent = sdk.t(key);
      bar.set(f);
    });
    m.close();
    sdk.ui.toast('karaoke.import.done', 'ok');
    sdk.nav.go('song', { song: folder, tab: 'media' });
  } catch (e) {
    m.close();
    const key = e instanceof Error && e.message.includes('.') ? e.message : 'karaoke.err.extract';
    sdk.ui.toast(key.startsWith('karaoke.') || key.startsWith('err.') ? key : 'karaoke.err.extract', 'error');
    sdk.nav.go('song', { song: folder, tab: 'media' });
  }
}
