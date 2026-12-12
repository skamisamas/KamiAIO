// E2E trang quản trị máy chủ (0.7.0): host thử với admin_key ngẫu nhiên, 2 tài khoản; Playwright đăng nhập bằng khoá,
// tìm người dùng, cấp module, sao lưu. 0.8.0: 3 tài khoản đăng nhập cùng IP (ip_abuse_action = ban) → IP bị chặn + khoá;
// admin gỡ khoá, bỏ chặn IP, cấp gói tay. Ảnh: tests/e2e/out/88-admin-login.png, 89-admin.png, 98-admin-abuse.png. 0.8.2: trả lời tin hỗ trợ → 99-admin-support.png.
// Chạy: bun tests/e2e/admin.ts
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
const ROOT = join(import.meta.dir, '..', '..');
const { loadServerConfig } = await import(join(ROOT, 'server/config.ts'));
const { createApp, startServer } = await import(join(ROOT, 'server/index.ts'));
const dir = mkdtempSync(join(tmpdir(), 'kami-admin-'));
const key = randomBytes(24).toString('hex');
writeFileSync(join(dir, 'config.txt'), `data_dir = ${join(dir, 'data')}\nadmin_key = ${key}\nannouncement = \nmax_accounts_per_ip = 10\nmax_logins_per_ip = 2\nip_abuse_action = ban\n`);
const cfg = loadServerConfig(join(dir, 'config.txt'));
const app = createApp(cfg);
const srv = await startServer(app, 0, '127.0.0.1');
// 0.8.2: một tin hỗ trợ từ người chưa đăng nhập
const { addSupport } = await import(join(ROOT, 'server/support.ts'));
addSupport(app, { userId: null, email: 'help@example.com', topic: 'payment', body: 'I paid for 1 month but the plan is not on yet.', orderCode: 'KAMI7Q2X', ip: '10.1.1.1' });
const base = `http://127.0.0.1:${srv.port}`;
const users = [['kami_demo', 'demo@example.com'], ['beat_maker', 'beats@example.com'], ['loop_fan', 'loops@example.com']];
for (const [u, e] of users) {
  await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: e, username: u, password: 'demo1234', pin: '258014' }) });
}
// 3 tài khoản khác nhau đăng nhập từ cùng IP → lần thứ 3 bị từ chối, IP bị chặn, cả 3 bị khoá
const logins: number[] = [];
for (const [u] of users) {
  logins.push((await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: u, password: 'demo1234' }) })).status);
}
const { chromium } = require('playwright');
const b = await chromium.launch();
mkdirSync(join(ROOT, 'tests', 'e2e', 'out'), { recursive: true });
const pg = await b.newPage({ viewport: { width: 1366, height: 800 }, deviceScaleFactor: 1 });
await pg.goto(`${base}/admin`);
await pg.screenshot({ path: `${join(ROOT, 'tests', 'e2e', 'out')}/88-admin-login.png` });
await pg.fill('#key', key);
await pg.click('#go');
await pg.waitForSelector('#main:not([hidden])');
await pg.click('#search');
await pg.fill('#gUser', 'beat_maker'); await pg.fill('#gMod', 'audio-tools'); await pg.click('#grant');
await pg.click('#backup');
await pg.waitForTimeout(800);
await pg.screenshot({ path: `${join(ROOT, 'tests', 'e2e', 'out')}/89-admin.png`, fullPage: true });
const msg = await pg.textContent('#err');
const cls = await pg.getAttribute('#err', 'class');
const rows = await pg.locator('#users tr').count();
const owned = await pg.textContent('#users');
// 0.8.0: chống lạm dụng
const bansBefore = await pg.locator('#bans tr').count();
const blockedBefore = await pg.locator('#blacklist tr').count();
await pg.locator('#bans tr', { hasText: 'kami_demo' }).locator('button').click();
await pg.waitForTimeout(400);
await pg.locator('#blacklist tr', { hasText: '127.0.0.1' }).locator('button').click();
await pg.waitForTimeout(400);
await pg.fill('#pUser', 'kami_demo'); await pg.fill('#pDays', '30'); await pg.click('#planGive');
await pg.waitForTimeout(500);
await pg.locator('h2', { hasText: 'Chống lạm dụng' }).scrollIntoViewIfNeeded();
await pg.screenshot({ path: `${join(ROOT, 'tests', 'e2e', 'out')}/98-admin-abuse.png`, fullPage: true });
const bansAfter = await pg.locator('#bans tr').count();
const blockedAfter = await pg.locator('#blacklist tr').count();
const usersText = await pg.textContent('#users');
const relog = (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: 'kami_demo', password: 'demo1234' }) })).status;
const abuseOk = logins.join() === '200,200,403' && bansBefore === 4 && blockedBefore === 2 && bansAfter === 3 && blockedAfter === 1 && /bandlab →/.test(usersText ?? '') && relog === 200;
if (!abuseOk) console.log('abuse part:', { logins, bansBefore, blockedBefore, bansAfter, blockedAfter, relog });
// 0.8.2: trả lời tin hỗ trợ
const supBefore = await pg.locator('#support tr', { hasText: 'help@example.com' }).count();
await pg.locator('#support tr', { hasText: 'help@example.com' }).locator('textarea').fill('Plan turned on, sorry for the wait.');
await pg.locator('h2', { hasText: 'Hỗ trợ' }).scrollIntoViewIfNeeded();
await pg.screenshot({ path: `${join(ROOT, 'tests', 'e2e', 'out')}/99-admin-support.png` });
await pg.locator('#support tr', { hasText: 'help@example.com' }).locator('button').click();
await pg.waitForTimeout(500);
const supAfter = await pg.locator('#support tr', { hasText: 'help@example.com' }).count();
const replied = app.db.get(`SELECT status, reply FROM support_msgs`);
const supOk = supBefore === 1 && supAfter === 0 && replied?.status === 'done' && /Plan turned on/.test(replied?.reply ?? '');
if (!supOk) console.log('support part:', { supBefore, supAfter, replied });
const ok = supOk && abuseOk && /audio-tools/.test(owned ?? '') && rows === 4 && /Đã sao lưu|Đã cập nhật gói/.test(msg ?? '') && cls === 'ok';
console.log(ok ? 'admin e2e ok' : `admin e2e failed: ${msg} ${cls} rows=${rows}`);
await b.close(); srv.stop(); rmSync(dir, { recursive: true, force: true }); process.exit(ok ? 0 : 1);
