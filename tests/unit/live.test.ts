// 0.7.0 "Live": SQL chung, băm scrypt, sao lưu, quản trị, bản cập nhật app, trang tĩnh, gói deploy.
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadServerConfig } from '../../server/config.ts';
import { createApp, clientIp, handleRequest } from '../../server/index.ts';
import { hashSecret, needsRehash, verifySecret } from '../../server/pw.ts';
import { Db } from '../../server/sql.ts';
import { backupName, backupTime, isDue, listBackups, makeBackup, restoreBackup, toPrune } from '../../server/backup.ts';
import { newestSetup } from '../../server/release.ts';
import { renderDoc, PRIVACY, TERMS } from '../../server/pages.ts';
import { ensureConfig, publishBundled } from '../../server/main.ts';
import { forbiddenInDeploy } from '../../tools/deploy-server.ts';
import { resetAdminFails } from '../../server/admin.ts';

function tmp() {
  return mkdtempSync(join(tmpdir(), 'kami-live-'));
}

function appIn(dir: string, extra: Record<string, string> = {}) {
  const cfg = loadServerConfig(join(dir, 'config.txt'), { data_dir: join(dir, 'data'), ...extra });
  return createApp(cfg, { dbFile: join(dir, 'data', 'kamiaio.db') });
}

