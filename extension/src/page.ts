// Chạy trong trang BandLab Studio (world MAIN) để đọc được AngularJS của BandLab.
// Đọc: EditorState.crTime / isPlaying, EditorRevision.current.metronome.bpm.
// Làm: EditorImporter.importFile, EditorPlayback.togglePlay / pausePlay, EditorPlayer.setPlaybackPosition.
// Mọi tên dịch vụ ở trên lấy từ mã BandLab (xem extension/README.md); BandLab đổi thì sửa ở đây.
import { shouldSend, trackName, mimeOf, type PlayState, type SentMark } from './logic.ts';
import { CONTENT, PAGE, type FromPage, type ToPage } from './messages.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Injector = { get(name: string): any; has?(name: string): boolean };

function injector(): Injector | null {
  const ng = (window as any).angular;
  if (!ng?.element) return null;
  try {
    const inj = ng.element(document).injector() as Injector | undefined;
    return inj && (!inj.has || inj.has('EditorState')) ? inj : null;
  } catch {
    return null;
  }
}

function inStudio(inj: Injector): boolean {
  try {
    return inj.get('$state').current?.name === 'mixEditor';
  } catch {
    return location.pathname.startsWith('/studio');
  }
}

function read(inj: Injector): PlayState {
  const st = inj.get('EditorState');
  const bpm = Number(inj.get('EditorRevision').current?.metronome?.bpm);
  return { playing: !!st.isPlaying, timeSec: Math.max(0, Number(st.crTime) || 0), bpm: Number.isFinite(bpm) && bpm > 0 ? bpm : undefined };
}

const post = (m: FromPage) => window.postMessage(m, location.origin);
const apply = (inj: Injector) => inj.get('$rootScope').$applyAsync();

async function run(inj: Injector, m: ToPage): Promise<void> {
  const a = m.args ?? {};
  switch (m.command) {
    case 'importFile': {
      if (!m.file) throw new Error('No file');
      const name = typeof a.name === 'string' ? a.name : 'KamiAIO.wav';
      const time = Math.max(0, Number(a.time) || 0);
      const rev = inj.get('EditorRevision');
      const before = rev.current?.tracks?.length ?? 0;
      const file = new File([m.file], name, { type: mimeOf(name) });
      await inj.get('EditorImporter').importFile({ file, name: trackName(name), time });
      apply(inj);
      // BandLab tự hiện thông báo lỗi và vẫn resolve → kiểm số track để biết có vào không
      if ((rev.current?.tracks?.length ?? 0) <= before) throw new Error('BandLab could not import the file');
      return;
    }
    case 'play':
      if (!inj.get('EditorState').isPlaying) inj.get('EditorPlayback').togglePlay();
      return apply(inj);
    case 'pause':
      inj.get('EditorPlayback').pausePlay();
      return apply(inj);
    case 'seek':
      inj.get('EditorPlayer').setPlaybackPosition(Math.max(0, Number(a.timeSec) || 0));
      return apply(inj);
    default:
      throw new Error(`Unknown command: ${m.command}`);
  }
}

let last: SentMark | null = null;
let announced = false;

function tick() {
  const inj = injector();
  if (!inj || !inStudio(inj)) return;
  if (!announced) {
    announced = true;
    post({ source: PAGE, type: 'ready', studio: true });
  }
  let cur: PlayState;
  try {
    cur = read(inj);
  } catch {
    return;
  }
  const now = performance.now();
  if (shouldSend(last, cur, now)) {
    last = { state: cur, at: now };
    post({ source: PAGE, type: 'transport', state: cur });
  }
}

window.addEventListener('message', (e) => {
  const m = e.data as ToPage;
  if (e.source !== window || m?.source !== CONTENT || m.type !== 'command') return;
  const inj = injector();
  if (!inj || !inStudio(inj)) return post({ source: PAGE, type: 'result', id: m.id, ok: false, error: 'BandLab Studio is not ready' });
  run(inj, m).then(
    () => post({ source: PAGE, type: 'result', id: m.id, ok: true }),
    (err: unknown) => post({ source: PAGE, type: 'result', id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) }),
  );
  last = null; // gửi lại trạng thái ngay sau lệnh
});

setInterval(tick, 100);
