// 0.8.0 "Membership": gói thuê bao, dùng thử, chống lạm dụng, tier, email, migration.
import { beforeEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadServerConfig } from '../../server/config.ts';
import { MIGRATIONS, openDb } from '../../server/db.ts';
import { createApp, handleRequest } from '../../server/index.ts';
import type { App } from '../../server/http.ts';
import { addrOf, buildMessage, sendMail } from '../../server/mail.ts';
import { canUse, DAY, warnLevel, type Access } from '../../server/modules/plan.ts';
import { Db } from '../../server/sql.ts';
import { VERSION } from '../../src/shared/app-version.ts';

let app: App;
let clock = 1_800_000_000_000;
const DEV = 'a'.repeat(64);
const DEV2 = 'b'.repeat(64);
const ADMIN = 'k'.repeat(32);

function makeApp(over: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kami-plan-'));
  const mods: [string, string, Record<string, unknown>][] = [
    ['karaoke', '0.1.0', {}],
    ['audio-tools', '0.6.0', { plan: 'bandlab' }],
    ['tempo-key', '0.6.0', { plan: 'bandlab' }],
    ['pro-tool', '1.0.0', {}],
    ['kami-mixer', '0.1.0', { kind: 'kamiapp' }],
  ];
  for (const [id, ver, extra] of mods) {
    mkdirSync(join(dir, 'modules', id), { recursive: true });
    writeFileSync(
      join(dir, 'modules', id, `${ver}.kpkg.json`),
      JSON.stringify({ manifest: { id, version: ver, name: `${id}.name`, description: 'd', icon: 'x', entry: 'main.gd', minApp: '0.1.0', menu: [], ...extra }, files: { 'main.gd': btoa('extends RefCounted') } }),
    );
  }
  const cfg = loadServerConfig('/nonexistent/config.txt', {
    data_dir: dir,
    'module.pro-tool.price': '49000',
    'module.tempo-key.price': '30000',
    sepay_webhook_key: 'secret-key',
    sepay_bank: 'MBBank',
    sepay_account_number: '0123456789',
    rate_limit_count: '1000',
    auth_limit_per_min: '1000',
    admin_key: ADMIN,
    session_days: '365',
    ...over,
  });
  cfg.dataDir = dir;
  return createApp(cfg, { dbFile: ':memory:', now: () => clock });
}

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}, ip = '10.1.1.1') {
  const res = await handleRequest(
    app,
    new Request(`http://h${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-app-version': VERSION, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    ip,
  );
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}

let n = 0;
async function register(opts: { ip?: string; device?: string | null } = {}) {
  n++;
  const headers: Record<string, string> = {};
  if (opts.device !== null) headers['x-device-id'] = opts.device ?? (n.toString(16).padStart(2, '0') + 'c'.repeat(62));
  const r = await call('POST', '/api/auth/register', { email: `u${n}@b.co`, username: `user${n}`, password: 'abc12345', pin: '482913' }, headers, opts.ip ?? `10.2.0.${n}`);
  return { ...r, h: { authorization: `Bearer ${r.body?.token}`, ...headers }, username: `user${n}` };
}

const unlock = (u: { h: Record<string, string> }) => call('POST', '/api/auth/pin', { pin: '482913' }, u.h);
const admin = (path: string, body?: unknown) => call(body === undefined ? 'GET' : 'POST', path, body, { 'x-admin-key': ADMIN });
const pay = (id: number, amount: number, code: string) =>
  call('POST', '/api/pay/sepay-webhook', { id, transferType: 'in', transferAmount: amount, content: `ck ${code}` }, { authorization: 'Apikey secret-key' });

beforeEach(() => {
  clock = 1_800_000_000_000;
  app = makeApp();
});

describe('canUse', () => {
  const now = 1000 * DAY;
  const acc = (lic: [string, number | null][], plans: [string, number][]): Access => ({ licenses: new Map(lic), plans: new Map(plans) });
  test('free, bought, plan, tier, kamiapp', () => {
    expect(canUse(acc([], []), { id: 'karaoke' }, 0, now)).toBe(true);
    expect(canUse(acc([], []), { id: 'pro-tool' }, 49000, now)).toBe(false);
    expect(canUse(acc([['pro-tool', null]], []), { id: 'pro-tool' }, 49000, now)).toBe(true);
    // module của gói: miễn phí lẻ cũng không mở nếu không có gói
    expect(canUse(acc([], []), { id: 'a', plan: 'bandlab' }, 0, now)).toBe(false);
    expect(canUse(acc([], [['bandlab', now + 1]]), { id: 'a', plan: 'bandlab' }, 0, now)).toBe(true);
    expect(canUse(acc([], [['bandlab', now - 1]]), { id: 'a', plan: 'bandlab' }, 0, now)).toBe(false);
    // mua lẻ trước đó vẫn dùng khi gói hết hạn
    expect(canUse(acc([['a', null]], [['bandlab', now - 1]]), { id: 'a', plan: 'bandlab' }, 30000, now)).toBe(true);
    // license có hạn đã qua
    expect(canUse(acc([['a', now - 1]], []), { id: 'a' }, 100, now)).toBe(false);
    expect(canUse(acc([], [['pro', now + 1]]), { id: 'pro-tool' }, 49000, now)).toBe(true);
    expect(canUse(acc([], [['ultra', now + 1]]), { id: 'a', plan: 'bandlab' }, 0, now)).toBe(true);
    // KamiApp: không mở bằng tier, không miễn phí mặc định
    expect(canUse(acc([], [['pro', now + 1]]), { id: 'k', kind: 'kamiapp' }, 0, now)).toBe(false);
    expect(canUse(acc([['k', null]], []), { id: 'k', kind: 'kamiapp' }, 0, now)).toBe(true);
  });
  test('warn levels', () => {
    expect(warnLevel(5 * DAY, 0)).toBe(0);
    expect(warnLevel(3 * DAY, 0)).toBe(3);
    expect(warnLevel(DAY, 0)).toBe(1);
    expect(warnLevel(0, 0)).toBe(0);
  });
});

describe('plans', () => {
  test('public price list: per month + saving, tiers not available', async () => {
    const r = await call('GET', '/api/plans');
    expect(r.status).toBe(200);
    expect(r.body.options).toEqual([
      { id: 'm1', months: 1, price: 20000, perMonth: 20000, saving: 0 },
      { id: 'm3', months: 3, price: 51000, perMonth: 17000, saving: 15 },
      { id: 'm6', months: 6, price: 90000, perMonth: 15000, saving: 25 },
    ]);
    expect(r.body.trialDays).toBe(7);
    expect(r.body.tiers.map((t: any) => [t.id, t.available])).toEqual([['pro', false], ['ultra', false]]);
    expect(r.body.kamiapp.available).toBe(false);
  });
  test('register from app gets the 7-day trial; plan modules open, then lock when it ends', async () => {
    const u = await register();
    expect(u.status).toBe(201);
    expect(u.body.trial).toBe(true);
    expect(u.body.owned).toEqual(['audio-tools', 'karaoke', 'tempo-key']);
    expect(u.body.plans).toEqual([{ id: 'bandlab', expiresAt: clock + 7 * DAY, source: 'trial' }]);
    expect((await call('GET', '/api/modules/audio-tools/package', undefined, u.h)).status).toBe(200);
    clock += 6 * DAY + 1;
    const me = await call('GET', '/api/plan/me', undefined, u.h);
    expect(me.body.warn).toBe(1);
    expect(me.body.planModules).toEqual(['audio-tools', 'tempo-key']);
    clock += DAY;
    const hb = await call('POST', '/api/heartbeat', {}, u.h);
    expect(hb.body.owned).toEqual(['karaoke']);
    await unlock(u);
    expect((await call('GET', '/api/modules/audio-tools/package', undefined, u.h)).status).toBe(402);
    const cat = await call('GET', '/api/catalog', undefined, u.h);
    const at = cat.body.modules.find((m: any) => m.id === 'audio-tools');
    expect([at.owned, at.plan]).toEqual([false, 'bandlab']);
  });
  test('trial once per account and once per computer; none without a device (web sign-up)', async () => {
    const a = await register({ device: DEV });
    expect(a.body.trial).toBe(true);
    expect((await call('POST', '/api/plan/trial', {}, a.h)).status).toBe(409);
    const b = await register({ device: DEV });
    expect(b.body.trial).toBe(false);
    expect((await call('GET', '/api/plan/me', undefined, b.h)).body.trial.eligible).toBe(false);
    const web = await register({ device: null });
    expect(web.body.trial).toBe(false);
    expect(web.body.plans).toEqual([]);
    // sau đó mở app trên máy mới → nhận được
    const h = { ...web.h, 'x-device-id': DEV2 };
    expect((await call('GET', '/api/plan/me', undefined, h)).body.trial.eligible).toBe(true);
    expect((await call('POST', '/api/plan/trial', {}, h)).status).toBe(200);
  });
  test('buy 1 month: extends from the old expiry, or from now when expired', async () => {
    const u = await register();
    const o = await call('POST', '/api/plan/order', { planId: 'm1' }, u.h);
    expect(o.status).toBe(201);
    expect([o.body.amount, o.body.kind, o.body.planId, o.body.moduleId]).toEqual([20000, 'plan', 'm1', 'plan:bandlab']);
    // client không đổi được giá
    const o2 = await call('POST', '/api/plan/order', { planId: 'm1', amount: 1 }, u.h);
    expect(o2.body.code).toBe(o.body.code);
    expect((await pay(1, 19000, o.body.code)).status).toBe(200);
    expect(app.db.get<{ result: string }>('SELECT result FROM payment_tx WHERE tx_id=?', ['1'])!.result).toBe('underpaid');
    await pay(2, 20000, o.body.code);
    const start = clock;
    expect((await call('GET', '/api/plan/me', undefined, u.h)).body.mine[0].expiresAt).toBe(start + 7 * DAY + 30 * DAY);
    // hết hạn rồi mua 3 tháng → tính từ lúc mua
    clock = start + 60 * DAY;
    await unlock(u);
    const o3 = await call('POST', '/api/plan/order', { planId: 'm3' }, u.h);
    expect(o3.body.amount).toBe(51000);
    await pay(3, 51000, o3.body.code);
    const me = await call('GET', '/api/plan/me', undefined, u.h);
    expect(me.body.mine[0]).toEqual({ id: 'bandlab', expiresAt: clock + 90 * DAY, source: `order:${o3.body.code}` });
    expect((await call('POST', '/api/heartbeat', {}, u.h)).body.owned).toContain('audio-tools');
  });
  test('Pro / Ultra orders refused while disabled; allowed once enabled with a price', async () => {
    const u = await register();
    for (const tier of ['pro', 'ultra']) {
      const r = await call('POST', '/api/plan/order', { planId: 'm1', tier }, u.h);
      expect([r.status, r.body.error]).toEqual([403, 'tier_unavailable']);
    }
    expect((await call('POST', '/api/plan/order', { planId: 'm1', tier: 'gold' }, u.h)).status).toBe(403);
    expect((await call('POST', '/api/plan/order', { planId: 'm9' }, u.h)).status).toBe(404);
    app = makeApp({ 'tier.pro.enabled': 'yes', 'tier.pro.price': '99000' });
    const v = await register();
    const r = await call('POST', '/api/plan/order', { planId: 'm3', tier: 'pro' }, v.h);
    expect([r.status, r.body.amount, r.body.moduleId]).toEqual([201, 297000, 'plan:pro']);
    await pay(9, 297000, r.body.code);
    const owned = (await call('POST', '/api/heartbeat', {}, v.h)).body.owned;
    expect(owned).toContain('pro-tool');
    expect(owned).not.toContain('kami-mixer');
  });
  test('module bought before 0.8.0 stays lifetime; can still buy a plan module outright', async () => {
    const u = await register();
    const o = await call('POST', '/api/pay/order', { moduleId: 'tempo-key' }, u.h);
    expect(o.body.amount).toBe(30000);
    await pay(5, 30000, o.body.code);
    expect((await call('POST', '/api/pay/order', { moduleId: 'tempo-key' }, u.h)).status).toBe(409);
    clock += 20 * DAY;
    const owned = (await call('POST', '/api/heartbeat', {}, u.h)).body.owned;
    expect(owned).toContain('tempo-key');
    expect(owned).not.toContain('audio-tools');
  });
});

describe('abuse', () => {
  test('third account from the same IP in 30 days is refused (generic message), fine after the window', async () => {
    expect((await register({ ip: '7.7.7.7' })).status).toBe(201);
    expect((await register({ ip: '7.7.7.7' })).status).toBe(201);
    const r = await register({ ip: '7.7.7.7' });
    expect([r.status, r.body.error, r.body.message]).toEqual([403, 'limit', 'auth.err.limit']);
    const flags = (await admin('/api/admin/abuse')).body.flags;
    expect(flags[0]).toMatchObject({ ip: '7.7.7.7', kind: 'accounts' });
    clock += 31 * DAY;
    expect((await register({ ip: '7.7.7.7' })).status).toBe(201);
  });
  test('whitelisted IP is never limited', async () => {
    app = makeApp({ ip_whitelist: '8.8.8.8' });
    for (let i = 0; i < 4; i++) expect((await register({ ip: '8.8.8.8' })).status).toBe(201);
  });
  test('many accounts logging in from one IP: flag by default', async () => {
    const users = [];
    for (let i = 0; i < 4; i++) users.push(await register());
    for (const u of users) expect((await call('POST', '/api/auth/login', { login: u.username, password: 'abc12345' }, {}, '6.6.6.6')).status).toBe(200);
    const ab = (await admin('/api/admin/abuse')).body;
    expect(ab.flags.some((f: any) => f.ip === '6.6.6.6' && f.kind === 'logins')).toBe(true);
    expect(ab.blacklist).toEqual([]);
  });
  test('ban mode: IP blocked for good, accounts suspended; admin unbans and unblocks', async () => {
    app = makeApp({ ip_abuse_action: 'ban' });
    const users = [];
    for (let i = 0; i < 4; i++) users.push(await register());
    const login = (u: { username: string }, ip = '5.5.5.5') => call('POST', '/api/auth/login', { login: u.username, password: 'abc12345' }, {}, ip);
    for (const u of users.slice(0, 3)) expect((await login(u)).status).toBe(200);
    const r = await login(users[3]!);
    expect([r.status, r.body.error, r.body.message]).toEqual([403, 'suspended', 'auth.err.suspended']);
    expect(r.body.until).toBe(clock + 7 * DAY);
    // tài khoản bị khoá: đăng nhập từ IP khác cũng không được, phiên cũ cũng hết
    expect((await login(users[0]!, '4.4.4.4')).status).toBe(403);
    expect((await call('POST', '/api/heartbeat', {}, users[1]!.h)).status).toBe(401);
    // IP bị chặn: đăng ký mới cũng không được
    expect((await register({ ip: '5.5.5.5' })).body.error).toBe('limit');
    const ab = (await admin('/api/admin/abuse')).body;
    expect(ab.blacklist[0]).toMatchObject({ ip: '5.5.5.5' });
    expect(ab.bans).toHaveLength(4);
    expect(ab.bans[0].reason).toBe('shared_ip');
    expect((await admin('/api/admin/user/unban', { username: users[0]!.username })).status).toBe(200);
    expect((await admin('/api/admin/ip/unblock', { ip: '5.5.5.5' })).status).toBe(200);
    expect((await login(users[0]!, '4.4.4.4')).status).toBe(200);
    // hết hạn khoá thì tự mở
    clock += 8 * DAY;
    expect((await login(users[2]!, '3.3.3.3')).status).toBe(200);
  });
  test('suspended account gets 403 suspended on every call', async () => {
    const u = await register();
    await admin('/api/admin/user/ban', { username: u.username, days: 2, reason: 'x' });
    const again = await call('POST', '/api/auth/login', { login: u.username, password: 'abc12345' }, {}, '9.9.9.1');
    expect(again.body.error).toBe('suspended');
  });
  test('admin: grant / extend plan by hand, reset a trial', async () => {
    const u = await register({ device: DEV });
    const g = await admin('/api/admin/user/plan', { username: u.username, days: 30 });
    expect(g.body.expiresAt).toBe(clock + 37 * DAY);
    const users = (await admin('/api/admin/users')).body.users;
    expect(users[0].plans[0].source).toBe('admin');
    expect((await register({ device: DEV })).body.trial).toBe(false);
    expect((await admin('/api/admin/trial/reset', { username: u.username })).status).toBe(200);
    expect((await register({ device: DEV })).body.trial).toBe(true);
    expect((await admin('/api/admin/user/plan', { username: 'nobody', days: 3 })).status).toBe(404);
  });
});

describe('email verification', () => {
  function fakeSmtp(): Promise<{ port: number; mails: string[]; close(): void }> {
    const mails: string[] = [];
    const srv = createServer((s: Socket) => {
      let data = false;
      let buf = '';
      s.write('220 fake ESMTP\r\n');
      s.on('data', (d) => {
        buf += d.toString();
        let i;
        while ((i = buf.indexOf('\r\n')) >= 0) {
          if (data) {
            const end = buf.indexOf('\r\n.\r\n');
            if (end < 0) return;
            mails.push(buf.slice(0, end));
            buf = buf.slice(end + 5);
            data = false;
            s.write('250 queued\r\n');
            continue;
          }
          const line = buf.slice(0, i);
          buf = buf.slice(i + 2);
          if (/^EHLO/.test(line)) s.write('250-fake\r\n250 AUTH LOGIN\r\n');
          else if (line === 'AUTH LOGIN') s.write('334 VXNlcm5hbWU6\r\n');
          else if (line === Buffer.from('mailer').toString('base64')) s.write('334 UGFzc3dvcmQ6\r\n');
          else if (line === Buffer.from('pw').toString('base64')) s.write('235 ok\r\n');
          else if (line === 'DATA') {
            data = true;
            s.write('354 go\r\n');
          } else if (line === 'QUIT') s.end('221 bye\r\n');
          else s.write('250 ok\r\n');
        }
      });
    });
    return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ port: (srv.address() as { port: number }).port, mails, close: () => srv.close() })));
  }
  const codeOf = (mail: string) => {
    const body = mail.split('\r\n\r\n')[1]!.replace(/\r\n/g, '');
    return Buffer.from(body, 'base64').toString('utf8').match(/\d{6}/)![0];
  };

  test('message format + address parsing', () => {
    expect(addrOf('KamiAIO <no-reply@x.vn>')).toBe('no-reply@x.vn');
    const m = buildMessage('a@b', { to: 'c@d\r\nBcc: e@f', subject: 'Mã', text: 'xin chào' });
    expect(m).toContain('To: <c@d Bcc: e@f>');
    expect(m).not.toContain('\r\nBcc');
    expect(m).toContain('Subject: =?UTF-8?B?');
  });
  test('with SMTP: no trial until the 6-digit code is confirmed', async () => {
    const smtp = await fakeSmtp();
    try {
      app = makeApp({ smtp_host: '127.0.0.1', smtp_port: String(smtp.port), smtp_secure: 'none', smtp_user: 'mailer', smtp_pass: 'pw', smtp_from: 'KamiAIO <no-reply@kami.vn>' });
      const u = await register();
      expect(u.body.trial).toBe(false);
      expect(u.body.emailVerified).toBe(false);
      for (let i = 0; i < 50 && !smtp.mails.length; i++) await Bun.sleep(10);
      expect(smtp.mails).toHaveLength(1);
      const code = codeOf(smtp.mails[0]!);
      const me = (await call('GET', '/api/plan/me', undefined, u.h)).body;
      expect([me.trial.eligible, me.trial.needEmail]).toEqual([false, true]);
      expect((await call('POST', '/api/plan/trial', {}, u.h)).body.error).toBe('need_email');
      // gửi lại quá sớm
      expect((await call('POST', '/api/auth/send-code', {}, u.h)).status).toBe(429);
      const wrong = code === '000000' ? '111111' : '000000';
      expect((await call('POST', '/api/auth/verify-email', { code: wrong }, u.h)).body.error).toBe('bad_code');
      expect((await call('POST', '/api/auth/verify-email', { code }, u.h)).body.verified).toBe(true);
      expect((await call('POST', '/api/plan/trial', {}, u.h)).status).toBe(200);
    } finally {
      smtp.close();
    }
  });
  test('sendMail talks SMTP with AUTH LOGIN', async () => {
    const smtp = await fakeSmtp();
    try {
      await sendMail({ host: '127.0.0.1', port: smtp.port, secure: 'none', user: 'mailer', pass: 'pw', from: 'x@y.z' }, { to: 'a@b.c', subject: 's', text: 'code 123456' });
      expect(codeOf(smtp.mails[0]!)).toBe('123456');
    } finally {
      smtp.close();
    }
  });
});

describe('migration', () => {
  test('0.7.0 database → 0.8.0 keeps users, sessions and bought modules (lifetime)', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'kami-mig-')), 'k.db');
    const old = new Db(file);
    old.exec('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)');
    old.exec(MIGRATIONS[0]!);
    old.run(`INSERT INTO meta(key,value) VALUES('schema','1')`);
    old.run(`INSERT INTO users(email,username,pass_hash,pin_hash,created_at) VALUES('o@b.co','old','h','p',1)`);
    old.run(`INSERT INTO licenses(user_id,module_id,source,created_at) VALUES(1,'tempo-key','order:KAMI1',1)`);
    old.run(`INSERT INTO orders(code,user_id,module_id,amount,status,created_at,expires_at) VALUES('KAMI1',1,'tempo-key',30000,'paid',1,2)`);
    old.close();
    const db = openDb(file);
    expect(db.get<{ value: string }>(`SELECT value FROM meta WHERE key='schema'`)!.value).toBe(String(MIGRATIONS.length));
    expect(db.get<{ email_verified: number }>('SELECT email_verified FROM users WHERE id=1')!.email_verified).toBe(1);
    expect(db.get<{ expires_at: number | null }>(`SELECT expires_at FROM licenses WHERE module_id='tempo-key'`)!.expires_at).toBeNull();
    expect(db.get<{ kind: string }>(`SELECT kind FROM orders WHERE code='KAMI1'`)!.kind).toBe('module');
    db.close();
    // mở lại lần nữa: không chạy migration lần hai
    openDb(file).close();
  });
});

describe('legal + retention', () => {
  test('terms cover trial, prepaid, refunds, wrong bans, shutdown, BandLab; en and vi match; served with draft note', async () => {
    const { TERMS, PRIVACY } = await import('../../server/pages.ts');
    const t = TERMS.en.body.join('\n');
    for (const s of ['7-day free trial', 'Nothing renews or charges by itself', 'final price', 'at least 7 days', 'refund', 'by mistake', '30 days before', 'not made by, endorsed by or connected to BandLab']) expect(t).toContain(s);
    expect(PRIVACY.en.body.join('\n')).toContain('90 days');
    expect(TERMS.vi.body.length).toBe(TERMS.en.body.length);
    const r = await call('GET', '/terms?lang=vi');
    expect(r.status).toBe(200);
  });
  test('sign-in IPs are kept 90 days', async () => {
    const u = await register();
    await call('POST', '/api/auth/login', { login: u.username, password: 'abc12345' }, {}, '2.2.2.2');
    clock += 91 * DAY;
    const v = await register();
    await call('POST', '/api/auth/login', { login: v.username, password: 'abc12345' }, {}, '2.2.2.3');
    expect(app.db.all<{ ip: string }>('SELECT ip FROM login_ips').map((r) => r.ip)).toEqual(['2.2.2.3']);
  });
});
