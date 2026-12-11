// E2E plugin BandLab: app KamiAIO + extension thật + BandLab Studio giả lập (tools/bandlab-sim) trong cùng một Chromium.
// Cần bản dump BandLab ($BANDLAB_DUMP, mặc định /opt/bandlab-dump) — không có thì bỏ qua (thoát 0).
// Chạy: bun tests/e2e/bandlab.ts      Ảnh: tests/e2e/out/bl-*.png
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { build } from '../../tools/build.ts';
import { startAgent } from '../../agent/index.ts';
import type { AgentConfig } from '../../agent/config.ts';
import { startSim } from '../../tools/bandlab-sim/sim.ts';

const ROOT = join(import.meta.dir, '..', '..');
const OUT = join(import.meta.dir, 'out');
const DUMP = process.env.BANDLAB_DUMP ?? '/opt/bandlab-dump';
if (!existsSync(join(DUMP, 'www.bandlab.com', 'studio.html'))) {
  console.log(`bandlab e2e skipped: no dump at ${DUMP}`);
  process.exit(0);
}

const problems: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

await build();
mkdirSync(OUT, { recursive: true });
const sim = startSim(DUMP);

const tmp = mkdtempSync(join(tmpdir(), 'kami-bl-'));
const home = join(tmp, 'Documents', 'KamiAIO');
mkdirSync(home, { recursive: true });
writeFileSync(join(home, 'config.txt'), 'port = 0\nopen_browser = no\n');
const cfg: AgentConfig = {
  homeDir: home, configFile: join(home, 'config.txt'), dataDir: home, installDir: join(ROOT, 'dist', 'KamiAIO'), port: 0,
  hostUrl: 'embedded', lang: 'en', openBrowser: false, browser: 'default', ffmpegPath: 'ffmpeg', audioSampleRate: 44100, mp3Bitrate: '128k',
};
const agent = await startAgent(cfg);
const base = `http://127.0.0.1:${agent.port}`;

// bài thử: video 6 s + lời có giờ
const media = join(tmp, 'media');
mkdirSync(media);
const mp4 = join(media, 'Demo Song.mp4');
Bun.spawnSync(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=6', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', mp4]);
const lrc = join(media, 'Demo Song.lrc');
writeFileSync(lrc, ['[ti:Demo Song]', '[00:00.50]First line at half a second', '[00:02.00]Second line at two seconds', '[00:04.00]Third line at four seconds'].join('\n'));

const extDir = join(ROOT, 'dist', 'KamiAIO', 'extension');
const ctx = await chromium.launchPersistentContext(join(tmp, 'profile'), {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1366, height: 800 },
  ignoreHTTPSErrors: true,
  args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, ...sim.chromiumArgs()],
});
await ctx.addCookies([{ name: 'sessionKey', value: 'local-sim', domain: '.bandlab.com', path: '/', secure: true }]);
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, `bl-${name}.png`) });
};

