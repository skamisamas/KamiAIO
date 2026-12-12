import { describe, expect, test } from 'bun:test';
import { BANDLAB_LOGIN, BANDLAB_STUDIO, browserArgs, isGoogleSignInRejected, loginArgs, browserCandidates, chunks, DOCK_MAX_FILES, dockView, findBrowser, isBandlabUrl, mimeOf, parseDevToolsActivePort, parseLayout, parsePageMessage, sanitizeDock, shouldSend, trackName } from '../../agent/bandlab/logic.ts';
import { pageScript } from '../../agent/bandlab/bundle.ts';

describe('bandlab bridge logic', () => {
  test('shouldSend: first, play/pause, seek, heartbeat', () => {
    const play = { playing: true, timeSec: 10, bpm: 120 };
    expect(shouldSend(null, play, 0)).toBe(true);
    const last = { state: play, at: 0 };
    expect(shouldSend(last, { ...play, timeSec: 10.5 }, 500)).toBe(false);
    expect(shouldSend(last, { ...play, timeSec: 30 }, 500)).toBe(true);
    expect(shouldSend(last, { ...play, playing: false }, 100)).toBe(true);
    expect(shouldSend(last, { ...play, bpm: 90 }, 100)).toBe(true);
    expect(shouldSend(last, { ...play, timeSec: 11 }, 1000)).toBe(true);
    const paused = { state: { playing: false, timeSec: 5 }, at: 0 };
    expect(shouldSend(paused, { playing: false, timeSec: 5 }, 2000)).toBe(false);
    expect(shouldSend(paused, { playing: false, timeSec: 5 }, 3000)).toBe(true);
  });

  test('page messages are validated', () => {
    expect(parsePageMessage('{"type":"ready","studio":true}')).toEqual({ type: 'ready', studio: true, broken: [], project: null });
    expect(parsePageMessage('{"type":"ready","studio":true,"project":{"id":"rev-42","name":"Beat"}}')).toEqual({ type: 'ready', studio: true, broken: [], project: { id: 'rev-42', name: 'Beat' } });
    expect(parsePageMessage('{"type":"ready","studio":false,"broken":["EditorState",3]}')).toEqual({ type: 'ready', studio: false, broken: ['EditorState'], project: null });
    expect(parsePageMessage('{"type":"dock","action":"send","index":2}')).toEqual({ type: 'dock', action: 'send', index: 2 });
    expect(parsePageMessage('{"type":"dock","action":"send","index":99}')).toBeNull();
    expect(parsePageMessage('{"type":"dock","action":"send","index":1.5}')).toBeNull();
    expect(parsePageMessage('{"type":"dock","action":"open"}')).toEqual({ type: 'dock', action: 'open' });
    expect(parsePageMessage('{"type":"dock","action":"eval"}')).toBeNull();
    expect(parsePageMessage('{"type":"transport","state":{"playing":true,"timeSec":"3.5","bpm":0}}')).toEqual({ type: 'transport', state: { playing: true, timeSec: 3.5, bpm: undefined } });
    expect(parsePageMessage('{"type":"transport","state":{"timeSec":"x"}}')).toBeNull();
    expect(parsePageMessage('{"type":"result","id":"c1","ok":false,"error":"no"}')).toEqual({ type: 'result', id: 'c1', ok: false, error: 'no' });
    expect(parsePageMessage('{"type":"evil"}')).toBeNull();
    expect(parsePageMessage('not json')).toBeNull();
  });

  test('urls + DevToolsActivePort', () => {
    expect(isBandlabUrl('https://www.bandlab.com/studio')).toBe(true);
    expect(isBandlabUrl('https://bandlab.com/')).toBe(true);
    expect(isBandlabUrl('http://www.bandlab.com/')).toBe(false);
    expect(isBandlabUrl('https://bandlab.com.evil.example/')).toBe(false);
    expect(parseDevToolsActivePort('9222\n/devtools/browser/abc-123\n')).toEqual({ port: 9222, path: '/devtools/browser/abc-123' });
    expect(parseDevToolsActivePort('x\n/devtools/browser/a')).toBeNull();
    expect(parseDevToolsActivePort('9222\n/json')).toBeNull();
  });

  test('browser lookup order', () => {
    const env = { ProgramFiles: 'C:\\PF', 'ProgramFiles(x86)': 'C:\\PF86', LOCALAPPDATA: 'C:\\L' };
    expect(browserCandidates(env).map((c) => c.name)).toEqual(['Chrome', 'Chrome', 'Chrome', 'Edge', 'Edge', 'Cốc Cốc']);
    const edge = 'C:\\PF86\\Microsoft\\Edge\\Application\\msedge.exe';
    expect(findBrowser('default', env, (p) => p === edge, 'win32')).toEqual({ name: 'Edge', path: edge });
    expect(findBrowser('D:\\my.exe', env, (p) => p === 'D:\\my.exe' || p === edge, 'win32')?.path).toBe('D:\\my.exe');
    expect(findBrowser('default', { ...env, KAMI_BROWSER: '/x/chrome' }, (p) => p === '/x/chrome', 'linux')?.path).toBe('/x/chrome');
    expect(findBrowser('default', env, () => false, 'win32')).toBeNull();
  });

  test('chunks + names', () => {
    const bytes = new Uint8Array(5_000_001).map((_, i) => (i * 7) & 255);
    const parts = [...chunks(bytes, 2 * 1024 * 1024)];
    expect(parts.length).toBe(3);
    expect(Buffer.concat(parts.map((p) => Buffer.from(p, 'base64'))).equals(Buffer.from(bytes))).toBe(true);
    expect(trackName('Demo Song.wav')).toBe('Demo Song');
    expect(trackName('')).toBe('KamiAIO');
    expect(mimeOf('a.WAV')).toBe('audio/wav');
    expect(mimeOf('a.xyz')).toBe('application/octet-stream');
  });

  test('page script bundles to one browser script', () => {
    const js = pageScript();
    expect(js).toContain('__kamiRun');
    expect(js.startsWith('(()=>{')).toBe(true);
    expect(js).not.toMatch(/\bimport\s*[{(*]/);
    expect(js.length).toBeLessThan(20_000);
  });

  test('page script builds no bridge outside https://*.bandlab.com', () => {
    const run = (href: string) => {
      const u = new URL(href);
      const w: Record<string, unknown> = {};
      const fakeWindow = new Proxy(w, { get: (t, k) => (k === 'top' ? fakeWindow : t[k as string]), set: (t, k, v) => ((t[k as string] = v), true) });
      // eslint-disable-next-line no-new-func
      // hẹn giờ / DOM giả: không để việc của page script chạy tiếp sau test
      const noop = () => 0;
      const doc = { readyState: 'loading', addEventListener: noop, querySelector: () => null, querySelectorAll: () => [] };
      try {
        new Function('window', 'globalThis', 'location', 'document', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'MutationObserver', pageScript())(
          fakeWindow, fakeWindow, u, doc, noop, noop, noop, class { observe() {} disconnect() {} },
        );
      } catch { /* DOM thiếu: bỏ qua */ }
      return w;
    };
    expect(typeof run('https://www.bandlab.com/studio').__kamiChunk).toBe('function');
    expect(run('https://evil.example/').__kamiChunk).toBeUndefined();
    expect(run('http://www.bandlab.com/').__kamiChunk).toBeUndefined();
    expect(run('https://bandlab.com.evil.example/').__kamiChunk).toBeUndefined();
  });

  test('dock state is cleaned before it reaches BandLab', () => {
    const d = sanitizeDock({
      enabled: true,
      owner: 'Karaoke',
      line: 'Hello\u0000 world',
      next: 'x'.repeat(500),
      files: [
        { module: 'karaoke', path: 'Demo/Demo.wav', name: 'Demo.wav' },
        { module: 'Bad Id', path: 'a.wav' },
        { module: 'karaoke', path: '../config.txt' },
        { module: 'karaoke', path: 'b.wav' },
        'nope',
      ],
      labels: { send: 'Gửi', evil: '<img>', open: 5 },
    });
    expect(d.enabled).toBe(true);
    expect(d.line).toBe('Hello  world');
    expect(d.next.length).toBe(200);
    expect(d.files).toEqual([
      { module: 'karaoke', path: 'Demo/Demo.wav', name: 'Demo.wav' },
      { module: 'karaoke', path: 'b.wav', name: 'b.wav' },
    ]);
    expect(d.labels).toEqual({ send: 'Gửi' });
    // trang chỉ thấy tên file, không thấy đường dẫn trên máy
    expect(JSON.stringify(dockView(d))).not.toContain('Demo/Demo.wav');
    expect(dockView(d).files).toEqual([{ name: 'Demo.wav' }, { name: 'b.wav' }]);
    expect(sanitizeDock(null).enabled).toBe(false);
    expect(sanitizeDock({ files: Array.from({ length: 20 }, (_, i) => ({ module: 'k', path: `${i}.wav` })) }).files.length).toBe(DOCK_MAX_FILES);
  });

  test('window layout requests are checked', () => {
    expect(parseLayout({ left: 10.4, top: 0, width: 900, height: 700 })).toEqual({ left: 10, top: 0, width: 900, height: 700, windowState: 'normal' });
    expect(parseLayout({ state: 'maximized' })).toEqual({ windowState: 'maximized' });
    expect(parseLayout({ state: 'fullscreen', left: 1 })).toEqual({ windowState: 'fullscreen' });
    expect(parseLayout({ state: 'weird' })).toBeNull();
    expect(parseLayout({ left: 0, top: 0, width: 50, height: 700 })).toBeNull();
    expect(parseLayout({ left: 'a', top: 0, width: 900, height: 700 })).toBeNull();
    expect(parseLayout(null)).toBeNull();
  });

  test('browser opens BandLab as an app window with its own profile', () => {
    const a = browserArgs({ exe: 'chrome.exe', profileDir: 'C:\\p', app: true });
    expect(a[0]).toBe('chrome.exe');
    expect(a).toContain('--remote-debugging-port=0');
    expect(a).toContain('--user-data-dir=C:\\p');
    expect(a.at(-1)).toBe(`--app=${BANDLAB_STUDIO}`);
    expect(browserArgs({ exe: 'c', profileDir: 'p', app: false, extra: ['--x'] }).slice(-2)).toEqual(['--x', BANDLAB_STUDIO]);
  });
});

describe('BandLab login window', () => {
  test('same profile, no remote debugging, no app mode (Google refuses sign-in in a controlled browser)', () => {
    const a = loginArgs({ exe: 'chrome.exe', profileDir: 'C:\\p' });
    expect(a[0]).toBe('chrome.exe');
    expect(a).toContain('--user-data-dir=C:\\p');
    expect(a.some((x) => x.startsWith('--remote-debugging'))).toBe(false);
    expect(a.some((x) => x.startsWith('--app'))).toBe(false);
    expect(a.at(-1)).toBe(BANDLAB_LOGIN);
  });

  test('detects Google "Couldn\'t sign you in" page', () => {
    expect(isGoogleSignInRejected('https://accounts.google.com/v3/signin/rejected?continue=x')).toBe(true);
    expect(isGoogleSignInRejected('https://accounts.google.com/signin/v2/deniedsigninrejected?x=1')).toBe(true);
    expect(isGoogleSignInRejected('https://accounts.google.com/v3/signin/identifier')).toBe(false);
    expect(isGoogleSignInRejected('https://evil.example/v3/signin/rejected')).toBe(false);
  });
});
