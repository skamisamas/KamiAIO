// E2E: build → chạy agent thật (host thử chạy kèm, thư mục home tạm) → đi qua mọi màn hình bằng Chromium,
// chụp ảnh PC + điện thoại vào tests/e2e/out/, kiểm nút ≥ 44px trên điện thoại, chữ tràn ngang, lỗi console.
// Chạy: bun tests/e2e/run.ts      (thoát mã 1 nếu có lỗi)
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { build } from '../../tools/build.ts';
import { startAgent } from '../../agent/index.ts';
import type { AgentConfig } from '../../agent/config.ts';

const ROOT = join(import.meta.dir, '..', '..');
const OUT = join(import.meta.dir, 'out');
const problems: string[] = [];
let lastPage: Page | null = null;

await build();
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const tmp = mkdtempSync(join(tmpdir(), 'kami-e2e-'));
const home = join(tmp, 'Documents', 'KamiAIO');
mkdirSync(home, { recursive: true });
writeFileSync(join(home, 'config.txt'), 'port = 0\nopen_browser = no\n');
const cfg: AgentConfig = {
  homeDir: home, configFile: join(home, 'config.txt'), dataDir: home, installDir: join(ROOT, 'dist', 'KamiAIO'), port: 0,
  hostUrl: 'embedded', lang: 'en', openBrowser: false, browser: 'default', ffmpegPath: 'ffmpeg', audioSampleRate: 44100, mp3Bitrate: '128k',
};
const agent = await startAgent(cfg);
const base = `http://127.0.0.1:${agent.port}`;

// Tư liệu thử: video 8 s (hình + tiếng) và lời LRC có giờ
const media = join(tmp, 'media');
mkdirSync(media);
const mp4 = join(media, 'demo song.mp4');
Bun.spawnSync(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=8', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', mp4]);
const lrc = join(media, 'Demo Song.lrc');
writeFileSync(
  lrc,
  ['[ti:Demo Song]', '[ar:Kami]', '[00:00.50]Hello world, this is a test line', '[00:02.00]<00:02.00>Every <00:02.60>word <00:03.10>lights <00:03.60>up', '[00:04.50]Third line goes here', '[00:06.00]And the last one'].join('\n'),
);

const browser = await chromium.launch();