try {
  // 1. app: cài đặt lần đầu, đăng ký, nhập bài
  const app = await ctx.newPage();
  app.on('pageerror', (e) => problems.push(`app error: ${e.message}`));
  const btn = (name: string) => app.getByRole('button', { name, exact: false }).first();
  await app.goto(base);
  await app.getByText('Data folder').waitFor();
  await btn('Start').click();
  await app.getByRole('button', { name: 'Create account' }).click();
  await app.getByLabel('Email').fill('demo@example.com');
  await app.getByLabel('Username').fill('kami_demo');
  await app.getByLabel('Password', { exact: true }).fill('demo1234');
  await app.getByLabel('Repeat password').fill('demo1234');
  await app.getByLabel('PIN').fill('258014');
  await btn('Create account').click();
  await app.getByText('Hi, kami_demo').waitFor({ timeout: 10000 });

  await app.goto(`${base}/#/settings`);
  await app.getByText('BandLab plugin').waitFor();
  check((await app.getByText('Not connected').count()) > 0, 'settings shows plugin not connected before Studio opens');

  await app.goto(`${base}/#/karaoke/home`);
  await app.getByText('Karaoke songs').waitFor();
  const fc = app.waitForEvent('filechooser');
  await btn('Import lyrics').click();
  await (await fc).setFiles(lrc);
  await app.waitForTimeout(800);
  await app.goto(`${base}/#/karaoke/home`);
  await app.locator('.card').first().getByRole('button', { name: 'Open' }).click();
  await app.getByText('Lyrics text').waitFor();
  await app.getByRole('button', { name: 'Audio & video' }).first().click();
  const fc2 = app.waitForEvent('filechooser');
  await btn('Import karaoke video').click();
  await (await fc2).setFiles(mp4);
  await app.getByText('Audio ready.').first().waitFor({ timeout: 30000 });

  // 2. popup plugin: nhập cổng của agent (e2e chạy cổng ngẫu nhiên, mặc định là 17321)
  const pop = await ctx.newPage();
  await pop.setViewportSize({ width: 300, height: 440 });
  await pop.goto(`chrome-extension://${extId}/popup.html`);
  await pop.getByText('Open BandLab Studio to start').waitFor({ timeout: 5000 });
  await shot(pop, '00-popup-idle');
  await pop.locator('#port').fill('80');
  await pop.locator('#save').click();
  check((await pop.getByText('Port must be a number').count()) > 0, 'popup rejects a bad port');
  await pop.locator('#port').fill(String(agent.port));
  await pop.locator('#save').click();

  // 3. BandLab Studio (giả lập) trong tab khác
  const bl = await ctx.newPage();
  await bl.goto('https://www.bandlab.com/studio', { waitUntil: 'domcontentloaded' });
  await bl.waitForFunction(() => { try { return (window as any).angular.element(document).injector().get('$state').current.name === 'mixEditor'; } catch { return false; } }, null, { timeout: 60000 });
  await bl.getByText('Got It').click({ timeout: 5000 }).catch(() => {});
  const tracks = () => bl.evaluate(() => (window as any).angular.element(document).injector().get('EditorRevision').current.tracks.length as number);

  // plugin nối vào app
  await app.bringToFront();
  const send = app.getByRole('button', { name: 'Send to BandLab' });
  await app.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent?.includes('Send to BandLab') && !b.disabled), null, { timeout: 20000 });
  check(true, 'connector "bandlab" appears in the app when Studio is open');
  await shot(app, '01-app-media-connected');

  // 4. Gửi WAV sang BandLab → có track mới
  const before = await tracks();
  await send.click();
  await app.getByText('Sent to BandLab').waitFor({ timeout: 30000 });
  check((await tracks()) === before + 1, 'Send to BandLab adds a new track in Studio');
  const trackName = await bl.evaluate(() => (window as any).angular.element(document).injector().get('EditorRevision').current.tracks.at(-1).name as string);
  check(/Demo Song/.test(trackName), `track is named after the song (${trackName})`);
  await shot(app, '02-app-sent');
  await bl.bringToFront();
  await shot(bl, '03-studio-track');

  // 5. Karaoke chạy theo playhead của BandLab
  await app.bringToFront();
  await app.getByRole('button', { name: 'Display' }).first().click();
  await app.locator('.hotbar select').selectOption('bandlab');
  await bl.evaluate(() => {
    const inj = (window as any).angular.element(document).injector();
    inj.get('EditorPlayer').setPlaybackPosition(2.2);
    inj.get('$rootScope').$applyAsync();
  });
  await app.waitForTimeout(800);
  const t1 = await app.locator('.hotbar .time').textContent();
  check(t1?.startsWith('00:02') ?? false, `app time follows BandLab seek (shows ${t1})`);
  // nút phát trong app điều khiển BandLab
  await app.locator('.hotbar button').first().click();
  await bl.waitForFunction(() => (window as any).angular.element(document).injector().get('EditorState').isPlaying, null, { timeout: 5000 }).catch(() => {});
  const playing = await bl.evaluate(() => (window as any).angular.element(document).injector().get('EditorState').isPlaying as boolean);
  check(playing, 'play button in the app starts BandLab');
  await app.waitForTimeout(1500);
  const [appT, blT] = await Promise.all([
    app.locator('.hotbar .time').textContent(),
    bl.evaluate(() => (window as any).angular.element(document).injector().get('EditorState').crTime as number),
  ]);
  const parse = (s: string | null) => { const m = (s ?? '').match(/(\d+):(\d+\.\d+)/); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
  check(Math.abs(parse(appT) - blT) < 0.35, `app clock within 0.35 s of BandLab while playing (app ${appT}, BandLab ${blT.toFixed(2)})`);
  await shot(app, '04-app-following-bandlab');
  await app.locator('.hotbar button').first().click();
  await app.waitForTimeout(500);
  check(!(await bl.evaluate(() => (window as any).angular.element(document).injector().get('EditorState').isPlaying as boolean)), 'pause button in the app pauses BandLab');

  // 6. Cài đặt: trạng thái plugin xanh
  await app.goto(`${base}/#/settings`);
  await app.getByText('Connected: BandLab Studio is open.').waitFor({ timeout: 5000 }).then(() => check(true, 'settings shows plugin connected'), () => check(false, 'settings shows plugin connected'));
  await app.getByText('BandLab plugin').scrollIntoViewIfNeeded();
  await shot(app, '05-settings-plugin');
  await app.setViewportSize({ width: 390, height: 844 });
  await app.getByText('BandLab plugin').scrollIntoViewIfNeeded();
  await shot(app, '06-settings-plugin-mobile');
  const wide = await app.evaluate(() => document.documentElement.scrollWidth);
  check(wide <= 390, `settings fits a phone (${wide}px)`);

  // 7. popup của plugin
  await pop.bringToFront();
  await pop.getByText('Connected to KamiAIO').waitFor({ timeout: 5000 }).then(() => check(true, 'popup shows connected'), () => check(false, 'popup shows connected'));
  await shot(pop, '07-popup');
} catch (e) {
  problems.push(`FLOW: ${(e as Error).message.split('\n')[0]}`);
} finally {
  await ctx.close();
  agent.stop();
  sim.stop();
}

if (problems.length) {
  console.log('PROBLEMS:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log('bandlab e2e ok');
