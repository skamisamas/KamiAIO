// E2E trang web công khai (0.8.1 "Home"): host thử + Playwright, TẮT JavaScript (trang không cần JS).
// Mỗi ngôn ngữ (en, vi) × mỗi cỡ (1366, 360): trang chủ, tải về (có bộ cài giả + sha256), có gì mới, đăng ký → tài khoản,
// đăng xuất, đăng nhập sai (câu chung), đăng nhập, đổi mật khẩu → mọi phiên bị huỷ. Kiểm: không cuộn ngang, chỗ bấm ≥ 44 px,
// form giả từ trang khác bị chặn, không có <script>. Ảnh: tests/e2e/out/web-*.png.
// Chạy: bun tests/e2e/web.ts
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const ROOT = join(import.meta.dir, '..', '..');
const OUT = join(ROOT, 'tests', 'e2e', 'out');
const { loadServerConfig } = await import(join(ROOT, 'server/config.ts'));
const { createApp, startServer } = await import(join(ROOT, 'server/index.ts'));
const { publishBundled } = await import(join(ROOT, 'server/main.ts'));

const problems: string[] = [];
const check = (ok: unknown, what: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

const dir = mkdtempSync(join(tmpdir(), 'kami-web-'));
const data = join(dir, 'data');
writeFileSync(join(dir, 'config.txt'), `data_dir = ${data}\nmax_accounts_per_ip = 20\nmax_logins_per_ip = 50\nauth_limit_per_min = 500\nrate_limit_count = 5000\nsupport_url = mailto:support@example.com\n`);
const cfg = loadServerConfig(join(dir, 'config.txt'));
publishBundled(join(ROOT, 'dist', 'KamiAIO'), data);
const rel = join(data, 'releases');
mkdirSync(rel, { recursive: true });
writeFileSync(join(rel, 'KamiAIO-Setup-0.8.1.exe'), Buffer.alloc(3 * 1024 * 1024, 7));
writeFileSync(join(rel, 'KamiAIO-Setup-0.8.0.exe'), Buffer.alloc(1024, 1));
const srv = await startServer(createApp(cfg), 0, '127.0.0.1');
const base = `http://127.0.0.1:${srv.port}`;
// public_url = địa chỉ thử (kiểm Origin)
cfg.publicUrl = base;
mkdirSync(OUT, { recursive: true });

const { chromium } = require('playwright');
const browser = await chromium.launch();

async function layoutOk(pg: any, label: string) {
  const r = await pg.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const small: string[] = [];
    for (const el of Array.from(document.querySelectorAll('a, button, input'))) {
      const b = (el as HTMLElement).getBoundingClientRect();
      if (b.width === 0 || (el as HTMLElement).closest('.skip') || (el as HTMLInputElement).type === 'hidden') continue;
      // link trong đoạn văn (vd. "Download" giữa câu) không tính; chỉ nút, ô nhập, menu, link đứng riêng
      const p = (el as HTMLElement).parentElement;
      const inline = el.tagName === 'A' && p && ['P', 'LI', 'TD', 'TH'].includes(p.tagName) && (p.textContent ?? '').trim() !== (el.textContent ?? '').trim();
      if (!inline && b.height < 44) small.push(`${el.tagName} "${(el.textContent ?? '').trim().slice(0, 20)}" ${Math.round(b.height)}px`);
    }
    return { sw, w: window.innerWidth, small, scripts: document.querySelectorAll('script').length };
  });
  check(r.sw <= r.w, `${label}: no sideways scrolling (${r.sw} ≤ ${r.w})`);
  check(r.small.length === 0, `${label}: tap targets ≥ 44 px ${r.small.slice(0, 3).join(', ')}`);
  check(r.scripts === 0, `${label}: no scripts`);
}

