import { describe, expect, test } from 'bun:test';
import { browserCandidates, chunks, findBrowser, isBandlabUrl, mimeOf, parseDevToolsActivePort, parsePageMessage, shouldSend, trackName } from '../../agent/bandlab/logic.ts';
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
    expect(parsePageMessage('{"type":"ready","studio":true}')).toEqual({ type: 'ready', studio: true });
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
});
