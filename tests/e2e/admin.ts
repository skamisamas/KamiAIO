// E2E trang quản trị máy chủ (0.7.0): host thử với admin_key ngẫu nhiên, 2 tài khoản; Playwright đăng nhập bằng khoá,
// tìm người dùng, cấp module, sao lưu. Ảnh: tests/e2e/out/88-admin-login.png, 89-admin.png. Chạy: bun tests/e2e/admin.ts
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
const ROOT = join(import.meta.dir, '..', '..');
const { loadServerConfig } = await import(join(ROOT, 'server/config.ts'));
const { createApp, startServer } = await import(join(ROOT, 'server/index.ts'));
const dir = mkdtempSync(join(tmpdir(), 'kami-admin-'));
const key = randomBytes(24).toString('hex');
writeFileSync(join(dir, 'config.txt'), `data_dir = ${join(dir, 'data')}\nadmin_key = ${key}\nannouncement = \n`);
const cfg = loadServerConfig(join(dir, 'config.txt'));
const srv = await startServer(createApp(cfg), 0, '127.0.0.1');
const base = `http://127.0.0.1:${srv.port}`;
for (const [u, e] of [['kami_demo', 'demo@example.com'], ['beat_maker', 'beats@example.com']]) {
  await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: e, username: u, password: 'demo1234', pin: '258014' }) });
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
const ok = cls === 'ok' && /Đã sao lưu/.test(msg ?? '') && rows === 3 && /audio-tools/.test(owned ?? '');
console.log(ok ? 'admin e2e ok' : `admin e2e failed: ${msg} ${cls} rows=${rows}`);
await b.close(); srv.stop(); rmSync(dir, { recursive: true, force: true }); process.exit(ok ? 0 : 1);