let supportSent = 0;
for (const lang of ['en', 'vi'] as const) {
  for (const w of [1366, 360]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 800 : 740 }, deviceScaleFactor: 1, javaScriptEnabled: false, locale: lang === 'vi' ? 'vi-VN' : 'en-US' });
    const pg = await ctx.newPage();
    const tag = `${lang}-${w}`;
    const shot = (name: string) => pg.screenshot({ path: join(OUT, `web-${name}-${tag}.png`), fullPage: true });
    const T = (en: string, vi: string) => (lang === 'vi' ? vi : en);

    const home = await pg.goto(`${base}/`);
    check(home.status() === 200 && home.headers()['x-frame-options'] === 'DENY', `${tag}: home 200 + headers`);
    check((await pg.textContent('h1'))?.includes(T('Tools for making music on BandLab', 'Bộ công cụ làm nhạc trên BandLab')), `${tag}: home picks the browser language`);
    check((await pg.locator('.card-h', { hasText: 'Audio Tools' }).count()) > 0, `${tag}: tool list from the server catalog`);
    check((await pg.locator('img[src$=".webp"]').evaluateAll((els: HTMLImageElement[]) => els.length)) === 4, `${tag}: 4 screenshots`);
    await layoutOk(pg, `${tag} home`);
    await shot('home');

    await pg.goto(`${base}/download`);
    check((await pg.textContent('main'))?.includes('0.8.1'), `${tag}: download shows the newest setup`);
    check(/[a-f0-9]{64}/.test((await pg.textContent('main')) ?? ''), `${tag}: download shows sha256`);
    await layoutOk(pg, `${tag} download`);
    await shot('download');

    await pg.goto(`${base}/changelog`);
    check((await pg.locator('.log h2').count()) >= 5, `${tag}: changelog from CAP-NHAT.txt`);
    await layoutOk(pg, `${tag} changelog`);
    await shot('changelog');

    // đăng ký (tắt JS: form thường)
    const user = `web_${lang}_${w}`;
    await pg.goto(`${base}/register`);
    await pg.fill('#email', `${user}@example.com`);
    await pg.fill('#username', user);
    await pg.fill('#password', 'demo1234');
    await pg.fill('#password2', 'demo1235');
    await pg.fill('#pin', '258014');
    await pg.click('form.f button[type=submit]');
    check((await pg.textContent('.msg.err'))?.includes(T("don't match", 'không giống')), `${tag}: passwords must match`);
    await layoutOk(pg, `${tag} register`);
    await shot('register-error');
    await pg.fill('#password', 'demo1234');
    await pg.fill('#password2', 'demo1234');
    await pg.fill('#pin', '258014');
    await pg.click('form.f button[type=submit]');
    await pg.waitForURL(/\/account$/);
    check((await pg.textContent('h1'))?.includes(user), `${tag}: sign-up lands on My account`);
    const cookies = await ctx.cookies();
    const sc = cookies.find((c: any) => c.name === 'kami_web');
    check(sc?.httpOnly && sc?.secure && sc?.sameSite === 'Lax', `${tag}: session cookie HttpOnly + Secure + Lax`);
    await layoutOk(pg, `${tag} account`);
    await shot('account');

    // form giả từ trang khác (Origin lạ) không làm gì
    const csrf = cookies.find((c: any) => c.name === 'kami_csrf')?.value ?? '';
    const forged = await pg.request.post(`${base}/logout`, { form: { csrf }, headers: { origin: 'https://evil.example' }, maxRedirects: 0 });
    check(forged.status() === 403, `${tag}: forged logout refused`);
    await pg.goto(`${base}/account`);
    check(pg.url().endsWith('/account'), `${tag}: still signed in after the forged post`);

    // đăng xuất
    await pg.click('.nav form button');
    await pg.waitForURL(/\/login\?m=out$/);
    check((await pg.textContent('.msg.ok'))?.includes(T('logged out', 'đã đăng xuất')), `${tag}: logout message`);
    // đăng nhập sai: câu chung
    await pg.fill('#login', user);
    await pg.fill('#password', 'wrong-pass');
    await pg.click('form.f button[type=submit]');
    const errWrong = await pg.textContent('.msg.err');
    await pg.fill('#login', 'nobody_here');
    await pg.fill('#password', 'wrong-pass');
    await pg.click('form.f button[type=submit]');
    check(errWrong && errWrong === (await pg.textContent('.msg.err')), `${tag}: same error for wrong password and unknown account`);
    await layoutOk(pg, `${tag} login`);
    await shot('login-error');
    await pg.fill('#login', `${user}@example.com`);
    await pg.fill('#password', 'demo1234');
    await pg.click('form.f button[type=submit]');
    await pg.waitForURL(/\/account$/);

    // hỗ trợ: đã đăng nhập thì không hỏi email, gửi xong thấy tin của mình
    await pg.click('footer a[href="/support"]');
    await pg.waitForURL(/\/support$/);
    check((await pg.locator('#email').count()) === 0, `${tag}: support form has no email field when signed in`);
    await pg.selectOption('#topic', 'payment');
    await pg.fill('#order', 'KAMI12345');
    await pg.fill('#body', T('I paid but the plan is not active yet.', 'Mình đã chuyển khoản nhưng gói chưa bật.'));
    await pg.click('form[action="/support"] button[type=submit]');
    supportSent++;
    if (supportSent <= 3) {
      await pg.waitForURL(/\/support\?m=sent$/);
      check((await pg.textContent('.msg.ok'))?.length, `${tag}: support sent message`);
      check((await pg.locator('.ticket').count()) === 1, `${tag}: own support message listed`);
      await layoutOk(pg, `${tag} support`);
      await shot('support');
    } else {
      // lần thứ 4 trong 10 phút từ cùng IP: chặn, giữ nguyên chữ đã gõ
      check((await pg.textContent('.msg.err'))?.length, `${tag}: support rate limit message`);
      check((await pg.inputValue('#body')).length > 5, `${tag}: support text kept after the limit`);
      await layoutOk(pg, `${tag} support-limit`);
      await shot('support-limit');
    }
    await pg.goto(`${base}/account`);

    // đổi mật khẩu → mọi phiên bị huỷ
    const other = await browser.newContext({ javaScriptEnabled: false });
    const op = await other.newPage();
    await op.goto(`${base}/login`);
    await op.fill('#login', user);
    await op.fill('#password', 'demo1234');
    await op.click('form.f button[type=submit]');
    await op.waitForURL(/\/account$/);
    await pg.fill('#old', 'demo1234');
    await pg.fill('#new', 'newpass99');
    await pg.fill('#new2', 'newpass99');
    await pg.click('form[action="/account/password"] button[type=submit]');
    await pg.waitForURL(/\/login\?m=pw$/);
    check((await pg.textContent('.msg.ok'))?.includes(T('Password changed', 'Đã đổi mật khẩu')), `${tag}: password changed message`);
    await shot('password-changed');
    await op.goto(`${base}/account`);
    check(op.url().includes('/login'), `${tag}: other browser is logged out after the password change`);
    await other.close();

    await pg.goto(`${base}/nope`);
    check((await pg.textContent('h1'))?.includes(T('Page not found', 'Không tìm thấy trang')), `${tag}: html 404`);
    await ctx.close();
  }
}

await browser.close();
srv.stop();
if (problems.length) {
  console.log(`web e2e FAILED:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('web e2e ok');
process.exit(0);
