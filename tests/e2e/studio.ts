// E2E "Studio Link" (0.4.0): app Godot + agent + trình duyệt thật (BandLab Studio giả lập) trên CÙNG một màn hình ảo
// có trình quản lý cửa sổ (openbox), để xếp cửa sổ thật và chụp cả màn hình từng bố cục.
// Kịch bản phía app: tests/godot/studio.gd. Phía này: thêm cookie cho Studio giả lập, kiểm KamiAIO Dock trong trang.
// Chạy: xvfb-run -a -s "-screen 0 1366x800x24" bun tests/e2e/studio.ts      Ảnh: tests/e2e/out/2*.png
// Cần bản dump BandLab ($BANDLAB_DUMP) + Chromium + openbox; thiếu thì bỏ qua (thoát 0).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startSim } from '../../tools/bandlab-sim/sim.ts';
import { runApp } from './run.ts';

const ROOT = join(import.meta.dir, '..', '..');
const DUMP = process.env.BANDLAB_DUMP ?? '/opt/bandlab-dump';
const CHROME = process.env.KAMI_TEST_CHROME ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
if (!existsSync(join(DUMP, 'www.bandlab.com', 'studio.html')) || !existsSync(CHROME) || !process.env.DISPLAY || !Bun.which('openbox')) {
  console.log('studio e2e skipped: needs the BandLab dump, Chromium, openbox and a display (run under xvfb-run)');
  process.exit(0);
}

const sleep = (ms: number) => Bun.sleep(ms);
const wm = Bun.spawn(['openbox'], { stdout: 'ignore', stderr: 'ignore' });
await sleep(500);
const sim = startSim(DUMP);
process.env.KAMI_BROWSER = CHROME;
process.env.KAMI_BROWSER_ARGS = [...sim.chromiumArgs(), '--no-sandbox'].join('\n');

/** bài karaoke có sẵn: lời đã canh giờ + WAV 12 giây */
function prepare(home: string) {
  const dir = join(home, 'Karaoke', 'Demo Song');
  mkdirSync(dir, { recursive: true });
  Bun.spawnSync(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=12', '-ar', '44100', join(dir, 'Demo Song.wav')]);
  const lines = [
    [0.3, 'Sing along with Kami'],
    [3.0, 'Every word lights up'],
    [6.0, 'Right on the beat'],
    [9.0, 'Until the very end'],
  ].map(([t, text]) => ({ t, text, end: null, words: null }));
  writeFileSync(join(dir, 'song.json'), JSON.stringify({ version: 1, title: 'Demo Song', artist: 'KamiAIO', lyrics: { lines, offset_ms: 0 }, offset_ms: 0, media: { wav: 'Demo Song.wav' }, created_at: 0, updated_at: 0 }, null, 2));
}

/** song song với app: khi agent mở trình duyệt → thêm cookie phiên giả, mở Studio; rồi kiểm Dock hiện lời karaoke. */
async function during({ home, done }: { home: string; done: () => boolean }): Promise<string[]> {
  const problems: string[] = [];
  const portFile = join(home, '.kami', 'browser', 'DevToolsActivePort');
  while (!existsSync(portFile)) {
    if (done()) return ['the app never opened BandLab'];
    await sleep(300);
  }
  await sleep(800);
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  try {
    const ctx = browser.contexts()[0]!;
    await ctx.addCookies([{ name: 'sessionKey', value: 'local-sim', domain: '.bandlab.com', path: '/', secure: true }]);
    // cửa sổ BandLab có thể đã bị chuyển sang trang đăng nhập / trang lỗi (chưa có cookie) → lấy trang đầu tiên bất kể URL
    let page = ctx.pages()[0];
    for (let i = 0; !page && i < 100; i++, await sleep(300)) page = ctx.pages()[0];
    if (!page) return ['no BandLab page'];
    // lần điều hướng đầu có thể bị trang lỗi (chuyển hướng chưa có cookie) cắt ngang → thử lại vài lần
    for (let i = 0; ; i++) {
      try { await page.goto('https://www.bandlab.com/studio', { waitUntil: 'domcontentloaded' }); break; }
      catch (e) { if (i >= 4 || !String(e).includes('interrupted by another navigation')) throw e; await sleep(500); }
    }
    // app phát bài karaoke → câu đang hát phải hiện trong Dock của trang
    const want = new Set(['Sing along with Kami', 'Every word lights up', 'Right on the beat', 'Until the very end']);
    let seen = '';
    const end = Date.now() + 150_000;
    while (!seen && Date.now() < end && !done()) {
      const d = (await page.evaluate('window.__kamiDockTest ? window.__kamiDockTest.snapshot() : null').catch(() => null)) as { visible: boolean; line: string } | null;
      if (d?.visible && want.has(d.line)) seen = d.line;
      else await sleep(250);
    }
    console.log(`${seen ? 'ok  ' : 'FAIL'} Dock in BandLab shows the karaoke line sung in KamiAIO (${seen || 'nothing'})`);
    if (!seen) problems.push('Dock never showed a karaoke line from the app');
    else await page.screenshot({ path: join(ROOT, 'tests', 'e2e', 'out', '20-dock-live.png') });
    while (!done()) await sleep(300);
  } finally {
    await browser.close().catch(() => undefined);
  }
  return problems;
}

let ok = false;
try {
  ok = await runApp({ script: join(ROOT, 'tests', 'godot', 'studio.gd'), prepare, inheritDisplay: true, during, timeoutSec: 300 });
} finally {
  sim.stop();
  wm.kill();
}
console.log(ok ? 'studio e2e ok' : 'studio e2e failed');
process.exit(ok ? 0 : 1);
