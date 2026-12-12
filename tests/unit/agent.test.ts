import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startAgent, type AgentHandle } from '../../agent/index.ts';
import { FileSpace } from '../../agent/files.ts';
import type { AgentConfig } from '../../agent/config.ts';

let agent: AgentHandle;
let base: string;
let home: string;

beforeAll(async () => {
  const root = mkdtempSync(join(tmpdir(), 'kami-agent-'));
  home = join(root, 'home');
  const install = join(root, 'install');
  const modDir = join(install, 'modules', 'karaoke');
  mkdirSync(join(modDir, 'lang'), { recursive: true });
  mkdirSync(join(install, 'lang'), { recursive: true });
  writeFileSync(join(modDir, 'manifest.json'), JSON.stringify({ id: 'karaoke', version: '0.1.0', name: 'karaoke.name', description: 'd', icon: 'mic', entry: 'main.gd', minApp: '0.1.0', menu: [] }));
  writeFileSync(join(modDir, 'main.gd'), 'extends RefCounted\n');
  writeFileSync(join(modDir, 'lang', 'en.json'), JSON.stringify({ karaoke: { name: 'Karaoke' } }));
  writeFileSync(join(install, 'lang', 'en.json'), JSON.stringify({ $lang: 'English', app: { title: 'KamiAIO' } }));
  writeFileSync(join(install, 'lang', 'vi.json'), JSON.stringify({ $lang: 'Tiếng Việt', app: { title: 'KamiAIO VN' } }));
  const cfg: AgentConfig = {
    homeDir: home, configFile: join(home, 'config.txt'), dataDir: home, installDir: install, port: 0, hostUrl: 'embedded',
    lang: 'en', browser: 'default', ffmpegPath: 'ffmpeg', audioSampleRate: 44100, mp3Bitrate: '128k',
  };
  mkdirSync(home, { recursive: true });
  writeFileSync(cfg.configFile, 'port = 0\n');
  agent = await startAgent(cfg);
  base = `http://127.0.0.1:${agent.port}`;
});

afterAll(() => agent?.stop());

async function api(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : typeof body === 'string' || body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body),
  });
  const ct = res.headers.get('content-type') ?? '';
  return { status: res.status, body: ct.includes('json') ? ((await res.json()) as any) : await res.text(), res };
}

async function waitOnline() {
  for (let i = 0; i < 50; i++) {
    if ((await api('GET', '/api/status')).body.online) return;
    await Bun.sleep(100);
  }
  throw new Error('agent never came online');
}

