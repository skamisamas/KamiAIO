// E2E cầu nối BandLab: agent mở trình duyệt thật (Chromium) bằng CDP, tiêm script vào BandLab Studio giả lập
// (tools/bandlab-sim), rồi app (ở đây là một client WS như app Godot) gửi lệnh / nhận playhead.
// Cần bản dump BandLab ($BANDLAB_DUMP, mặc định /opt/bandlab-dump) — không có thì bỏ qua (thoát 0).
// Cần màn hình: chạy dưới xvfb-run.   Chạy: xvfb-run -a bun tests/e2e/bandlab.ts      Ảnh: tests/e2e/out/bl-*.png
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startAgent } from '../../agent/index.ts';
import type { AgentConfig } from '../../agent/config.ts';
import { startSim } from '../../tools/bandlab-sim/sim.ts';

const ROOT = join(import.meta.dir, '..', '..');
const OUT = join(import.meta.dir, 'out');
const DUMP = process.env.BANDLAB_DUMP ?? '/opt/bandlab-dump';
const CHROME = process.env.KAMI_TEST_CHROME ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
if (!existsSync(join(DUMP, 'www.bandlab.com', 'studio.html')) || !existsSync(CHROME)) {
  console.log(`bandlab e2e skipped: no dump at ${DUMP} or no Chromium`);
  process.exit(0);
}

const problems: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};
const waitFor = async <T>(fn: () => T | Promise<T>, ms = 30_000, what = 'condition'): Promise<T> => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timeout: ${what}`);
    await Bun.sleep(200);
  }
};

mkdirSync(OUT, { recursive: true });
// trình quản lý cửa sổ (nếu có) để phóng to / viền cửa sổ giống máy thật
const wm = process.env.DISPLAY && Bun.which('openbox') ? Bun.spawn(['openbox'], { stdout: 'ignore', stderr: 'ignore' }) : null;
const sim = startSim(DUMP);
const tmp = mkdtempSync(join(tmpdir(), 'kami-bl-'));
const home = join(tmp, 'Documents', 'KamiAIO');
mkdirSync(home, { recursive: true });
writeFileSync(join(home, 'config.txt'), 'port = 0\n');
process.env.KAMI_BROWSER = CHROME;
process.env.KAMI_BROWSER_ARGS = [...sim.chromiumArgs(), '--no-sandbox', '--window-size=1366,800'].join('\n');
// thư mục cài thử: ngôn ngữ + module karaoke thật của repo
const install = join(tmp, 'install');
mkdirSync(join(install, 'modules'), { recursive: true });
cpSync(join(ROOT, 'lang'), join(install, 'lang'), { recursive: true });
cpSync(join(ROOT, 'modules', 'karaoke'), join(install, 'modules', 'karaoke'), { recursive: true });
const cfg: AgentConfig = {
  homeDir: home, configFile: join(home, 'config.txt'), dataDir: home, installDir: install, port: 0,
  hostUrl: 'embedded', lang: 'en', browser: 'default', ffmpegPath: 'ffmpeg', audioSampleRate: 44100, mp3Bitrate: '128k',
};
const agent = await startAgent(cfg);
const base = `http://127.0.0.1:${agent.port}`;
const api = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as any };
};

