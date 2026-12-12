// E2E máy chủ thật (0.7.0): build gói deploy PikaMC → giải nén vào thư mục tạm → chạy `node server.mjs` (Node, không Bun)
// với SERVER_PORT như Pterodactyl → đăng ký, PIN, kho module, tải gói, bản cập nhật app, /privacy, trang quản trị
// (thống kê, cấp / thu hồi, sao lưu, khôi phục, thông báo, chặn khoá sai), lệnh --backup / --restore, lệnh "stop".
// Chạy: bun tests/e2e/server-node.ts [--no-build]
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { VERSION } from '../../src/shared/app-version.ts';
import { setConfigLine } from '../../src/shared/configtxt.ts';

const ROOT = join(import.meta.dir, '..', '..');
const problems: string[] = [];
const check = (ok: unknown, what: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

if (!process.argv.includes('--no-build')) {
  const b = Bun.spawnSync(['bun', join(ROOT, 'tools', 'deploy-server.ts')], { stdout: 'inherit', stderr: 'inherit' });
  if (b.exitCode !== 0) throw new Error('deploy build failed');
}
const zip = join(ROOT, 'release', `kamiaio-server-${VERSION}.zip`);
const names = Bun.spawnSync(['unzip', '-Z1', zip]).stdout.toString().split('\n').filter(Boolean);
check(!names.some((n) => /(^|\/)config\.txt$|(^|\/)data\//.test(n)), 'zip has no config.txt / data/');
check(names.filter((n) => /config/i.test(n)).every((n) => n.endsWith('.example.txt')), 'only *.example.txt config in zip');

const dir = mkdtempSync(join(tmpdir(), 'kami-srv-'));
Bun.spawnSync(['unzip', '-q', zip, '-d', dir]);
const node = (args: string[], env: Record<string, string> = {}) =>
  Bun.spawnSync(['node', 'server.mjs', ...args], { cwd: dir, env: { ...process.env, ...env }, stdout: 'pipe', stderr: 'pipe' });

// lần chạy đầu (--check) tạo config.txt + admin_key
const first = node(['--check']);
const cfgFile = join(dir, 'config.txt');
check(first.exitCode === 0 && existsSync(cfgFile), 'first start creates config.txt');
const out1 = first.stdout.toString() + first.stderr.toString();
let cfgText = readFileSync(cfgFile, 'utf8');
const adminKey = cfgText.match(/^admin_key\s*=\s*(\S+)$/m)?.[1] ?? '';
check(adminKey.length >= 24, 'random admin_key written to config.txt');
check(!out1.includes(adminKey), 'admin_key is never printed to the console');
check(!/ExperimentalWarning/.test(out1), 'no SQLite experimental warning on the console');

const port = 20000 + Math.floor(Math.random() * 20000);
const base = `http://127.0.0.1:${port}`;
cfgText = setConfigLine(cfgText, 'public_url', base);
cfgText = setConfigLine(cfgText, 'module.tempo-key.price', '49000');
// bài này tạo 3 tài khoản từ cùng 127.0.0.1 (app, web, sau sao lưu)
cfgText = setConfigLine(cfgText, 'max_accounts_per_ip', '5');
writeFileSync(cfgFile, cfgText);
// bản cài giả để kiểm /api/app/latest + /download
const rel = join(dir, 'data', 'releases');
mkdirSync(rel, { recursive: true });
const fake = Buffer.from('MZ fake installer for the server test '.repeat(5000));
writeFileSync(join(rel, 'KamiAIO-Setup-9.9.9.exe'), fake);
writeFileSync(join(rel, 'KamiAIO-Setup-9.9.8.exe'), Buffer.from('old'));
writeFileSync(join(rel, '9.9.9.txt'), 'Faster karaoke.\nNew tools.');

const proc = Bun.spawn(['node', 'server.mjs'], { cwd: dir, env: { ...process.env, SERVER_PORT: String(port) }, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' });
let log = '';
(async () => {
  for await (const ch of proc.stdout) log += new TextDecoder().decode(ch);
})();
(async () => {
  for await (const ch of proc.stderr) log += new TextDecoder().decode(ch);
})();
for (let i = 0; i < 100 && !log.includes('listening on'); i++) await Bun.sleep(100);
check(log.includes(`listening on 0.0.0.0:${port}`), 'node server.mjs listens on 0.0.0.0:$SERVER_PORT');
check(log.includes('sqlite node:sqlite'), 'runs on node:sqlite');

async function api(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-app-version': VERSION, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: r.status, data, headers: r.headers };
}

try {
  const h = await api('GET', '/api/health');
  check(h.status === 200 && h.data.version === VERSION, 'health');
  const reg = await api('POST', '/api/auth/register', { email: 'node@kami.test', username: 'node_user', password: 'secret123', pin: '482916' });
  check(reg.status === 201 && /^[a-f0-9]{64}$/.test(reg.data.token), 'register');
  const login = await api('POST', '/api/auth/login', { login: 'node_user', password: 'secret123' });
  check(login.status === 200, 'login');
  const auth = { authorization: `Bearer ${login.data.token}` };
  check((await api('POST', '/api/auth/pin', { pin: '000111' }, auth)).status === 401, 'wrong PIN refused');
  check((await api('POST', '/api/auth/pin', { pin: '482916' }, auth)).status === 200, 'PIN unlocks');
  const cat = await api('GET', '/api/catalog', undefined, auth);
  const mods = (cat.data.modules ?? []) as { id: string; price: number; owned: boolean }[];
  check(mods.length === 7, `catalog lists the 7 bundled modules (${mods.length})`);
  check(mods.find((m) => m.id === 'tempo-key')?.price === 49000, 'price comes from config.txt');
  const pkg = await fetch(`${base}/api/modules/karaoke/package`, { headers: auth });
  const pkgBody = Buffer.from(await pkg.arrayBuffer());
  check(pkg.status === 200 && createHash('sha256').update(pkgBody).digest('hex') === pkg.headers.get('x-sha256'), 'module package download + sha256 header');
  check((await api('GET', '/api/modules/tempo-key/package', undefined, auth)).status === 402, 'paid module needs a purchase');

  const latest = await api('GET', '/api/app/latest');
  check(latest.data.version === '9.9.9' && latest.data.notes.includes('Faster'), 'app/latest picks the newest setup + notes');
  check(latest.data.sha256 === createHash('sha256').update(fake).digest('hex') && latest.data.size === fake.length, 'app/latest sha256 + size');
  const dl = await fetch(latest.data.url);
  const dlBody = Buffer.from(await dl.arrayBuffer());
  check(dl.status === 200 && dlBody.equals(fake), 'download streams the installer');
  check((await fetch(`${base}/download/..%2Fconfig.txt`)).status === 404, 'download refuses other files');

  const priv = await fetch(`${base}/privacy?lang=vi`);
  check(priv.status === 200 && (await priv.text()).includes('Quyền riêng tư'), '/privacy (vi)');
  check((await (await fetch(`${base}/terms`, { headers: { 'accept-language': 'en-US' } })).text()).includes('Terms of use'), '/terms (en)');

  // ---- trang web 0.8.1 (bundle Node đọc site/ + CAP-NHAT.txt cạnh server.mjs) ----
  check(names.includes('site/site.css') && names.includes('CAP-NHAT.txt') && !names.some((n) => n.startsWith('site/lang/')), 'zip has site/ + CAP-NHAT.txt (texts are bundled)');
  const home = await fetch(`${base}/?lang=vi`);
  const homeHtml = await home.text();
  check(home.status === 200 && homeHtml.includes('Bộ công cụ làm nhạc trên BandLab') && homeHtml.includes('Audio Tools'), 'home page (vi) with the tool list');
  check((home.headers.get('content-security-policy') ?? '').includes("default-src 'self'") && home.headers.get('x-frame-options') === 'DENY', 'home page security headers');
  const css = await fetch(`${base}/site/site.css`);
  check(css.status === 200 && (css.headers.get('content-type') ?? '').includes('text/css'), 'site.css served from site/');
  check((await fetch(`${base}/site/img/shot-home.webp`)).status === 200, 'screenshot served');
  const dlPage = await (await fetch(`${base}/download`)).text();
  check(dlPage.includes('9.9.9') && dlPage.includes(createHash('sha256').update(fake).digest('hex')), '/download lists the setup with sha256');
  check((await (await fetch(`${base}/changelog`)).text()).includes(`${VERSION}`), '/changelog built from CAP-NHAT.txt');
  // đăng ký trên web: lấy cookie CSRF rồi gửi form
  const regPage = await fetch(`${base}/register`);
  const csrf = regPage.headers.getSetCookie().find((c) => c.startsWith('kami_csrf='))!.split(';')[0]!;
  const webReg = await fetch(`${base}/register`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: csrf, origin: base },
    body: new URLSearchParams({ csrf: csrf.split('=')[1]!, email: 'web@kami.test', username: 'web_user', password: 'secret123', password2: 'secret123', pin: '482916' }).toString(),
  });
  const webCookie = webReg.headers.getSetCookie().find((c) => c.startsWith('kami_web='));
  check(webReg.status === 303 && /HttpOnly/.test(webCookie ?? '') && /SameSite=Lax/.test(webCookie ?? ''), 'web sign-up sets an HttpOnly session cookie');
  const accHtml = await (await fetch(`${base}/account`, { headers: { cookie: webCookie!.split(';')[0]! } })).text();
  check(accHtml.includes('web_user'), '/account shows the signed-in user');
  const forged = await fetch(`${base}/register`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: csrf, origin: 'https://evil.example' },
    body: new URLSearchParams({ csrf: csrf.split('=')[1]!, email: 'evil@kami.test', username: 'evil_user', password: 'secret123', password2: 'secret123', pin: '482916' }).toString(),
  });
  check(forged.status === 403, 'form posted from another site is refused');

  // ---- quản trị ----
  const page = await fetch(`${base}/admin`);
  check(page.status === 200 && (page.headers.get('content-security-policy') ?? '').includes("frame-ancestors 'none'"), 'admin page served with CSP');
  const A = { 'x-admin-key': adminKey };
  const stats = await api('GET', '/api/admin/stats', undefined, A);
  check(stats.status === 200 && stats.data.users === 2 && stats.data.release?.version === '9.9.9', 'admin stats');
  check((await api('POST', '/api/admin/user/grant', { username: 'node_user', moduleId: 'tempo-key' }, A)).data.owned?.includes('tempo-key'), 'admin grants a module');
  check((await api('GET', '/api/modules/tempo-key/package', undefined, auth)).status === 200, 'granted module downloads');
  check(!(await api('POST', '/api/admin/user/revoke', { username: 'node_user', moduleId: 'tempo-key' }, A)).data.owned?.includes('tempo-key'), 'admin revokes a module');
  const users = await api('GET', '/api/admin/users?q=node', undefined, A);
  check(users.data.users?.[0]?.username === 'node_user' && !('pass_hash' in users.data.users[0]), 'admin user search (no hashes)');

  const bk = await api('POST', '/api/admin/backup', undefined, A);
  check(bk.status === 200 && /^kamiaio-\d{8}-\d{6}\.db$/.test(bk.data.backup?.name), 'backup now');
  await api('POST', '/api/auth/register', { email: 'later@kami.test', username: 'later_user', password: 'secret123', pin: '482916' });
  check((await api('GET', '/api/admin/stats', undefined, A)).data.users === 3, 'third user registered after the backup');
  const rs = await api('POST', '/api/admin/restore', { name: bk.data.backup.name }, A);
  check(rs.status === 200 && rs.data.before, 'restore from the admin page');
  check((await api('GET', '/api/admin/stats', undefined, A)).data.users === 2, 'restore brought the database back');
  check((await api('POST', '/api/auth/login', { login: 'node_user', password: 'secret123' })).status === 200, 'login still works after restore');
  check((await api('POST', '/api/admin/restore', { name: '../config.txt' }, A)).status === 400, 'restore refuses odd names');

  const ann = await api('POST', '/api/admin/announcement', { text: 'Bảo trì lúc 22:00\nhôm nay' }, A);
  check(ann.status === 200, 'announcement saved');
  const after = readFileSync(cfgFile, 'utf8');
  check(/^announcement = Bảo trì lúc 22:00 hôm nay$/m.test(after) && after.includes(`admin_key = ${adminKey}`), 'announcement changes only its line in config.txt');
  check((await api('GET', '/api/app-config')).data.announcement === 'Bảo trì lúc 22:00 hôm nay', 'apps see the new announcement');

  for (let i = 0; i < 5; i++) await api('GET', '/api/admin/stats', undefined, { 'x-admin-key': 'wrong-key-wrong-key-wrong' });
  check((await api('GET', '/api/admin/stats', undefined, A)).status === 429, '5 wrong admin keys block that IP');
  check(!log.includes(adminKey), 'admin_key never appears in the server log');

  // dừng bằng lệnh "stop" (như nút Stop của Pterodactyl)
  proc.stdin.write('stop\n');
  proc.stdin.end();
  const code = await Promise.race([proc.exited, Bun.sleep(5000).then(() => -1)]);
  check(code === 0, '"stop" command stops the server');

  const cli = node(['--backup']);
  check(cli.exitCode === 0 && cli.stdout.toString().includes('backup written'), 'node server.mjs --backup');
  const files = readdirSync(join(dir, 'data', 'backups')).sort();
  const cliRestore = node(['--restore', files[0]!]);
  check(cliRestore.exitCode === 0 && cliRestore.stdout.toString().includes('restored'), 'node server.mjs --restore <file>');
  check(node(['--restore', 'nope.db']).exitCode === 1, '--restore with a bad name fails');
} catch (e) {
  problems.push(String(e));
  console.error(e);
} finally {
  proc.kill();
  rmSync(dir, { recursive: true, force: true });
}

if (problems.length) {
  console.error(`\nserver e2e FAILED:\n- ${problems.join('\n- ')}\n--- server log ---\n${log.replaceAll(adminKey, '<admin_key>')}`);
  process.exit(1);
}
console.log('server e2e ok');
