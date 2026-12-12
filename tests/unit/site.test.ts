// 0.8.1 "Home": trang web công khai, phiên cookie, CSRF, header bảo mật.
import { beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadServerConfig } from '../../server/config.ts';
import { MIGRATIONS, openDb } from '../../server/db.ts';
import { createApp, handleRequest } from '../../server/index.ts';
import type { App } from '../../server/http.ts';
import { changelogHtml, esc, parseCookies, sameOrigin } from '../../server/site.ts';
import { addSupport, purgeSupport, SUPPORT_MAX_BODY, SUPPORT_PER_IP_DAY } from '../../server/support.ts';
import { blockIp } from '../../server/modules/abuse.ts';
import { joinReleaseParts } from '../../server/release.ts';
import siteEn from '../../server/site/lang/en.json';
import siteVi from '../../server/site/lang/vi.json';
import { VERSION } from '../../src/shared/app-version.ts';
import { sha256Hex } from '../../server/http.ts';
import { Db } from '../../server/sql.ts';

const ORIGIN = 'https://kami.test';
let app: App;
let clock = 1_800_000_000_000;

function makeApp(over: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kami-site-'));
  mkdirSync(join(dir, 'modules', 'audio-tools'), { recursive: true });
  const lang = { audioTools: { name: 'Audio Tools', description: 'Quick fixes' } };
  const langVi = { audioTools: { name: 'Công cụ âm thanh', description: 'Sửa nhanh' } };
  writeFileSync(
    join(dir, 'modules', 'audio-tools', '0.6.0.kpkg.json'),
    JSON.stringify({
      manifest: { id: 'audio-tools', version: '0.6.0', name: 'audioTools.name', description: 'audioTools.description', icon: 'wave', entry: 'main.gd', minApp: '0.1.0', menu: [], plan: 'bandlab' },
      files: { 'main.gd': btoa('extends RefCounted'), 'lang/en.json': Buffer.from(JSON.stringify(lang)).toString('base64'), 'lang/vi.json': Buffer.from(JSON.stringify(langVi)).toString('base64') },
    }),
  );
  const cfg = loadServerConfig('/nonexistent/config.txt', {
    data_dir: dir,
    public_url: ORIGIN,
    rate_limit_count: '1000',
    auth_limit_per_min: '1000',
    session_days: '365',
    ...over,
  });
  cfg.dataDir = dir;
  return createApp(cfg, { dbFile: ':memory:', now: () => clock });
}

interface Browser {
  jar: Record<string, string>;
}

function jarHeader(b: Browser): string {
  return Object.entries(b.jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function absorb(b: Browser, res: Response): string[] {
  const set = res.headers.getSetCookie();
  for (const s of set) {
    const [kv] = s.split(';');
    const i = kv!.indexOf('=');
    const k = kv!.slice(0, i);
    const v = kv!.slice(i + 1);
    if (/Max-Age=0/.test(s)) delete b.jar[k];
    else b.jar[k] = v;
  }
  return set;
}

async function get(b: Browser, path: string, headers: Record<string, string> = {}) {
  const res = await handleRequest(app, new Request(`${ORIGIN}${path}`, { headers: { cookie: jarHeader(b), accept: 'text/html', ...headers } }), '10.2.2.2');
  const set = absorb(b, res);
  return { res, text: await res.text(), set };
}

async function post(b: Browser, path: string, form: Record<string, string>, headers: Record<string, string> = {}, ip = '10.2.2.2') {
  const body = new URLSearchParams({ csrf: b.jar.kami_csrf ?? '', ...form }).toString();
  const res = await handleRequest(
    app,
    new Request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { cookie: jarHeader(b), 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN, ...headers },
      body,
    }),
    ip,
  );
  const set = absorb(b, res);
  return { res, text: await res.text(), set };
}

async function signUp(b: Browser, name = 'webuser', email = 'web@example.com') {
  await get(b, '/register');
  return post(b, '/register', { email, username: name, password: 'demo1234', password2: 'demo1234', pin: '258014' });
}

