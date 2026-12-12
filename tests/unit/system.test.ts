// 0.6.0: log che bí mật + xoay vòng, chạy cùng Windows, dung lượng, dọn file tạm, xuất / nhập cài đặt.
import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { redact, RotatingLog } from '../../agent/log.ts';
import { autostartArgs, cleanup, cleanupTargets, diskUsage, exportAgentSettings, isCleanupPath, parseAutostart, sanitizeImport } from '../../agent/system.ts';

describe('redact', () => {
  test('hides tokens, keys, PINs, passwords, bearer and long numbers', () => {
    const s = redact('login {"username":"kami","password":"hunter22","pin":"123456"} token=abc.def Authorization: Bearer xyzxyzxyz123 acct 0123456789012 admin_key = s3cr3t');
    expect(s).not.toContain('hunter22');
    expect(s).not.toContain('123456"');
    expect(s).not.toContain('abc.def');
    expect(s).not.toContain('xyzxyzxyz123');
    expect(s).not.toContain('0123456789012');
    expect(s).not.toContain('s3cr3t');
    expect(s).toContain('"username":"kami"');
  });
  test('keeps ordinary text, ports and short numbers', () => {
    expect(redact('[agent] KamiAIO 0.6.0 → http://127.0.0.1:17321/')).toBe('[agent] KamiAIO 0.6.0 → http://127.0.0.1:17321/');
    expect(redact('job 42 done in 1500 ms')).toBe('job 42 done in 1500 ms');
  });
  test('hides JWT-looking values anywhere', () => {
    expect(redact('got eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJlMTIz ok')).toBe('got *** ok');
  });
});

describe('RotatingLog', () => {
  test('rotates at maxBytes and keeps N files, redacted', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kami-log-'));
    const log = new RotatingLog(dir, { name: 'agent', maxBytes: 300, files: 3 });
    for (let i = 0; i < 40; i++) log.write('info', `line ${i} token=secret${i}`);
    const files = readdirSync(dir).sort();
    expect(files).toEqual(['agent.1.log', 'agent.2.log', 'agent.log']);
    const all = files.map((f) => readFileSync(join(dir, f), 'utf8')).join('');
    expect(all).not.toContain('secret');
    expect(all).toContain('line 39');
  });
});

describe('autostart', () => {
  test('reg arguments', () => {
    const add = autostartArgs('add', 'C:\\Program Files\\KamiAIO\\KamiAIO.exe');
    expect(add.slice(0, 2)).toEqual(['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run']);
    expect(add).toContain('"C:\\Program Files\\KamiAIO\\KamiAIO.exe" -- --tray');
    expect(autostartArgs('delete')).toEqual(['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'KamiAIO', '/f']);
    expect(autostartArgs('query')[0]).toBe('query');
  });
  test('parse reg query output', () => {
    const out = '\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\r\n    KamiAIO    REG_SZ    "C:\\KamiAIO\\KamiAIO.exe" -- --tray\r\n';
    expect(parseAutostart(out)).toBe(true);
    expect(parseAutostart('ERROR: The system was unable to find the specified registry key or value.')).toBe(false);
  });
});

describe('disk + cleanup', () => {
  const mk = () => {
    const root = mkdtempSync(join(tmpdir(), 'kami-disk-'));
    const put = (rel: string, bytes: number) => {
      mkdirSync(join(root, rel, '..'), { recursive: true });
      writeFileSync(join(root, rel), Buffer.alloc(bytes));
    };
    put('Karaoke/Song A/song.json', 100);
    put('Karaoke/Song A/.kami-video-123/k.ass', 50);
    put('Sample Library/tmp/kick.flac', 400);
    put('Sample Library/Samples/kick.wav', 1000);
    put('Audio Tools/Output/mix.mp3', 300);
    put('logs/agent.log', 70);
    put('.kami/browser/Default/Cache/data_0', 500);
    put('.kami/browser/Default/Preferences', 10);
    return root;
  };
  test('usage per folder, biggest first; internal folders separate', () => {
    const root = mk();
    const u = diskUsage(root, { logs: join(root, 'logs'), browser: join(root, '.kami', 'browser') });
    expect(u.items.map((i) => i.name)).toEqual(['Sample Library', 'Audio Tools', 'Karaoke']);
    expect(u.total).toBe(1850);
    expect(u.extra.find((e) => e.name === 'logs')?.bytes).toBe(70);
    expect(u.extra.find((e) => e.name === 'browser')?.bytes).toBe(510);
  });
  test('finds only temp folders and browser caches, then removes them', () => {
    const root = mk();
    const browser = join(root, '.kami', 'browser');
    const t = cleanupTargets(root, browser).map((x) => x.name.slice(root.length + 1).replaceAll('\\', '/')).sort();
    expect(t).toEqual(['.kami/browser/Default/Cache', 'Karaoke/Song A/.kami-video-123', 'Sample Library/tmp']);
    const r = cleanup(root, browser);
    expect(r.removed).toBe(3);
    expect(r.bytes).toBe(950);
    expect(existsSync(join(root, 'Sample Library/Samples/kick.wav'))).toBe(true);
    expect(existsSync(join(root, '.kami/browser/Default/Preferences'))).toBe(true);
    expect(existsSync(join(root, 'Sample Library/tmp'))).toBe(false);
  });
  test('cleanup path guard', () => {
    expect(isCleanupPath('/data/X/tmp', ['/data'])).toBe(true);
    expect(isCleanupPath('/data/X/Samples', ['/data'])).toBe(false);
    expect(isCleanupPath('/other/tmp', ['/data'])).toBe(false);
    expect(isCleanupPath('/data/../tmp', ['/data'])).toBe(false);
    expect(isCleanupPath('/data', ['/data'])).toBe(false);
  });
});

describe('settings export / import', () => {
  test('export keeps only portable keys', () => {
    expect(exportAgentSettings({ lang: 'vi', browser: 'edge', mp3_bitrate: '320k', audio_sample_rate: '48000', host_url: 'https://x', port: '1' })).toEqual({
      lang: 'vi',
      browser: 'edge',
      mp3_bitrate: '320k',
      audio_sample_rate: '48000',
    });
    expect(exportAgentSettings({ browser: 'C:\\evil.exe' })).toEqual({});
  });
  test('import rejects unknown keys and bad values', () => {
    const r = sanitizeImport({ lang: 'VI', browser: 'C:\\evil.exe', mp3_bitrate: '999k', audio_sample_rate: 44100, host_url: 'http://evil', token: 'x' });
    expect(r.values).toEqual({ lang: 'vi', audio_sample_rate: '44100' });
    expect(r.skipped.sort()).toEqual(['browser', 'host_url', 'mp3_bitrate', 'token']);
    expect(sanitizeImport(null).values).toEqual({});
    expect(sanitizeImport(['lang']).values).toEqual({});
  });
});