// bài thử trong thư mục Karaoke
const songDir = join(home, 'Karaoke', 'Demo Song');
mkdirSync(songDir, { recursive: true });
Bun.spawnSync(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-ar', '44100', join(songDir, 'Demo Song.wav')]);

// WS như app KamiAIO (không Origin)
const ws = new WebSocket(base.replace('http', 'ws') + '/ws');
const inbox: any[] = [];
ws.onmessage = (e) => inbox.push(JSON.parse(String(e.data)));
await new Promise((r) => (ws.onopen = r));
ws.send(JSON.stringify({ type: 'hello', role: 'ui', name: 'app' }));
let seq = 0;
const command = async (command: string, args?: unknown) => {
  const id = `t${seq++}`;
  ws.send(JSON.stringify({ type: 'command', target: 'bandlab', command, args, id }));
  return await waitFor(() => inbox.find((m) => m.type === 'result' && m.id === id), 120_000, `result of ${command}`);
};
const lastTransport = () => [...inbox].reverse().find((m) => m.type === 'transport')?.state;

let browser: Awaited<ReturnType<typeof chromium.connectOverCDP>> | null = null;
try {
  for (let i = 0; i < 50 && !(await api('GET', '/api/status')).body.online; i++) await Bun.sleep(100);
  const reg = await api('POST', '/api/auth/register', { email: 'demo@example.com', username: 'kami_demo', password: 'demo1234', pin: '258014' });
  check(reg.status === 201, 'account created through the agent');

  const opened = await api('POST', '/api/bandlab/open', {});
  check(opened.status === 200 && opened.body.ok, `agent opens a real browser for BandLab (${JSON.stringify(opened.body)})`);
  // cookie phiên giả để Studio giả lập không đòi đăng nhập; test nối cùng trình duyệt qua CDP
  const port = readFileSync(join(home, '.kami', 'browser', 'DevToolsActivePort'), 'utf8').split('\n')[0];
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const ctx = browser.contexts()[0]!;
  await ctx.addCookies([{ name: 'sessionKey', value: 'local-sim', domain: '.bandlab.com', path: '/', secure: true }]);
  const bl = await waitFor(() => ctx.pages().find((p) => p.url().includes('bandlab.com')), 20_000, 'bandlab tab');
  // lần điều hướng đầu có thể bị trang lỗi (chuyển hướng chưa có cookie) cắt ngang → thử lại vài lần
  for (let i = 0; ; i++) {
    try { await bl.goto('https://www.bandlab.com/studio', { waitUntil: 'domcontentloaded' }); break; }
    catch (e) { if (i >= 4 || !String(e).includes('interrupted by another navigation')) throw e; await Bun.sleep(500); }
  }

  await waitFor(() => inbox.some((m) => m.type === 'connectors' && m.list.some((c: any) => c.name === 'bandlab')), 90_000, 'bandlab connector');
  check(true, 'script injected: BandLab connector appears in the app');
  check((await api('GET', '/api/bandlab')).body.connected === true, 'GET /api/bandlab reports connected');
  await bl.screenshot({ path: join(OUT, 'bl-studio.png') });

  const ng = <T>(fn: string) => bl.evaluate(`(() => { const i = angular.element(document).injector(); return ${fn}; })()`) as Promise<T>;
  const before = await ng<number>("i.get('EditorRevision').current.tracks.length");
  const r = await command('importFile', { module: 'karaoke', path: 'Demo Song/Demo Song.wav', name: 'Demo Song.wav', time: 1 });
  check(r.ok === true, `importFile ok (${r.error ?? ''})`);
  check((await ng<number>("i.get('EditorRevision').current.tracks.length")) === before + 1, 'Send to BandLab adds a new track in Studio');
  check(String(await ng<string>("i.get('EditorRevision').current.tracks.at(-1)?.name")).includes('Demo Song'), 'track is named after the song');
  const outside = await command('importFile', { module: 'karaoke', path: '../config.txt' });
  check(outside.ok === false && outside.error === 'err.notFound', 'files outside the module folder are refused');

  await command('seek', { timeSec: 2.2 });
  const t = await waitFor(() => (Math.abs((lastTransport()?.timeSec ?? -1) - 2.2) < 0.05 ? lastTransport() : null), 10_000, 'transport after seek');
  check(!!t, `playhead reaches the app after seek (${t?.timeSec})`);
  await command('play');
  await waitFor(() => lastTransport()?.playing, 10_000, 'playing');
  await Bun.sleep(1500);
  const crTime = await ng<number>("i.get('EditorState').crTime");
  const st = lastTransport();
  const est = st.timeSec + (Date.now() - st.sentAt) / 1000;
  check(Math.abs(est - crTime) < 0.35, `app clock follows BandLab (app ${est.toFixed(2)} vs BandLab ${crTime.toFixed(2)})`);
  await bl.screenshot({ path: join(OUT, 'bl-playing.png') });
  await command('pause');
  await waitFor(async () => !(await ng<boolean>("i.get('EditorState').isPlaying")), 10_000, 'paused');
  check(true, 'pause command pauses BandLab');

  // ---- 0.4.0 Studio Link: chế độ app, đặt cửa sổ, KamiAIO Dock ----
  check(agent.bandlab.lastArgs.at(-1) === '--app=https://www.bandlab.com/studio', 'BandLab opens as an app window (--app)');
  const placed = await api('POST', '/api/bandlab/layout', { left: 20, top: 10, width: 900, height: 700 });
  const got = await api('GET', '/api/bandlab/layout');
  const gb = got.body.bounds ?? {};
  check(placed.status === 200 && gb.left === 20 && gb.top === 10 && gb.width === 900 && gb.height === 700, `KamiAIO places the BandLab window (${JSON.stringify(gb)})`);
  check((await api('POST', '/api/bandlab/layout', { left: 0, top: 0, width: 5, height: 700 })).status === 400, 'a bad window size is refused');
  const maxed = await api('POST', '/api/bandlab/layout', { state: 'maximized' });
  if (wm) {
    const st = await waitFor(async () => ((await api('GET', '/api/bandlab/layout')).body.bounds?.windowState === 'maximized' ? 'maximized' : null), 5_000, 'maximized').catch(() => 'normal');
    check(maxed.status === 200 && st === 'maximized', `BandLab window maximized (${st})`);
  } else console.log('skip maximize check (no window manager; install openbox)');
  await api('POST', '/api/bandlab/layout', { left: 0, top: 0, width: 1100, height: 760 });

  const dockState = (enabled: boolean) => ({
    type: 'dock',
    state: {
      enabled, owner: 'Karaoke', line: 'Sing along with Kami', next: 'Every word lights up',
      files: [{ module: 'karaoke', path: 'Demo Song/Demo Song.wav', name: 'Demo Song.wav' }],
      labels: { now: 'Now singing', next: 'Next', send: 'Send', sent: 'Added to BandLab', open: 'Open KamiAIO' },
    },
  });
  type DockSnap = { visible: boolean; line: string; next: string; files: string[]; status: string };
  const dock = () => bl.evaluate('window.__kamiDockTest.snapshot()') as Promise<DockSnap>;
  ws.send(JSON.stringify(dockState(true)));
  const d1 = await waitFor(async () => {
    const d = await dock();
    return d.visible && d.line === 'Sing along with Kami' ? d : null;
  }, 10_000, 'dock shows the line');
  check(d1.next === 'Every word lights up' && d1.files[0] === 'Demo Song.wav', 'Dock shows the karaoke line, the next line and the song file');
  const pageView = await bl.evaluate('JSON.stringify(window.__kamiDockTest.view)');
  check(!String(pageView).includes('Demo Song/Demo Song.wav'), 'BandLab page never sees file paths on this computer');
  await bl.screenshot({ path: join(OUT, 'bl-dock.png') });
  const beforeDock = await ng<number>("i.get('EditorRevision').current.tracks.length");
  check(await bl.evaluate('window.__kamiDockTest.clickSend(0)') === true, 'Send button in the Dock can be pressed');
  const sent = await waitFor(() => inbox.find((m) => m.type === 'dockSent'), 90_000, 'dock send result');
  check(sent.ok === true, `Send from the Dock ok (${sent.error ?? ''})`);
  check((await ng<number>("i.get('EditorRevision').current.tracks.length")) === beforeDock + 1, 'Send from the Dock adds a track in Studio');
  const d2 = await waitFor(async () => {
    const d = await dock();
    return d.status.startsWith('Added to BandLab') ? d : null;
  }, 5_000, 'dock status');
  check(!!d2, 'Dock says the file was added');
  await bl.screenshot({ path: join(OUT, 'bl-dock-sent.png') });
  await bl.evaluate(`window.__kamiSend(JSON.stringify({ type: 'dock', action: 'open' }))`);
  await waitFor(() => inbox.find((m) => m.type === 'focus'), 5_000, 'focus request');
  check(true, '"Open KamiAIO" in the Dock reaches the app');
  ws.send(JSON.stringify(dockState(false)));
  await waitFor(async () => !(await dock()).visible, 5_000, 'dock hidden');
  check(true, 'Dock hides when turned off in Settings');
  check((await api('GET', '/api/bandlab')).body.broken?.length === 0, 'BandLab page has every service KamiAIO needs');

  // mở lại khi trình duyệt đang chạy: không mở thêm trình duyệt, chỉ đưa tab lên
  const again = await api('POST', '/api/bandlab/open', {});
  check(again.body.ok === true, 'open again reuses the running browser');
} catch (e) {
  problems.push(String(e));
  console.error(e);
} finally {
  ws.close();
  await browser?.close().catch(() => undefined);
  agent.bandlab.killBrowser();
  agent.stop();
  sim.stop();
  wm?.kill();
}

if (problems.length) {
  console.error(`\nbandlab e2e FAILED:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('bandlab e2e ok');
process.exit(0);
