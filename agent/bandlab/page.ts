// Script agent tiêm vào trang BandLab (qua CDP, world chính) để đọc AngularJS của BandLab.
// Đọc: EditorState.crTime / isPlaying, EditorRevision.current.metronome.bpm.
// Làm: EditorImporter.importFile, EditorPlayback.togglePlay / pausePlay, EditorPlayer.setPlaybackPosition.
// Gửi lên agent: window.__kamiSend(JSON) (Runtime.addBinding). Nhận lệnh: agent gọi window.__kamiRun / __kamiChunk.
// Tên dịch vụ ở trên lấy từ mã BandLab (xem agent/README.md); BandLab đổi thì sửa ở đây.
import { mimeOf, shouldSend, trackName, type FromPage, type PlayState, type SentMark } from './logic.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Injector = { get(name: string): any; has?(name: string): boolean };
interface Command {
  id: string;
  command: string;
  args?: Record<string, unknown>;
  fileId?: string;
}
type KamiWindow = Window & {
  __kamiBandlab?: boolean;
  __kamiSend?: (s: string) => void;
  __kamiRun?: (c: Command) => void;
  __kamiChunk?: (fileId: string, b64: string) => void;
  angular?: any;
};
const w = window as KamiWindow;

function injector(): Injector | null {
  const ng = w.angular;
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

const post = (m: FromPage) => {
  if (typeof w.__kamiSend === 'function') w.__kamiSend(JSON.stringify(m));
};
const apply = (inj: Injector) => inj.get('$rootScope').$applyAsync();

/** file gửi theo khúc base64: fileId → các khúc */
const files = new Map<string, Uint8Array[]>();

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function run(inj: Injector, m: Command): Promise<void> {
  const a = m.args ?? {};
  switch (m.command) {
    case 'importFile': {
      const parts = m.fileId ? files.get(m.fileId) : undefined;
      if (m.fileId) files.delete(m.fileId);
      if (!parts) throw new Error('No file');
      const name = typeof a.name === 'string' ? a.name : 'KamiAIO.wav';
      const time = Math.max(0, Number(a.time) || 0);
      const rev = inj.get('EditorRevision');
      const before = rev.current?.tracks?.length ?? 0;
      const file = new File(parts as BlobPart[], name, { type: mimeOf(name) });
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
let lastReady = 0;

function tick() {
  const inj = injector();
  const studio = !!inj && inStudio(inj);
  const now = performance.now();
  // nhắc agent "trang còn sống" mỗi 2 s (agent tính connector theo tin này)
  if (now - lastReady > 2000) {
    lastReady = now;
    post({ type: 'ready', studio });
  }
  if (!inj || !studio) return;
  let cur: PlayState;
  try {
    cur = read(inj);
  } catch {
    return;
  }
  if (shouldSend(last, cur, now)) {
    last = { state: cur, at: now };
    post({ type: 'transport', state: cur });
  }
}

// tiêm hai lần (script mới + evaluate ngay) thì bỏ qua lần sau; chỉ chạy ở khung chính (không trong iframe)
if (!w.__kamiBandlab && window.top === window) {
  w.__kamiBandlab = true;
  w.__kamiChunk = (fileId, b64) => {
    const list = files.get(fileId) ?? [];
    list.push(fromBase64(b64));
    files.set(fileId, list);
  };
  w.__kamiRun = (m) => {
    const inj = injector();
    if (!inj || !inStudio(inj)) return post({ type: 'result', id: m.id, ok: false, error: 'BandLab Studio is not ready' });
    run(inj, m).then(
      () => post({ type: 'result', id: m.id, ok: true }),
      (err: unknown) => post({ type: 'result', id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) }),
    );
    last = null; // gửi lại trạng thái ngay sau lệnh
  };
  setInterval(tick, 100);
}