const req = (app: ReturnType<typeof appIn>, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  handleRequest(app, new Request(`http://h${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined }), '10.0.0.1');

describe('sql', () => {
  test('run / get / all / tx rollback', () => {
    const db = new Db(':memory:');
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)');
    expect(db.run('INSERT INTO t(v) VALUES(?)', ['a']).lastInsertRowid).toBe(1);
    expect(db.get<{ v: string }>('SELECT v FROM t WHERE id=?', [1])?.v).toBe('a');
    expect(db.get('SELECT v FROM t WHERE id=?', [9])).toBeNull();
    expect(() =>
      db.tx(() => {
        db.run('INSERT INTO t(v) VALUES(?)', ['b']);
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(db.all('SELECT * FROM t')).toHaveLength(1);
    db.tx(() => db.tx(() => db.run('INSERT INTO t(v) VALUES(?)', ['c'])));
    expect(db.all<{ v: string }>('SELECT v FROM t ORDER BY id').map((r) => r.v)).toEqual(['a', 'c']);
    db.close();
  });
});

describe('pw', () => {
  test('scrypt hash verifies, wrong value fails, salts differ', async () => {
    const a = await hashSecret('secret123');
    expect(a.startsWith('$scrypt$16384$8$1$')).toBe(true);
    expect(await verifySecret('secret123', a)).toBe(true);
    expect(await verifySecret('secret124', a)).toBe(false);
    expect(await hashSecret('secret123')).not.toBe(a);
    expect(needsRehash(a)).toBe(false);
  });
  test('old argon2 hashes still verify on Bun and need a rehash', async () => {
    const old = await Bun.password.hash('482916');
    expect(await verifySecret('482916', old)).toBe(true);
    expect(needsRehash(old)).toBe(true);
    expect(await verifySecret('x', 'garbage')).toBe(false);
    expect(await verifySecret('x', '$scrypt$99999999$8$1$AA==$AA==')).toBe(false);
  });
});

describe('backup', () => {
  test('names, times, pruning, due', () => {
    const t = Date.UTC(2026, 11, 12, 3, 4, 5);
    expect(backupName(t)).toBe('kamiaio-20261212-030405.db');
    expect(backupTime('kamiaio-20261212-030405.db')).toBe(t);
    expect(backupTime('../kamiaio.db')).toBeNull();
    const names = ['kamiaio-20260101-000000.db', 'kamiaio-20260103-000000.db', 'kamiaio-20260102-000000.db', 'other.txt'];
    expect(toPrune(names, 2)).toEqual(['kamiaio-20260101-000000.db']);
    expect(toPrune(names, 0)).toHaveLength(2);
    expect(isDue(null, 1, 6)).toBe(true);
    expect(isDue(0, 5 * 3600_000, 6)).toBe(false);
    expect(isDue(0, 6 * 3600_000, 6)).toBe(true);
  });

  test('make, rotate and restore a real database', async () => {
    const dir = tmp();
    let clock = Date.UTC(2026, 0, 1);
    const cfg = loadServerConfig(join(dir, 'none.txt'), { data_dir: join(dir, 'data'), backup_keep: '2' });
    const app = createApp(cfg, { dbFile: join(dir, 'data', 'kamiaio.db'), now: () => clock });
    app.db.run(`INSERT INTO users(email,username,pass_hash,pin_hash,created_at) VALUES('a@b.c','first','x','y',1)`);
    const b1 = makeBackup(app);
    clock += 1000;
    app.db.run(`INSERT INTO users(email,username,pass_hash,pin_hash,created_at) VALUES('d@b.c','second','x','y',1)`);
    makeBackup(app);
    clock += 1000;
    makeBackup(app);
    expect(listBackups(app).map((b) => b.name)).not.toContain(b1.name);
    const keepOld = listBackups(app).at(-1)!.name;
    clock += 1000;
    app.db.run(`INSERT INTO users(email,username,pass_hash,pin_hash,created_at) VALUES('e@b.c','third','x','y',1)`);
    const r = restoreBackup(app, keepOld);
    expect(r.ok).toBe(true);
    expect(app.db.get<{ n: number }>('SELECT COUNT(*) n FROM users')?.n).toBe(2);
    // bản "trước khi khôi phục" có cả 3 người
    if (r.ok) expect(restoreBackup(app, r.before).ok).toBe(true);
    expect(app.db.get<{ n: number }>('SELECT COUNT(*) n FROM users')?.n).toBe(3);
    writeFileSync(join(dir, 'data', 'backups', 'kamiaio-20990101-000000.db'), 'not a database');
    expect(restoreBackup(app, 'kamiaio-20990101-000000.db')).toEqual({ ok: false, error: 'corrupt' });
    expect(restoreBackup(app, '../kamiaio.db')).toEqual({ ok: false, error: 'bad_name' });
    app.db.close();
  });
});

describe('admin', () => {
  test('off without a long admin_key', async () => {
    const app = appIn(tmp(), { admin_key: 'short' });
    expect((await req(app, 'GET', '/admin')).status).toBe(404);
    expect((await req(app, 'GET', '/api/admin/stats', undefined, { 'x-admin-key': 'short' })).status).toBe(404);
  });
  test('key check, stats, wrong keys block', async () => {
    resetAdminFails();
    const key = 'k'.repeat(30);
    const app = appIn(tmp(), { admin_key: key });
    expect((await req(app, 'GET', '/api/admin/stats')).status).toBe(401);
    const s = await req(app, 'GET', '/api/admin/stats', undefined, { 'x-admin-key': key });
    expect(s.status).toBe(200);
    expect((await s.json()).users).toBe(0);
    for (let i = 0; i < 4; i++) await req(app, 'GET', '/api/admin/stats', undefined, { 'x-admin-key': 'nope' });
    expect((await req(app, 'GET', '/api/admin/stats', undefined, { 'x-admin-key': key })).status).toBe(429);
    resetAdminFails();
  });
  test('announcement rewrites only its own line', async () => {
    resetAdminFails();
    const dir = tmp();
    const key = 'a'.repeat(30);
    writeFileSync(join(dir, 'config.txt'), `# comment\nport = 1234\nannouncement = old\nadmin_key = ${key}\nsepay_webhook_key = keep-me\n`);
    const app = appIn(dir);
    const r = await req(app, 'POST', '/api/admin/announcement', { text: 'new\nnews' }, { 'x-admin-key': key });
    expect(r.status).toBe(200);
    expect(readFileSync(join(dir, 'config.txt'), 'utf8')).toBe(`# comment\nport = 1234\nannouncement = new news\nadmin_key = ${key}\nsepay_webhook_key = keep-me\n`);
  });
});