function keys(o: unknown, pre = ''): string[] {
  if (Array.isArray(o) || typeof o !== 'object' || o === null) return [pre];
  return Object.entries(o).flatMap(([k, v]) => keys(v, pre ? `${pre}.${k}` : k));
}

beforeEach(() => {
  clock = 1_800_000_000_000;
  app = makeApp();
});

describe('site pages', () => {
  test('en and vi have the same keys', () => {
    expect(keys(siteVi).sort()).toEqual(keys(siteEn).sort());
  });

  test('home: html, security headers, tools from the catalog, plans, language from cookie / query', async () => {
    const b: Browser = { jar: {} };
    const { res, text } = await get(b, '/');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBeTruthy();
    expect(text).not.toContain('<script');
    expect(text).not.toContain('style=');
    expect(text).not.toMatch(/github|source code/i);
    expect(text).toContain('Audio Tools');
    expect(text).toContain('20.000đ');
    expect(text).toContain('not affiliated');
    // ?lang=vi đặt cookie, lần sau không cần
    await get(b, '/?lang=vi');
    expect(b.jar.kami_lang).toBe('vi');
    const vi = await get(b, '/');
    expect(vi.text).toContain('lang="vi"');
    expect(vi.text).toContain('Công cụ âm thanh');
    expect(vi.text).toContain('Sắp có bản tải');
  });

  test('download lists releases with sha256, or says coming soon', async () => {
    const b: Browser = { jar: {} };
    expect((await get(b, '/download')).text).toContain('Download coming soon');
    const dir = join(app.cfg.dataDir, 'releases');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'KamiAIO-Setup-0.8.0.exe'), 'old');
    writeFileSync(join(dir, 'KamiAIO-Setup-0.8.1.exe'), 'new build');
    const { text } = await get(b, '/download');
    expect(text).toContain('Latest version: 0.8.1');
    expect(text).toContain(sha256Hex('new build'));
    expect(text).toContain(sha256Hex('old'));
    expect(text).toContain('href="/download/KamiAIO-Setup-0.8.1.exe"');
    expect(text).toContain('SmartScreen');
  });

  test('changelog is built from CAP-NHAT.txt', () => {
    const html = changelogHtml('KamiAIO — những gì mới\r\n\r\n## 0.8.1 — Home (2026-12-12)\r\n- A <b>site</b>\r\n- Two\r\n\r\n## 0.8.0 — Membership\r\n- Plans\r\n');
    expect(html).toBe('<h2>0.8.1 — Home (2026-12-12)</h2><ul><li>A &lt;b&gt;site&lt;/b&gt;</li><li>Two</li></ul><h2>0.8.0 — Membership</h2><ul><li>Plans</li></ul>');
  });

  test('static files: only safe names, never config or data', async () => {
    const b: Browser = { jar: {} };
    const css = await get(b, '/site/site.css');
    expect(css.res.status).toBe(200);
    expect(css.res.headers.get('content-type')).toContain('text/css');
    expect((await get(b, '/site/img/logo-wide.png')).res.headers.get('content-type')).toBe('image/png');
    for (const p of ['/site/../config.txt', '/site/%2e%2e/server/config.ts', '/site/img/../../site.ts', '/site/lang/en.json', '/site/.env']) {
      const r = await handleRequest(app, new Request(`${ORIGIN}${p}`), '10.2.2.2');
      expect(r.status).toBe(404);
    }
  });

  test('unknown pages: html 404 for browsers, json 404 for the API', async () => {
    const b: Browser = { jar: {} };
    const page = await get(b, '/nope');
    expect(page.res.status).toBe(404);
    expect(page.text).toContain('Page not found');
    const api = await handleRequest(app, new Request(`${ORIGIN}/api/nope`, { headers: { accept: 'text/html' } }), '10.2.2.2');
    expect(api.status).toBe(404);
    expect((await api.json()).error).toBe('not_found');
  });

  test('site_enabled = no turns the pages off', async () => {
    app = makeApp({ site_enabled: 'no' });
    const r = await handleRequest(app, new Request(`${ORIGIN}/`), '10.2.2.2');
    expect(r.status).toBe(404);
  });

  test('esc escapes html', () => {
    expect(esc(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  });
});

