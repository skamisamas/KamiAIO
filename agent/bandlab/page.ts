// Script agent tiêm vào trang BandLab (qua CDP, world chính) để đọc AngularJS của BandLab.
// Đọc: playhead, đang phát, bpm, số track. Làm: nhập file, phát / dừng, tua. Hiện KamiAIO Dock (dock.ts).
// Gửi lên agent: window.__kamiSend(JSON) (Runtime.addBinding). Nhận: agent gọi window.__kamiRun / __kamiChunk / __kamiDock.
// Mọi tên dịch vụ BandLab ở selectors.ts; thiếu tên nào → báo "broken" (Dock ẩn, app báo BandLab đã đổi giao diện).
import { Dock } from './dock.ts';
import { mimeOf, projectFrom, shouldSend, trackName, type DockView, type FromPage, type PlayState, type SentMark } from './logic.ts';
import { BL, REQUIRED_SERVICES } from './selectors.ts';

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
  __kamiDock?: (v: DockView) => void;
  __kamiDockStatus?: (text: string) => void;
  __kamiDockTest?: Dock;
  angular?: any;
};
const w = window as KamiWindow;

const S = BL.services;

function rawInjector(): Injector | null {
  const ng = w.angular;
  if (!ng?.element) return null;
  try {
    return (ng.element(document).injector() as Injector | undefined) ?? null;
  } catch {
    return null;
  }
}

/** tên dịch vụ BandLab bắt buộc mà trang không có */
function missing(inj: Injector | null): string[] {
  if (!inj) return ['angular'];
  if (!inj.has) return [];
  return REQUIRED_SERVICES.filter((n) => {
    try {
      return !inj.has!(n);
    } catch {
      return true;
    }
  });
}

function injector(): Injector | null {
  const inj = rawInjector();
  return inj && missing(inj).length === 0 ? inj : null;
}

function inStudio(inj: Injector): boolean {
  try {
    return inj.get(S.router).current?.name === BL.studioState;
  } catch {
    return location.pathname.startsWith(BL.studioPath);
  }
}

function read(inj: Injector): PlayState {
  const st = inj.get(S.state);
  const bpm = Number(inj.get(S.revision).current?.metronome?.bpm);
  return { playing: !!st.isPlaying, timeSec: Math.max(0, Number(st.crTime) || 0), bpm: Number.isFinite(bpm) && bpm > 0 ? bpm : undefined };
}

function trackCount(inj: Injector): number | null {
  const n = inj.get(S.revision).current?.tracks?.length;
  return typeof n === 'number' ? n : null;
}

const post = (m: FromPage) => {
  if (typeof w.__kamiSend === 'function') w.__kamiSend(JSON.stringify(m));
};
const apply = (inj: Injector) => inj.get(S.root).$applyAsync();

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
      const rev = inj.get(S.revision);
      const before = rev.current?.tracks?.length ?? 0;
      const file = new File(parts as BlobPart[], name, { type: mimeOf(name) });
      await inj.get(S.importer).importFile({ file, name: trackName(name), time });
      apply(inj);
      // BandLab tự hiện thông báo lỗi và vẫn resolve → kiểm số track để biết có vào không
      if ((rev.current?.tracks?.length ?? 0) <= before) throw new Error('BandLab could not import the file');
      return;
    }
    case 'play':
      if (!inj.get(S.state).isPlaying) inj.get(S.playback).togglePlay();
      return apply(inj);
    case 'pause':
      inj.get(S.playback).pausePlay();
      return apply(inj);
    case 'seek':
      inj.get(S.player).setPlaybackPosition(Math.max(0, Number(a.timeSec) || 0));
      return apply(inj);
    default:
      throw new Error(`Unknown command: ${m.command}`);
  }
}

let last: SentMark | null = null;
let lastReady = 0;
const started = performance.now();
const dock = new Dock((m) => post(m as FromPage));

function tick() {
  const raw = rawInjector();
  const inj = injector();
  const studio = !!inj && inStudio(inj);
  const now = performance.now();
  // đang ở trang Studio đã nạp xong mà thiếu dịch vụ → BandLab đã đổi (đợi 12 s cho trang nạp)
  const onStudioPath = location.pathname.startsWith(BL.studioPath);
  const broken = onStudioPath && document.readyState === 'complete' && now - started > 12_000 && !inj ? missing(raw) : [];
  // nhắc agent "trang còn sống" mỗi 2 s (agent tính connector theo tin này)
  if (now - lastReady > 2000) {
    lastReady = now;
    post({ type: 'ready', studio, broken, project: studio ? projectFrom(location.href, document.title) : null });
  }
  if (!inj || !studio) {
    dock.tick(false, null, null);
    return;
  }
  let cur: PlayState;
  try {
    cur = read(inj);
    dock.tick(true, cur.timeSec, trackCount(inj));
  } catch {
    dock.tick(false, null, null);
    return;
  }
  if (shouldSend(last, cur, now)) {
    last = { state: cur, at: now };
    post({ type: 'transport', state: cur });
  }
}

// tiêm hai lần (script mới + evaluate ngay) thì bỏ qua lần sau; chỉ chạy ở khung chính (không trong iframe) và chỉ
// trên https://*.bandlab.com (tab chuyển sang trang khác thì không dựng cầu nối)
const onBandlab = location.protocol === 'https:' && /(^|\.)bandlab\.com$/.test(location.hostname);
if (!w.__kamiBandlab && window.top === window && onBandlab) {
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
  w.__kamiDock = (v) => dock.update(v);
  w.__kamiDockStatus = (text) => dock.status(String(text));
  w.__kamiDockTest = dock;
  setInterval(tick, 100);
}