describe('agent', () => {
  test('no web UI; status; rejects foreign origin/host', async () => {
    expect((await api('GET', '/')).status).toBe(404);
    await waitOnline();
    const s = await api('GET', '/api/status');
    expect(s.body.loggedIn).toBe(false);
    expect((await api('POST', '/api/settings', {}, { origin: 'https://evil.example' })).status).toBe(403);
    const r = await fetch(base + '/api/status', { headers: { host: 'evil.example' } });
    expect(r.status).toBe(421);
  });

  test('languages merge app + module, list from files', async () => {
    const l = await api('GET', '/api/lang');
    expect(l.body.list.map((x: any) => x.code)).toEqual(['en', 'vi']);
    expect((await api('GET', '/api/lang/en')).body['karaoke.name']).toBe('Karaoke');
    expect((await api('GET', '/api/lang/vi')).body['app.title']).toBe('KamiAIO VN');
    expect(existsSync(join(home, 'lang', '_reference_en.json'))).toBe(true);
  });

  test('register through agent keeps token private', async () => {
    const r = await api('POST', '/api/auth/register', { email: 'a@b.co', username: 'kami', password: 'abc12345', pin: '482913' });
    expect(r.status).toBe(201);
    expect(r.body.token).toBeUndefined();
    const s = await api('GET', '/api/status');
    expect(s.body.loggedIn).toBe(true);
    expect(s.body.unlocked).toBe(true);
    const mods = await api('GET', '/api/modules');
    expect(mods.body[0].manifest.id).toBe('karaoke');
    expect(mods.body[0].allowed).toBe(true);
    expect(existsSync(join(mods.body[0].dir, 'main.gd'))).toBe(true);
    expect((await fetch(base + '/modules/karaoke/main.gd')).status).toBe(404);
  });

  test('file space: paths stay inside the module folder', () => {
    const fs = new FileSpace(home, 'karaoke');
    expect(fs.resolve('Song A/lyrics.lrc')).toBe(join(home, 'Karaoke', 'Song A', 'lyrics.lrc'));
    expect(fs.resolve('../evil.txt')).toBeNull();
    expect(fs.resolve('Song A/../..')).toBeNull();
    expect(fs.root).toBe(join(home, 'Karaoke'));
  });

  test('lock with PIN blocks features until unlocked', async () => {
    await api('POST', '/api/auth/lock', {});
    expect((await api('POST', '/api/modules/karaoke/enable', {})).status).toBe(403);
    expect((await api('POST', '/api/auth/pin', { pin: '000000' })).status).toBe(401);
    expect((await api('POST', '/api/auth/pin', { pin: '482913' })).status).toBe(200);
    expect((await api('POST', '/api/modules/karaoke/enable', {})).status).toBe(200);
  });

  test('extract audio from mp4 with ffmpeg', async () => {
    const st = await api('GET', '/api/status');
    if (!st.body.ffmpeg) return; // không có ffmpeg trên máy test
    mkdirSync(join(home, 'Karaoke', 'Song A'), { recursive: true });
    const mp4 = join(home, 'Karaoke', 'Song A', 'video.mp4');
    const gen = Bun.spawnSync(['ffmpeg', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=2', '-shortest', '-c:v', 'libx264', '-c:a', 'aac', mp4], { stderr: 'ignore' });
    expect(gen.exitCode).toBe(0);
    const j = await api('POST', '/api/tools/extract-audio', { module: 'karaoke', input: 'Song A/video.mp4', outDir: 'Song A', baseName: 'Song A' });
    expect(j.status).toBe(202);
    let job: any;
    for (let i = 0; i < 100; i++) {
      job = (await api('GET', `/api/jobs/${j.body.id}`)).body;
      if (job.state === 'done' || job.state === 'error') break;
      await Bun.sleep(100);
    }
    expect(job.state).toBe('done');
    expect(job.result.wav).toBe('Song A/Song A.wav');
    expect(existsSync(join(home, 'Karaoke', 'Song A', 'Song A.mp3'))).toBe(true);
  }, 20000);
  test('connectors: bandlab is internal (file read by agent), others relay over WS', async () => {
    const wsUrl = base.replace('http', 'ws') + '/ws';
    const open = (origin: string) =>
      new Promise<WebSocket>((res, rej) => {
        const w = new WebSocket(wsUrl, (origin ? { headers: { origin } } : undefined) as any);
        w.onopen = () => res(w);
        w.onerror = rej;
      });
    const next = (w: WebSocket, type: string) =>
      new Promise<any>((res) => {
        const h = (e: MessageEvent) => {
          const m = JSON.parse(String(e.data));
          if (m.type === type) {
            w.removeEventListener('message', h);
            res(m);
          }
        };
        w.addEventListener('message', h);
      });
    // trang web lạ (kể cả BandLab) không được mở WS
    const bad = new WebSocket(wsUrl, { headers: { origin: 'https://www.bandlab.com' } } as any);
    expect(await new Promise((r) => { bad.onerror = () => r('err'); bad.onopen = () => r('open'); })).toBe('err');

    mkdirSync(join(home, 'Karaoke', 'Song A'), { recursive: true });
    writeFileSync(join(home, 'Karaoke', 'Song A', 'Song A.wav'), 'RIFF-demo-bytes');
    const ui = await open(''); // app KamiAIO: không có Origin
    ui.send(JSON.stringify({ type: 'hello', role: 'ui', name: 'app' }));
    expect((await next(ui, 'connectors')).list).toEqual([]);
    // BandLab chưa mở
    ui.send(JSON.stringify({ type: 'command', target: 'bandlab', command: 'importFile', id: 'c0', args: { module: 'karaoke', path: 'Song A/Song A.wav', name: 'Song A.wav' } }));
    expect((await next(ui, 'result')).error).toBe('err.noConnector');
    // đường dẫn ra ngoài thư mục module → từ chối trước khi đọc
    ui.send(JSON.stringify({ type: 'command', target: 'bandlab', command: 'importFile', id: 'c1', args: { module: 'karaoke', path: '../config.txt' } }));
    expect((await next(ui, 'result')).error).toBe('err.notFound');
    expect((await api('GET', '/api/bandlab')).body).toMatchObject({ running: false, connected: false });

    // connector khác qua WS: lệnh chuyển đi, kết quả về đúng app đã gửi
    const ext = await open('');
    const listed = next(ui, 'connectors');
    ext.send(JSON.stringify({ type: 'hello', role: 'connector', name: 'other' }));
    expect((await listed).list.map((c: any) => c.name)).toEqual(['other']);
    const got = next(ext, 'command');
    ui.send(JSON.stringify({ type: 'command', target: 'other', command: 'play', id: 'c2' }));
    expect((await got).command).toBe('play');
    const res = next(ui, 'result');
    ext.send(JSON.stringify({ type: 'result', id: 'c2', ok: true }));
    expect(await res).toMatchObject({ id: 'c2', ok: true });
    ext.send(JSON.stringify({ type: 'ping' }));
    await next(ext, 'ping');
    ui.close();
    ext.close();
  });
  test('a web page cannot log out or lock with a plain GET (no Origin)', async () => {
    for (const a of ['logout', 'lock', 'pin', 'login']) expect((await api('GET', `/api/auth/${a}`)).status).toBe(405);
  });
});

describe('0.8.0 membership in the agent', () => {
  test('register through the app gets the trial; plan info passes through', async () => {
    const s = await api('GET', '/api/status');
    expect(s.body.plans).toHaveLength(1);
    expect(s.body.plans[0]).toMatchObject({ id: 'bandlab', source: 'trial' });
    const p = await api('GET', '/api/plan');
    expect(p.status).toBe(200);
    expect(p.body.trial.used).toBe(true);
    expect(p.body.options.map((o: any) => o.id)).toEqual(['m1', 'm3', 'm6']);
    expect((await api('GET', '/api/plans')).body.tiers.every((t: any) => !t.available)).toBe(true);
    // GET không được thay đổi gì
    expect((await api('GET', '/api/plan/trial')).status).toBe(404);
  });
});

describe('device id', () => {
  test('hash of MachineGuid + app salt, never the raw id', async () => {
    const { deviceHash, parseMachineGuid } = await import('../../agent/device.ts');
    const out = '\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography\r\n    MachineGuid    REG_SZ    3f2504e0-4f89-11d3-9a0c-0305e82c3301\r\n';
    const g = parseMachineGuid(out)!;
    expect(g).toBe('3f2504e0-4f89-11d3-9a0c-0305e82c3301');
    expect(deviceHash(g)).toMatch(/^[a-f0-9]{64}$/);
    expect(deviceHash(g)).toBe(deviceHash(g.toUpperCase()));
    expect(deviceHash(g)).not.toContain('3f2504e0');
    expect(parseMachineGuid('nothing')).toBeNull();
  });
  test('modules of a plan are locked without the plan; KamiApps are not loaded as modules', async () => {
    const { ModuleStore } = await import('../../agent/modules.ts');
    const root = mkdtempSync(join(tmpdir(), 'kami-mods-'));
    const mk = (id: string, extra: Record<string, unknown>) => {
      mkdirSync(join(root, 'b', id), { recursive: true });
      writeFileSync(join(root, 'b', id, 'manifest.json'), JSON.stringify({ id, version: '1.0.0', name: 'n', description: 'd', icon: 'x', entry: 'main.gd', minApp: '0.1.0', menu: [], ...extra }));
      writeFileSync(join(root, 'b', id, 'main.gd'), 'extends RefCounted\n');
    };
    mk('karaoke', {});
    mk('audio-tools', { plan: 'bandlab' });
    mk('mixer', { kind: 'kamiapp' });
    const store = new ModuleStore(join(root, 'b'), join(root, 'i'), join(root, 'state.json'));
    const allowed = (owned: string[]) => Object.fromEntries(store.list(owned).map((m) => [m.manifest.id, m.allowed]));
    expect(allowed([])).toEqual({ 'audio-tools': false, karaoke: true });
    expect(allowed(['audio-tools'])).toEqual({ 'audio-tools': true, karaoke: true });
  });
});