describe('release + pages + ip', () => {
  test('newest setup by version, not by name', () => {
    expect(newestSetup(['KamiAIO-Setup-0.9.0.exe', 'KamiAIO-Setup-0.10.0.exe', 'KamiAIO-Setup-1.0.exe', 'x.exe'])?.version).toBe('0.10.0');
    expect(newestSetup([])).toBeNull();
  });
  test('app/latest from config needs a valid sha256', async () => {
    const app = appIn(tmp(), { app_latest_version: '0.8.0', app_download_url: 'https://x.test/a.exe', app_sha256: 'abc' });
    expect(await (await req(app, 'GET', '/api/app/latest')).json()).toEqual({ version: null });
    const ok = appIn(tmp(), { app_latest_version: '0.8.0', app_download_url: 'https://x.test/a.exe', app_sha256: 'a'.repeat(64), app_size: '10' });
    expect((await (await req(ok, 'GET', '/api/app/latest')).json()).version).toBe('0.8.0');
  });
  test('docs escape html and have both languages', () => {
    const html = renderDoc({ title: '<x>', body: ['# A&B', '- one', 'p'] }, 'K', { href: '/p?lang=vi', label: 'VI' });
    expect(html).toContain('&lt;x&gt;');
    expect(html).toContain('<h2>A&amp;B</h2><ul><li>one</li></ul><p>p</p>');
    expect(PRIVACY.vi.body.length).toBe(PRIVACY.en.body.length);
    expect(TERMS.vi.body.length).toBe(TERMS.en.body.length);
  });
  test('proxy headers only trusted when configured', () => {
    const r = new Request('http://h/', { headers: { 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2, 3.3.3.3' } });
    expect(clientIp(r, '9.9.9.9', 'no')).toBe('9.9.9.9');
    expect(clientIp(r, '9.9.9.9', 'cloudflare')).toBe('1.1.1.1');
    // phần tử cuối do proxy gần nhất thêm; phần trước khách tự đặt được
    expect(clientIp(r, '9.9.9.9', 'yes')).toBe('3.3.3.3');
    // có trusted_proxies: kết nối thẳng vào cổng (không qua proxy) không được tự đặt IP
    expect(clientIp(r, '9.9.9.9', 'yes', ['10.0.0.5'])).toBe('9.9.9.9');
    expect(clientIp(r, '::ffff:10.0.0.5', 'yes', ['10.0.0.5'])).toBe('3.3.3.3');
    expect(clientIp(new Request('http://h/', { headers: { 'x-real-ip': '4.4.4.4' } }), '10.0.0.5', 'yes', ['10.0.0.5'])).toBe('4.4.4.4');
  });
});

describe('deploy', () => {
  test('first start writes config + admin key; bundled modules published once', () => {
    const dir = tmp();
    writeFileSync(join(dir, 'config.example.txt'), 'port = 8787\nadmin_key =\ndata_dir = data\n');
    expect(ensureConfig(dir)).toBe(true);
    const text = readFileSync(join(dir, 'config.txt'), 'utf8');
    expect(text).toMatch(/^admin_key = [a-f0-9]{48}$/m);
    expect(ensureConfig(dir)).toBe(false);
    expect(readFileSync(join(dir, 'config.txt'), 'utf8')).toBe(text);
    // config.txt chủ tự đặt sẵn với `admin_key =` trống và dòng dài ngay sau → vẫn phải sinh khoá
    const own = tmp();
    writeFileSync(join(own, 'config.txt'), 'admin_key =\n# a long comment line right after the empty key\nport = 1\n');
    expect(ensureConfig(own)).toBe(false);
    expect(readFileSync(join(own, 'config.txt'), 'utf8')).toMatch(/^admin_key = [a-f0-9]{48}$/m);
    mkdirSync(join(dir, 'packages'));
    writeFileSync(join(dir, 'packages', 'karaoke-0.6.0.kpkg.json'), '{}');
    writeFileSync(join(dir, 'packages', 'bad name.kpkg.json'), '{}');
    expect(publishBundled(dir, join(dir, 'data'))).toEqual(['karaoke 0.6.0']);
    expect(existsSync(join(dir, 'data', 'modules', 'karaoke', '0.6.0.kpkg.json'))).toBe(true);
    expect(publishBundled(dir, join(dir, 'data'))).toEqual([]);
  });
  test('forbidden files in the deploy zip', () => {
    for (const f of ['config.txt', 'x/config.txt', 'data/kamiaio.db', 'kamiaio.db', '.env', 'sign.pfx']) expect(forbiddenInDeploy(f)).toBe(true);
    for (const f of ['config.example.txt', 'server.mjs', 'kamiaio-core.mjs', 'packages/karaoke-0.6.0.kpkg.json']) expect(forbiddenInDeploy(f)).toBe(false);
  });
});

describe('agent update + host trust', async () => {
  const { isTrustedHostUrl } = await import('../../src/shared/hosturl.ts');
  const { checkManifest, downloadRelease, isNewer, parseLatest, runInstaller } = await import('../../agent/update.ts');
  const { recordHash } = await import('../../tools/build.ts');
  const { createHash } = await import('node:crypto');

  test('only https or this computer is trusted', () => {
    expect(isTrustedHostUrl('https://kami.example.com')).toBe(true);
    expect(isTrustedHostUrl('http://127.0.0.1:8787')).toBe(true);
    // địa chỉ http chủ ghi cứng lúc build: chỉ đúng địa chỉ đó
    const pin = 'http://matrix.pikamc.vn:26036';
    expect(isTrustedHostUrl('http://matrix.pikamc.vn:26036', pin)).toBe(true);
    expect(isTrustedHostUrl('http://matrix.pikamc.vn:26036/api/x', pin)).toBe(true);
    expect(isTrustedHostUrl('http://matrix.pikamc.vn:26037', pin)).toBe(false);
    expect(isTrustedHostUrl('http://evil.example', pin)).toBe(false);
    expect(isTrustedHostUrl('http://u:p@matrix.pikamc.vn:26036', pin)).toBe(false);
    expect(isTrustedHostUrl('http://matrix.pikamc.vn:26036', 'https://matrix.pikamc.vn:26036')).toBe(false);
    expect(isTrustedHostUrl('http://localhost:1')).toBe(true);
    expect(isTrustedHostUrl('http://kami.example.com')).toBe(false);
    expect(isTrustedHostUrl('http://127.0.0.1.evil.com')).toBe(false);
    expect(isTrustedHostUrl('https://user:pw@kami.example.com')).toBe(false);
    expect(isTrustedHostUrl('embedded')).toBe(false);
    expect(isTrustedHostUrl('ftp://x')).toBe(false);
  });

  test('parseLatest rejects anything odd', () => {
    const good = { version: '0.8.0', notes: 'n', url: 'https://k.test/KamiAIO-Setup-0.8.0.exe', sha256: 'a'.repeat(64), size: 10 };
    expect(parseLatest(good)?.version).toBe('0.8.0');
    expect(parseLatest({ ...good, url: 'http://k.test/x.exe' })).toBeNull();
    expect(parseLatest({ ...good, sha256: 'xyz' })).toBeNull();
    expect(parseLatest({ ...good, version: '1.0' })).toBeNull();
    expect(parseLatest({ ...good, size: -1 })).toBeNull();
    expect(parseLatest({ version: null })).toBeNull();
    expect(isNewer('0.10.0', '0.9.9')).toBe(true);
    expect(isNewer('0.7.0', '0.7.0')).toBe(false);
  });

  test('download checks sha256 and size, keeps nothing on mismatch', async () => {
    const dir = tmp();
    const data = Buffer.from('MZ'.repeat(5000));
    const sha = createHash('sha256').update(data).digest('hex');
    const fakeFetch = (async () => new Response(data)) as unknown as typeof fetch;
    const rel = { version: '0.8.0', notes: '', url: 'https://k.test/s.exe', sha256: sha, size: data.length };
    const seen: number[] = [];
    const file = await downloadRelease(rel, dir, (p) => seen.push(p), fakeFetch);
    expect(readFileSync(file).equals(data)).toBe(true);
    expect(seen.at(-1)).toBe(1);
    // đã có đúng file → không tải lại
    let called = false;
    await downloadRelease(rel, dir, () => {}, (async () => ((called = true), new Response(data))) as unknown as typeof fetch);
    expect(called).toBe(false);
    const bad = { ...rel, version: '0.8.1', sha256: 'b'.repeat(64) };
    expect(downloadRelease(bad, dir, () => {}, fakeFetch)).rejects.toThrow('err.updateHash');
    await Bun.sleep(50);
    expect(existsSync(join(dir, 'KamiAIO-Setup-0.8.1.exe'))).toBe(false);
    expect(existsSync(join(dir, 'KamiAIO-Setup-0.8.1.exe.part'))).toBe(false);
    expect(downloadRelease({ ...rel, url: 'http://k.test/s.exe' }, dir, () => {}, fakeFetch)).rejects.toThrow('err.updateInsecure');
    // file bị sửa sau khi tải → không chạy, bị xoá
    writeFileSync(file, 'tampered');
    expect(runInstaller(file, sha)).rejects.toThrow('err.updateHash');
  });

  test('http host pinned at build: update allowed only when sha256 matches the HTTPS release list', async () => {
    const pin = 'http://matrix.pikamc.vn:26036';
    const rel = { version: '0.8.3', notes: '', url: `${pin}/download/KamiAIO-Setup-0.8.3.exe`, sha256: 'c'.repeat(64), size: 123 };
    expect(parseLatest(rel)).toBeNull();
    expect(parseLatest(rel, pin)?.url).toBe(rel.url);
    expect(parseLatest({ ...rel, url: 'http://evil.example/x.exe' }, pin)).toBeNull();
    const list = (releases: unknown, url = 'https://raw.example/release-hashes.json') =>
      (async () => Object.defineProperty(new Response(JSON.stringify({ releases })), 'url', { value: url })) as unknown as typeof fetch;
    const M = 'https://raw.example/release-hashes.json';
    expect(await checkManifest(rel, M, list({ '0.8.3': { sha256: 'c'.repeat(64), size: 123 } }))).toBe(true);
    expect(await checkManifest(rel, M, list({ '0.8.3': { sha256: 'd'.repeat(64), size: 123 } }))).toBe(false);
    expect(await checkManifest(rel, M, list({ '0.8.3': { sha256: 'c'.repeat(64), size: 999 } }))).toBe(false);
    expect(await checkManifest(rel, M, list({}))).toBe(false);
    expect(await checkManifest(rel, '', list({ '0.8.3': { sha256: 'c'.repeat(64) } }))).toBe(false);
    expect(await checkManifest(rel, 'http://raw.example/x.json', list({ '0.8.3': { sha256: 'c'.repeat(64) } }))).toBe(false);
    // chuyển hướng sang http → không tin
    expect(await checkManifest(rel, M, list({ '0.8.3': { sha256: 'c'.repeat(64), size: 123 } }, 'http://raw.example/x'))).toBe(false);
    expect(await checkManifest(rel, M, (async () => { throw new Error('offline'); }) as unknown as typeof fetch)).toBe(false);
    // tải qua https thì không cần danh sách
    expect(await checkManifest({ ...rel, url: 'https://k.test/s.exe' }, '', list({}))).toBe(true);
    // tải từ địa chỉ http đã ghi cứng
    const dir = tmp();
    const data = Buffer.from('MZ'.repeat(100));
    const sha = createHash('sha256').update(data).digest('hex');
    const f = await downloadRelease({ ...rel, sha256: sha, size: data.length }, dir, () => {}, (async () => new Response(data)) as unknown as typeof fetch, pin);
    expect(readFileSync(f).equals(data)).toBe(true);
    // build ghi danh sách
    const setup = join(dir, 'setup.exe');
    writeFileSync(setup, data);
    const hf = join(dir, 'release-hashes.json');
    recordHash(setup, hf, '0.8.3');
    recordHash(setup, hf, '0.8.4');
    const m = JSON.parse(readFileSync(hf, 'utf8'));
    expect(m.releases['0.8.3']).toEqual({ sha256: sha, size: data.length });
    expect(Object.keys(m.releases)).toEqual(['0.8.4', '0.8.3']);
  });
});

describe('signing (owner key only)', () => {
  const { planSigning, signCommand, DEFAULT_TIMESTAMP } = require('../../tools/sign.ts') as typeof import('../../tools/sign.ts');
  const has = (bins: string[]) => (b: string) => (bins.includes(b) ? `/usr/bin/${b}` : null);
  test('no key → unsigned with a clear reason', () => {
    expect(planSigning({}, has(['osslsigncode'])).ok).toBe(false);
    expect(planSigning({}, has(['osslsigncode'])).reason).toContain('KAMI_SIGN_PFX');
    expect(planSigning({ KAMI_SIGN_PFX: '/nope.pfx', KAMI_SIGN_PASS: 'x' }, has(['osslsigncode']), () => false).reason).toContain('not found');
    expect(planSigning({ KAMI_SIGN_PFX: '/k.pfx' }, has(['osslsigncode']), () => true).reason).toContain('PASS');
    expect(planSigning({ KAMI_SIGN_PFX: '/k.pfx', KAMI_SIGN_PASS: 'x' }, has([]), () => true).reason).toContain('osslsigncode');
  });
  test('osslsigncode reads the password from a file, never argv', () => {
    const plan = planSigning({ KAMI_SIGN_PFX: '/k.pfx', KAMI_SIGN_PASS: 'hunter2' }, has(['osslsigncode']), () => true);
    expect(plan.ok).toBe(true);
    expect(plan.timestamp).toBe(DEFAULT_TIMESTAMP);
    const cmd = signCommand(plan, '/tmp/p', 'a.exe', 'b.exe');
    expect(cmd.join(' ')).not.toContain('hunter2');
    expect(cmd).toContain('-readpass');
    expect(cmd.slice(-4)).toEqual(['-in', 'a.exe', '-out', 'b.exe']);
    const noTs = planSigning({ KAMI_SIGN_PFX: '/k.pfx', KAMI_SIGN_PASS_FILE: '/p', KAMI_SIGN_TIMESTAMP: 'none' }, has(['osslsigncode']), () => true);
    expect(signCommand(noTs, '/p', 'a', 'b')).not.toContain('-t');
  });
});