async function shot(page: Page, name: string, mobile: boolean) {
  await page.waitForTimeout(350);
  const file = `${mobile ? 'm' : 'pc'}-${name}.png`;
  await page.screenshot({ path: join(OUT, file), fullPage: true });
  const issues = await page.evaluate((mob) => {
    const out: string[] = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${vw})`);
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('button, .btn, a.side-item, .side-item'))) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
      if (mob && (r.height < 44 || r.width < 44)) out.push(`small target ${Math.round(r.width)}x${Math.round(r.height)} "${(el.textContent || el.title || el.className).trim().slice(0, 30)}"`);
      if (el.scrollWidth > el.clientWidth + 2) out.push(`text overflows button "${el.textContent?.trim().slice(0, 30)}"`);
    }
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('h1, h2, h3, p, .field-label, .badge'))) {
      if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible') out.push(`text clipped "${el.textContent?.trim().slice(0, 30)}"`);
    }
    // khoá i18n lọt ra ngoài (chưa dịch)
    const txt = document.body.innerText;
    const raw = txt.match(/\b(common|err|auth|setup|menu|home|store|pay|settings|offline|karaoke|modules)\.[a-zA-Z.]+\b/g);
    if (raw) out.push(`untranslated: ${[...new Set(raw)].join(', ')}`);
    return out;
  }, mobile);
  for (const i of [...new Set(issues)]) problems.push(`${file}: ${i}`);
}

async function run(mobile: boolean) {
  const ctx = await browser.newContext(
    mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: 1366, height: 800 }, deviceScaleFactor: 1 },
  );
  const page = await ctx.newPage();
  lastPage = page;
  page.on('pageerror', (e) => problems.push(`${mobile ? 'm' : 'pc'} pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`${mobile ? 'm' : 'pc'} console: ${m.text()}`));
  const nav = async (hash: string) => {
    await page.goto(`${base}/#/${hash}`);
    await page.waitForLoadState('networkidle');
  };
  const btn = (name: string) => page.getByRole('button', { name, exact: false }).first();

  await page.goto(base);
  await page.waitForLoadState('networkidle');
  if (!mobile) {
    // 1. lần đầu: setup
    await page.getByText('Data folder').waitFor();
    await shot(page, '01-setup', mobile);
    await btn('Start').click();
    // 2. đăng ký
    await page.getByRole('button', { name: 'Create account' }).click();
    await shot(page, '02-register', mobile);
    await page.getByLabel('Email').fill('demo@example.com');
    await page.getByLabel('Username').fill('kami_demo');
    await page.getByLabel('Password', { exact: true }).fill('demo1234');
    await page.getByLabel('Repeat password').fill('demo1234');
    await page.getByLabel('PIN').fill('258014');
    await shot(page, '03-register-filled', mobile);
    await btn('Create account').click();
  }
  await page.getByText('Hi, kami_demo').waitFor({ timeout: 10000 });
  await shot(page, '04-home', mobile);
  await nav('store');
  await page.locator('.card').first().waitFor();
  await shot(page, '05-store', mobile);
  await nav('settings');
  await shot(page, '06-settings', mobile);

  await nav('karaoke/home');
  await page.getByText('Karaoke songs').waitFor();
  await shot(page, '07-karaoke-library', mobile);
  if (!mobile) {
    await page.getByText('Karaoke guide').count();
    await nav('karaoke/guide');
    await shot(page, '08-karaoke-guide', mobile);
    await nav('karaoke/home');
    // nhập LRC
    const fc = page.waitForEvent('filechooser');
    await btn('Import lyrics').click();
    await (await fc).setFiles(lrc);
    await page.waitForTimeout(800);
    await nav('karaoke/home');
    await page.locator('.card').first().waitFor();
    await shot(page, '09-karaoke-library-song', mobile);
  }
  await page.locator('.card').first().getByRole('button', { name: 'Open' }).click();
  await page.getByText('Lyrics text').waitFor();
  await shot(page, '10-editor-lyrics', mobile);

  await page.getByRole('button', { name: 'Timing' }).first().click();
  await shot(page, '11-editor-sync', mobile);
  await page.getByRole('button', { name: 'Audio & video' }).first().click();
  if (!mobile) {
    const fc = page.waitForEvent('filechooser');
    await btn('Import karaoke video').click();
    await (await fc).setFiles(mp4);
    await page.getByText('Audio ready.').first().waitFor({ timeout: 30000 });
  }
  await shot(page, '12-editor-media', mobile);
  await page.getByRole('button', { name: 'Display' }).first().click();
  await shot(page, '13-editor-display', mobile);

  // phát thử bằng âm thanh trong app: lời phải chạy theo
  if (!mobile) {
    await page.locator('.hotbar button').first().click();
    await page.waitForTimeout(2800);
    await shot(page, '14-editor-playing', mobile);
    await page.locator('.hotbar button').first().click();
    // cửa sổ lời riêng (bare)
    const url = page.url().replace(/#\/karaoke\/song/, '#/karaoke/display') + '&bare=1';
    const pop = await ctx.newPage();
    await pop.setViewportSize({ width: 960, height: 300 });
    await pop.goto(url);
    await pop.waitForLoadState('networkidle');
    await pop.waitForTimeout(800);
    await pop.screenshot({ path: join(OUT, 'pc-15-display-window.png') });
    await pop.close();
  }
  if (mobile) {
    // khoá → màn PIN → mở lại; đăng xuất → màn đăng nhập → đăng nhập lại
    await nav('home');
    await page.getByTitle('Lock (ask for PIN)').click();
    await page.locator('.pinpad').waitFor();
    await shot(page, '16-pin', mobile);
    for (const d of '258014') await page.keyboard.press(d);
    await page.getByText('Hi, kami_demo').waitFor({ timeout: 10000 });
    await nav('settings');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByLabel('Email or username').waitFor();
    await shot(page, '17-login', mobile);
    await page.getByLabel('Email or username').fill('kami_demo');
    await page.getByLabel('Password', { exact: true }).fill('demo1234');
    await btn('Sign in').click();
    await page.locator('.pinpad, .page-head').first().waitFor();
    if (await page.locator('.pinpad').count()) for (const d of '258014') await page.keyboard.press(d);
    await page.locator('.sidebar').waitFor({ timeout: 10000 });
  }
  await ctx.close();
}

try {
  await run(false);
  await run(true);
} catch (e) {
  problems.push(`FLOW: ${(e as Error).message.split('\n')[0]} @ ${lastPage?.url()}`);
  await lastPage?.screenshot({ path: join(OUT, 'zz-failure.png') }).catch(() => undefined);
} finally {
  await browser.close();
  agent.stop();
}
console.log(problems.length ? `PROBLEMS (${problems.length}):\n  ${problems.join('\n  ')}` : 'e2e ok');
console.log(`screenshots: ${OUT}`);
process.exit(problems.length ? 1 : 0);