describe('web accounts', () => {
  test('sign up: cookie is HttpOnly + Secure + SameSite=Lax, DB keeps only the hash, kind=web, no trial on the web', async () => {
    const b: Browser = { jar: {} };
    const { res, set } = await signUp(b);
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/account');
    const sc = set.find((s) => s.startsWith('kami_web='))!;
    expect(sc).toContain('HttpOnly');
    expect(sc).toContain('Secure');
    expect(sc).toContain('SameSite=Lax');
    const token = b.jar.kami_web!;
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(app.db.get(`SELECT 1 AS x FROM sessions WHERE token_hash=?`, [token])).toBeNull();
    const row = app.db.get<{ kind: string }>(`SELECT kind FROM sessions WHERE token_hash=?`, [sha256Hex(token)]);
    expect(row?.kind).toBe('web');
    expect(app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM licenses WHERE module_id LIKE 'plan:%'`)!.n).toBe(0);
    const acc = await get(b, '/account');
    expect(acc.res.status).toBe(200);
    expect(acc.text).toContain('Hi, webuser!');
    expect(acc.text).toContain('No plan yet');
    expect(acc.res.headers.get('cache-control')).toBe('no-store');
  });

  test('a web session cannot be used as an app token', async () => {
    const b: Browser = { jar: {} };
    await signUp(b);
    const r = await handleRequest(app, new Request(`${ORIGIN}/api/auth/me`, { headers: { authorization: `Bearer ${b.jar.kami_web}`, 'x-app-version': VERSION } }), '10.2.2.2');
    expect(r.status).toBe(401);
    // phiên vẫn còn (không bị xoá vì bị dùng sai chỗ)
    expect((await get(b, '/account')).res.status).toBe(200);
  });

  test('CSRF: missing / wrong token or a foreign Origin changes nothing', async () => {
    const b: Browser = { jar: {} };
    await get(b, '/register');
    const form = { email: 'x@example.com', username: 'xuser', password: 'demo1234', password2: 'demo1234', pin: '258014' };
    const noTok = await post(b, '/register', { ...form, csrf: '' });
    expect(noTok.res.status).toBe(403);
    expect(noTok.text).toContain('The form expired');
    await get(b, '/register');
    expect((await post(b, '/register', { ...form, csrf: 'f'.repeat(32) })).res.status).toBe(403);
    await get(b, '/register');
    expect((await post(b, '/register', form, { origin: 'https://evil.example' })).res.status).toBe(403);
    await get(b, '/register');
    expect((await post(b, '/register', form, { origin: 'null' })).res.status).toBe(403);
    expect(app.db.get(`SELECT 1 AS x FROM users`)).toBeNull();
    // không có cookie CSRF (trang khác gửi form, cookie Strict không đi kèm) → chặn
    const bare: Browser = { jar: {} };
    expect((await post(bare, '/login', { login: 'a', password: 'b', csrf: 'a'.repeat(32) })).res.status).toBe(403);
    // logout cũng cần CSRF
    await signUp(b, 'real', 'real@example.com');
    const out = await post(b, '/logout', { csrf: 'a'.repeat(32) });
    expect(out.res.status).toBe(403);
    expect((await get(b, '/account')).res.status).toBe(200);
  });

  test('sameOrigin accepts public_url and the request origin, rejects others', () => {
    const mk = (h: Record<string, string>, url = `${ORIGIN}/login`) => ({ req: new Request(url, { headers: h }), url: new URL(url), method: 'POST', path: '/login', ip: '1' });
    expect(sameOrigin(mk({ origin: ORIGIN }), ORIGIN)).toBe(true);
    expect(sameOrigin(mk({ origin: 'http://127.0.0.1:9' }, 'http://127.0.0.1:9/login'), ORIGIN)).toBe(true);
    expect(sameOrigin(mk({ origin: 'https://evil.example' }), ORIGIN)).toBe(false);
    expect(sameOrigin(mk({ referer: 'https://evil.example/x' }), ORIGIN)).toBe(false);
    expect(sameOrigin(mk({ referer: `${ORIGIN}/login` }), ORIGIN)).toBe(true);
    expect(sameOrigin(mk({}), ORIGIN)).toBe(true);
  });

  test('errors do not reveal whether an account exists', async () => {
    const b: Browser = { jar: {} };
    await signUp(b, 'known', 'known@example.com');
    const c: Browser = { jar: {} };
    await get(c, '/login');
    const wrongPw = await post(c, '/login', { login: 'known', password: 'nope-nope' });
    const noUser = await post(c, '/login', { login: 'ghost', password: 'nope-nope' });
    expect(wrongPw.res.status).toBe(401);
    expect(noUser.res.status).toBe(401);
    const msg = (t: string) => t.match(/<p class="msg err"[^>]*>(.*?)<\/p>/)?.[1];
    expect(msg(wrongPw.text)).toBe(msg(noUser.text));
    // đăng ký trùng email hoặc trùng tên: cùng một câu, không nói cái nào đã có
    const d: Browser = { jar: {} };
    await get(d, '/register');
    const sameEmail = await post(d, '/register', { email: 'known@example.com', username: 'other1', password: 'demo1234', password2: 'demo1234', pin: '258014' });
    const sameName = await post(d, '/register', { email: 'new@example.com', username: 'known', password: 'demo1234', password2: 'demo1234', pin: '258014' });
    expect(msg(sameEmail.text)).toBe(msg(sameName.text));
    expect(msg(sameEmail.text)).not.toMatch(/taken|in use|already registered/i);
    // sai rồi vẫn giữ email / tên đã nhập, không giữ mật khẩu
    expect(sameName.text).toContain('value="new@example.com"');
    expect(sameName.text).not.toContain('demo1234');
  });

  test('login, logout deletes the session, account needs a session', async () => {
    const b: Browser = { jar: {} };
    await signUp(b, 'loguser', 'log@example.com');
    const fresh: Browser = { jar: {} };
    const noAcc = await get(fresh, '/account');
    expect(noAcc.res.status).toBe(303);
    expect(noAcc.res.headers.get('location')).toBe('/login');
    await get(fresh, '/login');
    const ok = await post(fresh, '/login', { login: 'log@example.com', password: 'demo1234' });
    expect(ok.res.status).toBe(303);
    const tok = fresh.jar.kami_web!;
    expect((await get(fresh, '/account')).text).toContain('loguser');
    await get(fresh, '/account');
    const out = await post(fresh, '/logout', {});
    expect(out.res.status).toBe(303);
    expect(out.res.headers.get('location')).toBe('/login?m=out');
    expect(fresh.jar.kami_web).toBeUndefined();
    expect(app.db.get(`SELECT 1 AS x FROM sessions WHERE token_hash=?`, [sha256Hex(tok)])).toBeNull();
    expect((await get({ jar: { kami_web: tok } }, '/account')).res.status).toBe(303);
  });

  test('changing the password on the web ends every session (web + app)', async () => {
    const b: Browser = { jar: {} };
    await signUp(b, 'pwuser', 'pw@example.com');
    // một phiên app nữa
    const login = await handleRequest(
      app,
      new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-version': VERSION }, body: JSON.stringify({ login: 'pwuser', password: 'demo1234' }) }),
      '10.2.2.2',
    );
    const appTok = (await login.json()).token as string;
    const other: Browser = { jar: {} };
    await get(other, '/login');
    await post(other, '/login', { login: 'pwuser', password: 'demo1234' });
    expect(app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM sessions`)!.n).toBe(3);
    await get(b, '/account');
    const bad = await post(b, '/account/password', { old: 'wrong-one', new: 'newpass123', new2: 'newpass123' });
    expect(bad.res.status).toBe(401);
    expect(bad.text).toContain('current password is wrong');
    const mismatch = await post(b, '/account/password', { old: 'demo1234', new: 'newpass123', new2: 'newpass124' });
    expect(mismatch.res.status).toBe(400);
    const ok = await post(b, '/account/password', { old: 'demo1234', new: 'newpass123', new2: 'newpass123' });
    expect(ok.res.status).toBe(303);
    expect(ok.res.headers.get('location')).toBe('/login?m=pw');
    expect(app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM sessions`)!.n).toBe(0);
    expect((await get(other, '/account')).res.status).toBe(303);
    const me = await handleRequest(app, new Request(`${ORIGIN}/api/auth/me`, { headers: { authorization: `Bearer ${appTok}`, 'x-app-version': VERSION } }), '10.2.2.2');
    expect(me.status).toBe(401);
    expect((await get(b, '/login?m=pw')).text).toContain('Password changed');
  });

  test('changing the password in the app also ends web sessions', async () => {
    const b: Browser = { jar: {} };
    await signUp(b, 'appuser', 'app@example.com');
    const reg = await handleRequest(
      app,
      new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-version': VERSION }, body: JSON.stringify({ login: 'appuser', password: 'demo1234' }) }),
      '10.2.2.2',
    );
    const tok = (await reg.json()).token as string;
    const h = { authorization: `Bearer ${tok}`, 'content-type': 'application/json', 'x-app-version': VERSION };
    await handleRequest(app, new Request(`${ORIGIN}/api/auth/pin`, { method: 'POST', headers: h, body: JSON.stringify({ pin: '258014' }) }), '10.2.2.2');
    const r = await handleRequest(app, new Request(`${ORIGIN}/api/auth/change-password`, { method: 'POST', headers: h, body: JSON.stringify({ oldPassword: 'demo1234', newPassword: 'newpass123' }) }), '10.2.2.2');
    expect(r.status).toBe(200);
    expect((await get(b, '/account')).res.status).toBe(303);
  });

  test('suspended and IP-limited users get a plain message on the web', async () => {
    const b: Browser = { jar: {} };
    await signUp(b, 'banme', 'ban@example.com');
    const id = app.db.get<{ id: number }>(`SELECT id FROM users WHERE username='banme'`)!.id;
    app.db.run(`INSERT INTO user_bans(user_id,until,reason,at) VALUES(?,?,?,?)`, [id, clock + 86400_000, 'admin', clock]);
    const c: Browser = { jar: {} };
    await get(c, '/login');
    const r = await post(c, '/login', { login: 'banme', password: 'demo1234' });
    expect(r.res.status).toBe(403);
    expect(r.text).toContain('suspended until');
    // giới hạn tài khoản / IP dùng chung với app
    app = makeApp({ max_accounts_per_ip: '1' });
    const d: Browser = { jar: {} };
    await signUp(d, 'first1', 'f1@example.com');
    const e: Browser = { jar: {} };
    const second = await signUp(e, 'second2', 'f2@example.com');
    expect(second.res.status).toBe(403);
    expect(second.text).toContain('from your network');
  });

  test('allow_register = no closes sign-up on the web too', async () => {
    app = makeApp({ allow_register: 'no' });
    const b: Browser = { jar: {} };
    expect((await get(b, '/register')).text).toContain('Sign-up is closed');
    const r = await signUp(b);
    expect(r.res.status).toBe(403);
  });

  test('parseCookies keeps the first value of a name', () => {
    expect(parseCookies('a=1; b=2; a=3; bad; =x')).toEqual({ a: '1', b: '2' });
  });
});

describe('migration 0.8.1', () => {
  test('old sessions become kind=app and keep working', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'kami-mig-')), 'k.db');
    const d = new Db(file);
    d.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)');
    d.exec(MIGRATIONS[0]!);
    d.exec(MIGRATIONS[1]!);
    d.run(`INSERT INTO meta(key,value) VALUES('schema','2')`);
    d.run(`INSERT INTO users(email,username,pass_hash,pin_hash,created_at) VALUES('a@b.c','old','x','y',1)`);
    d.run(`INSERT INTO sessions(token_hash,user_id,created_at,expires_at,last_seen) VALUES('h',1,1,9e15,1)`);
    d.close();
    const db = openDb(file);
    expect(db.get<{ value: string }>(`SELECT value FROM meta WHERE key='schema'`)!.value).toBe(String(MIGRATIONS.length));
    expect(db.get<{ kind: string }>(`SELECT kind FROM sessions WHERE token_hash='h'`)!.kind).toBe('app');
    expect(db.get<{ username: string }>(`SELECT username FROM users`)!.username).toBe('old');
    db.close();
  });
});

// 0.8.2 "Support": hộp thư hỗ trợ trên web, chủ trả lời ở /admin.
describe('support inbox', () => {
  const KEY = 'k'.repeat(40);

  test('addSupport checks email, topic, body and the per-IP daily limit', () => {
    const base = { userId: null, email: 'a@example.com', topic: 'payment', body: 'I paid but nothing happened', ip: '10.9.9.9' };
    expect(addSupport(app, { ...base, email: 'nope' })).toEqual({ ok: false, error: 'email' });
    expect(addSupport(app, { ...base, topic: 'free stuff' })).toEqual({ ok: false, error: 'topic' });
    expect(addSupport(app, { ...base, body: 'hi' })).toEqual({ ok: false, error: 'body' });
    expect(addSupport(app, { ...base, body: 'x'.repeat(SUPPORT_MAX_BODY + 1) })).toEqual({ ok: false, error: 'body' });
    for (let i = 0; i < SUPPORT_PER_IP_DAY; i++) expect(addSupport(app, { ...base, orderCode: 'kami-ab12 ' }).ok).toBe(true);
    expect(addSupport(app, base)).toEqual({ ok: false, error: 'limit' });
    expect(addSupport(app, { ...base, ip: '10.9.9.8' }).ok).toBe(true);
    clock += 86400_001;
    expect(addSupport(app, base).ok).toBe(true);
    expect(app.db.get<{ order_code: string }>(`SELECT order_code FROM support_msgs LIMIT 1`)!.order_code).toBe('KAMIAB12');
    // giữ 1 năm
    clock += 366 * 86400_000;
    purgeSupport(app);
    expect(app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM support_msgs`)!.n).toBe(0);
  });

  test('anonymous: needs an email, CSRF, sent note; html is escaped', async () => {
    const b: Browser = { jar: {} };
    const page = await get(b, '/support');
    expect(page.res.status).toBe(200);
    expect(page.text).toContain('name="email"');
    expect(page.text).not.toContain('<script');
    const bad = await post(b, '/support', { topic: 'bug', body: 'it crashes' });
    expect(bad.res.status).toBe(400);
    const noCsrf = await post(b, '/support', { csrf: 'x', email: 'a@example.com', topic: 'bug', body: 'it crashes' });
    expect(noCsrf.res.status).toBe(403);
    const ok = await post(b, '/support', { email: 'a@example.com', topic: 'bug', body: '<b>it crashes</b>' });
    expect(ok.res.status).toBe(303);
    expect(ok.res.headers.get('location')).toBe('/support?m=sent');
    const row = app.db.get<{ user_id: number | null; body: string }>(`SELECT user_id, body FROM support_msgs`)!;
    expect(row.user_id).toBeNull();
    expect(row.body).toBe('<b>it crashes</b>');
  });

  test('logged in: no email field, sees the reply; admin lists and replies', async () => {
    app = makeApp({ admin_key: KEY });
    const b: Browser = { jar: {} };
    await signUp(b, 'helpme', 'help@example.com');
    const page = await get(b, '/support');
    expect(page.text).not.toContain('name="email"');
    expect((await post(b, '/support', { topic: 'payment', body: 'Order <KAMI1> not active', order: 'KAMI1' })).res.status).toBe(303);
    const adm = (path: string, body?: unknown) =>
      handleRequest(
        app,
        new Request(`${ORIGIN}${path}`, {
          method: body ? 'POST' : 'GET',
          headers: { 'x-admin-key': KEY, 'content-type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined,
        }),
        '127.0.0.1',
      );
    const list = (await (await adm('/api/admin/support')).json()) as { messages: { id: number; username: string; email: string }[] };
    expect(list.messages).toHaveLength(1);
    expect(list.messages[0]!.username).toBe('helpme');
    expect(list.messages[0]!.email).toBe('help@example.com');
    expect((await adm('/api/admin/support/reply', { id: list.messages[0]!.id, reply: 'Fixed <now>', done: true })).status).toBe(200);
    expect(((await (await adm('/api/admin/support')).json()) as { messages: unknown[] }).messages).toHaveLength(0);
    expect(((await (await adm('/api/admin/support?all=1')).json()) as { messages: unknown[] }).messages).toHaveLength(1);
    const after = await get(b, '/support');
    expect(after.text).toContain('Fixed &lt;now&gt;');
    expect(after.text).toContain('Order &lt;KAMI1&gt; not active');
    expect(after.text).not.toContain('Fixed <now>');
    // không có khoá admin thì không đọc được
    const anon = await handleRequest(app, new Request(`${ORIGIN}/api/admin/support`), '127.0.0.1');
    expect(anon.status).not.toBe(200);
  });

  test('a blocked IP can still reach support', async () => {
    blockIp(app, '10.2.2.2', 'test');
    const b: Browser = { jar: {} };
    await get(b, '/support');
    const r = await post(b, '/support', { email: 'blocked@example.com', topic: 'account', body: 'Why am I blocked?' });
    expect(r.res.status).toBe(303);
    expect(app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM support_msgs`)!.n).toBe(1);
  });

  test('the app gets /support as its support link when the site is on', async () => {
    const res = await handleRequest(app, new Request(`${ORIGIN}/api/app-config`), '10.2.2.2');
    const cfg = (await res.json()) as { supportUrl: string };
    expect(cfg.supportUrl).toBe(`${ORIGIN}/support`);
  });
});

// Bộ cài lớn tải lên từng phần (giới hạn 100 MB của panel): máy chủ ghép + kiểm sha256.
describe('release parts', () => {
  test('joins parts when the hash matches, keeps them when it does not', async () => {
    const dir = join(app.cfg.dataDir, 'releases');
    mkdirSync(dir, { recursive: true });
    const name = 'KamiAIO-Setup-0.9.0.exe';
    const whole = Buffer.from('MZ' + 'x'.repeat(5000));
    writeFileSync(join(dir, `${name}.part1`), whole.subarray(0, 2000));
    writeFileSync(join(dir, `${name}.part2`), whole.subarray(2000));
    // sai hash → không ghép
    writeFileSync(join(dir, `${name}.parts.json`), JSON.stringify({ sha256: '0'.repeat(64), size: whole.length, parts: [`${name}.part1`, `${name}.part2`] }));
    expect(await joinReleaseParts(app)).toEqual([]);
    expect(existsSync(join(dir, name))).toBe(false);
    // tên phần lạ (thoát thư mục) → bỏ qua
    writeFileSync(join(dir, `${name}.parts.json`), JSON.stringify({ sha256: sha256Hex(whole), size: whole.length, parts: ['../config.txt'] }));
    expect(await joinReleaseParts(app)).toEqual([]);
    writeFileSync(join(dir, `${name}.parts.json`), JSON.stringify({ sha256: sha256Hex(whole), size: whole.length, parts: [`${name}.part1`, `${name}.part2`] }));
    const b: Browser = { jar: {} };
    const { text } = await get(b, '/download');
    expect(text).toContain(name);
    expect(readFileSync(join(dir, name)).equals(whole)).toBe(true);
    expect(existsSync(join(dir, `${name}.part1`))).toBe(false);
    expect(existsSync(join(dir, `${name}.parts.json`))).toBe(false);
  });
});
