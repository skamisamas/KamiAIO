import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startAgent, type AgentHandle } from '../../agent/index.ts';
import type { AgentConfig } from '../../agent/config.ts';

let agent: AgentHandle;
let base: string;
let home: string;

beforeAll(async () => {
  const root = mkdtempSync(join(tmpdir(), 'kami-agent-'));
  home = join(root, 'home');
  const install = join(root, 'install');
  const modDir = join(install, 'app', 'modules', 'karaoke');
  mkdirSync(join(modDir, 'lang'), { recursive: true });
  mkdirSync(join(install, 'lang'), { recursive: true });
  writeFileSync(join(install, 'app', 'index.html'), '<!doctype html><title>KamiAIO</title>');
  writeFileSync(join(modDir, 'manifest.json'), JSON.stringify({ id: 'karaoke', version: '0.1.0', name: 'karaoke.name', description: 'd', icon: 'mic', entry: 'index.js', minApp: '0.1.0', menu: [] }));
  writeFileSync(join(modDir, 'index.js'), 'export default () => ({ routes: {} })');
  writeFileSync(join(modDir, 'lang', 'en.json'), JSON.stringify({ karaoke: { name: 'Karaoke' } }));
  writeFileSync(join(install, 'lang', 'en.json'), JSON.stringify({ $lang: 'English', app: { title: 'KamiAIO' } }));
  writeFileSync(join(install, 'lang', 'vi.json'), JSON.stringify({ $lang: 'Tiếng Việt', app: { title: 'KamiAIO VN' } }));
  const cfg: AgentConfig = {
    homeDir: home, configFile: join(home, 'config.txt'), dataDir: home, installDir: install, port: 0, hostUrl: 'embedded',
    lang: 'en', openBrowser: false, browser: 'default', ffmpegPath: 'ffmpeg', audioSampleRate: 44100, mp3Bitrate: '128k',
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
  test('serves UI + status + rejects foreign origin/host', async () => {
    expect((await api('GET', '/')).body).toContain('KamiAIO');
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
    expect((await fetch(base + '/modules/karaoke/index.js')).status).toBe(200);
  });

  test('files: write/read with range, traversal blocked', async () => {
    const w = await api('PUT', '/api/files/karaoke/write?path=Song A/lyrics.lrc', '[00:01.00]hello', { 'content-type': 'text/plain' });
    expect(w.body.ok).toBe(true);
    expect(existsSync(join(home, 'Karaoke', 'Song A', 'lyrics.lrc'))).toBe(true);
    const part = await fetch(base + '/api/files/karaoke/read?path=Song A/lyrics.lrc', { headers: { range: 'bytes=10-' } });
    expect(part.status).toBe(206);
    expect(await part.text()).toBe('hello');
    expect((await api('PUT', '/api/files/karaoke/write?path=../evil.txt', 'x')).status).toBe(400);
    expect((await api('GET', '/api/files/karaoke/list?path=Song A/../..')).status).toBe(400);
    expect((await api('GET', '/api/files/other-mod/list')).status).toBe(403);
    expect((await api('GET', '/api/files/karaoke/unique?path=&name=Song A')).body.name).toBe('Song A (2)');
  });

  test('lock with PIN blocks features until unlocked', async () => {
    await api('POST', '/api/auth/lock', {});
    expect((await api('GET', '/api/files/karaoke/list')).status).toBe(403);
    expect((await api('POST', '/api/auth/pin', { pin: '000000' })).status).toBe(401);
    expect((await api('POST', '/api/auth/pin', { pin: '482913' })).status).toBe(200);
    expect((await api('GET', '/api/files/karaoke/list')).status).toBe(200);
  });

  test('extract audio from mp4 with ffmpeg', async () => {
    const st = await api('GET', '/api/status');
    if (!st.body.ffmpeg) return; // không có ffmpeg trên máy test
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
});
