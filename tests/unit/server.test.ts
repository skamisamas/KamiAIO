import { beforeEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadServerConfig } from '../../server/config.ts';
import { createApp, handleRequest } from '../../server/index.ts';
import type { App } from '../../server/http.ts';
import { VERSION } from '../../src/shared/app-version.ts';

let app: App;
let clock = 1_700_000_000_000;
let ipN = 0;

function makeApp(over: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kami-host-'));
  for (const [id, ver] of [['karaoke', '0.1.0'], ['pro-tool', '1.0.0']] as const) {
    mkdirSync(join(dir, 'modules', id), { recursive: true });
    writeFileSync(
      join(dir, 'modules', id, `${ver}.kpkg.json`),
      JSON.stringify({ manifest: { id, version: ver, name: `${id}.name`, description: 'd', icon: 'x', entry: 'index.js', minApp: '0.1.0', menu: [] }, files: { 'index.js': btoa('export default ()=>({routes:{}})') } }),
    );
  }
  const cfg = loadServerConfig('/nonexistent/config.txt', {
    data_dir: dir,
    'module.pro-tool.price': '49000',
    sepay_webhook_key: 'secret-key',
    sepay_bank: 'MBBank',
    sepay_account_number: '0123456789',
    rate_limit_count: '1000',
    auth_limit_per_min: '1000',
    ...over,
  });
  cfg.dataDir = dir;
  return createApp(cfg, { dbFile: ':memory:', now: () => clock });
}

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}, ip?: string) {
  const res = await handleRequest(
    app,
    new Request(`http://h${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-app-version': VERSION, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    ip ?? `10.0.0.${++ipN % 250}`,
  );
  return { status: res.status, body: (await res.json().catch(() => null)) as any, res };
}

const reg = { email: 'a@b.co', username: 'kami', password: 'abc12345', pin: '482913' };

async function registered() {
  const r = await call('POST', '/api/auth/register', reg);
  return r.body.token as string;
}

beforeEach(() => {
  app = makeApp();
});

describe('auth', () => {
  test('register gives token, default module, unlocked', async () => {
    const r = await call('POST', '/api/auth/register', reg);
    expect(r.status).toBe(201);
    expect(r.body.token).toMatch(/^[a-f0-9]{64}$/);
    expect(r.body.owned).toEqual(['karaoke']);
    expect(r.body.unlocked).toBe(true);
    expect(r.res.headers.get('x-app-version')).toBe(VERSION);
  });
  test('register validates + rejects duplicates', async () => {
    expect((await call('POST', '/api/auth/register', { ...reg, pin: '123456' })).body.message).toBe('auth.err.pinWeak');
    await call('POST', '/api/auth/register', reg);
    expect((await call('POST', '/api/auth/register', { ...reg, username: 'other' })).status).toBe(409);
    expect((await call('POST', '/api/auth/register', { ...reg, email: 'x@y.co', username: 'KAMI' })).status).toBe(409);
  });
  test('login by username or email, needs PIN after', async () => {
    await registered();
    expect((await call('POST', '/api/auth/login', { login: 'nope', password: 'abc12345' })).status).toBe(401);
    expect((await call('POST', '/api/auth/login', { login: 'kami', password: 'wrong123' })).status).toBe(401);
    const r = await call('POST', '/api/auth/login', { login: 'A@B.co', password: 'abc12345' });
    expect(r.status).toBe(200);
    expect(r.body.unlocked).toBe(false);
    const tok = r.body.token;
    const pkg = await call('GET', '/api/modules/karaoke/package', undefined, { authorization: `Bearer ${tok}` });
    expect(pkg.status).toBe(403);
    const pin = await call('POST', '/api/auth/pin', { pin: '482913' }, { authorization: `Bearer ${tok}` });
    expect(pin.status).toBe(200);
    expect((await call('GET', '/api/modules/karaoke/package', undefined, { authorization: `Bearer ${tok}` })).status).toBe(200);
  });
  test('wrong PIN locks after max tries', async () => {
    await registered();
    const tok = (await call('POST', '/api/auth/login', { login: 'kami', password: 'abc12345' })).body.token;
    const h = { authorization: `Bearer ${tok}` };
    for (let i = 0; i < 4; i++) expect((await call('POST', '/api/auth/pin', { pin: '000001' }, h)).status).toBe(401);
    expect((await call('POST', '/api/auth/pin', { pin: '000001' }, h)).status).toBe(423);
    // kể cả PIN đúng cũng bị khoá
    expect((await call('POST', '/api/auth/pin', { pin: '482913' }, h)).status).toBe(423);
    clock += 16 * 60_000;
    expect((await call('POST', '/api/auth/pin', { pin: '482913' }, h)).status).toBe(200);
  });
  test('fake / expired token rejected', async () => {
    expect((await call('GET', '/api/auth/me', undefined, { authorization: `Bearer ${'a'.repeat(64)}` })).status).toBe(401);
    const tok = await registered();
    clock += 31 * 86400_000;
    expect((await call('GET', '/api/auth/me', undefined, { authorization: `Bearer ${tok}` })).status).toBe(401);
  });
  test('logout kills token', async () => {
    const tok = await registered();
    const h = { authorization: `Bearer ${tok}` };
    await call('POST', '/api/auth/logout', {}, h);
    expect((await call('GET', '/api/auth/me', undefined, h)).status).toBe(401);
  });
  test('change PIN needs password', async () => {
    const tok = await registered();
    const h = { authorization: `Bearer ${tok}` };
    expect((await call('POST', '/api/auth/change-pin', { password: 'bad', newPin: '582914' }, h)).status).toBe(401);
    expect((await call('POST', '/api/auth/change-pin', { password: 'abc12345', newPin: '582914' }, h)).status).toBe(200);
  });
  test('rejects outdated app', async () => {
    app = makeApp({ min_app_version: '99.0.0' });
    expect((await call('POST', '/api/auth/register', reg)).status).toBe(426);
  });
});

describe('catalog', () => {
  test('lists modules with price + ownership; paid needs purchase', async () => {
    const tok = await registered();
    const h = { authorization: `Bearer ${tok}` };
    const r = await call('GET', '/api/catalog', undefined, h);
    const pro = r.body.modules.find((m: any) => m.id === 'pro-tool');
    expect(pro.paid).toBe(true);
    expect(pro.price).toBe(49000);
    expect(pro.owned).toBe(false);
    expect((await call('GET', '/api/modules/pro-tool/package', undefined, h)).status).toBe(402);
  });
  test('app-config is public', async () => {
    const r = await call('GET', '/api/app-config');
    expect(r.body.brandName).toBe('KamiAIO');
    expect(r.body.menuOrder.karaoke).toBe(10);
  });
});

describe('SePay', () => {
  async function order() {
    const tok = await registered();
    const h = { authorization: `Bearer ${tok}` };
    const o = await call('POST', '/api/pay/order', { moduleId: 'pro-tool', amount: 1 }, h);
    return { h, o };
  }
  test('server sets price, not client', async () => {
    const { o } = await order();
    expect(o.status).toBe(201);
    expect(o.body.amount).toBe(49000);
    expect(o.body.qrUrl).toContain('qr.sepay.vn');
    expect(o.body.content).toMatch(/^KAMI\d{8}$/);
  });
  test('webhook pays order once; duplicates ignored', async () => {
    const { h, o } = await order();
    const hook = { id: 99, transferType: 'in', transferAmount: 49000, content: `chuyen tien ${o.body.code.toLowerCase()} cam on` };
    expect((await call('POST', '/api/pay/sepay-webhook', hook, { authorization: 'Apikey wrong' })).status).toBe(401);
    const r = await call('POST', '/api/pay/sepay-webhook', hook, { authorization: 'Apikey secret-key' });
    expect(r.body).toEqual({ success: true });
    expect((await call('POST', '/api/pay/sepay-webhook', hook, { authorization: 'Apikey secret-key' })).body).toEqual({ success: true });
    expect((await call('GET', '/api/modules/pro-tool/package', undefined, h)).status).toBe(200);
    expect((await call('GET', `/api/pay/order/${o.body.code}`, undefined, h)).body.status).toBe('paid');
  });
  test('underpaid / outgoing do not grant', async () => {
    const { h, o } = await order();
    const key = { authorization: 'Apikey secret-key' };
    await call('POST', '/api/pay/sepay-webhook', { id: 1, transferType: 'in', transferAmount: 1000, content: o.body.code }, key);
    await call('POST', '/api/pay/sepay-webhook', { id: 2, transferType: 'out', transferAmount: 49000, content: o.body.code }, key);
    const rows = app.db.query<{ result: string }, []>('SELECT result FROM payment_tx ORDER BY tx_id').all().map((r) => r.result);
    expect(rows).toEqual(['underpaid', 'not_incoming']);
    expect((await call('GET', '/api/modules/pro-tool/package', undefined, h)).status).toBe(402);
  });
  test('HMAC signature + replay window', async () => {
    app = makeApp({ sepay_webhook_secret: 'hmac-secret' });
    const { h, o } = await order();
    const raw = JSON.stringify({ id: 7, transferType: 'in', transferAmount: 49000, code: o.body.code, content: 'x' });
    const { createHmac } = await import('node:crypto');
    const sign = (ts: number) => 'sha256=' + createHmac('sha256', 'hmac-secret').update(`${ts}.${raw}`).digest('hex');
    const post = (ts: number, sig: string) =>
      handleRequest(app, new Request('http://h/api/pay/sepay-webhook', { method: 'POST', body: raw, headers: { 'x-sepay-signature': sig, 'x-sepay-timestamp': String(ts) } }), '1.1.1.1');
    const now = Math.floor(clock / 1000);
    expect((await post(now - 1000, sign(now - 1000))).status).toBe(401);
    expect((await post(now, 'sha256=bad')).status).toBe(401);
    const ok = await post(now, sign(now));
    expect(await ok.json()).toEqual({ success: true });
    expect((await call('GET', '/api/modules/pro-tool/package', undefined, h)).status).toBe(200);
  });
  test('cannot order free module', async () => {
    const tok = await registered();
    expect((await call('POST', '/api/pay/order', { moduleId: 'karaoke' }, { authorization: `Bearer ${tok}` })).status).toBe(400);
  });
});

describe('rate limit', () => {
  test('blocks bursts from one IP', async () => {
    app = makeApp({ rate_limit_count: '5' });
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await call('GET', '/api/health', undefined, {}, '9.9.9.9')).status);
    expect(codes.filter((c) => c === 429).length).toBe(2);
  });
});
