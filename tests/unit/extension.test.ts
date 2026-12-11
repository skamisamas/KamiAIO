import { describe, expect, test } from 'bun:test';
import { Assembler, chunks, fromBase64, isTicketUrl, mimeOf, parsePort, shouldSend, toBase64, trackName } from '../../extension/src/logic.ts';
import { Tickets, parseFileReadUrl } from '../../agent/tickets.ts';

describe('extension logic', () => {
  test('shouldSend: first, play/pause, seek, heartbeat', () => {
    const play = { playing: true, timeSec: 10, bpm: 120 };
    expect(shouldSend(null, play, 0)).toBe(true);
    const last = { state: play, at: 0 };
    expect(shouldSend(last, { ...play, timeSec: 10.5 }, 500)).toBe(false); // đúng dự đoán
    expect(shouldSend(last, { ...play, timeSec: 30 }, 500)).toBe(true); // tua
    expect(shouldSend(last, { ...play, playing: false }, 100)).toBe(true);
    expect(shouldSend(last, { ...play, bpm: 90 }, 100)).toBe(true);
    expect(shouldSend(last, { ...play, timeSec: 11 }, 1000)).toBe(true); // nhắc lại mỗi 1 s
    const paused = { state: { playing: false, timeSec: 5 }, at: 0 };
    expect(shouldSend(paused, { playing: false, timeSec: 5 }, 2000)).toBe(false);
    expect(shouldSend(paused, { playing: false, timeSec: 5 }, 3000)).toBe(true);
  });

  test('port + ticket url', () => {
    expect(parsePort('17321')).toBe(17321);
    expect(parsePort(' 8080 ')).toBe(8080);
    expect(parsePort('80')).toBeNull();
    expect(parsePort('abc')).toBeNull();
    expect(parsePort(70000)).toBeNull();
    const tk = 'A'.repeat(43);
    expect(isTicketUrl(`http://127.0.0.1:17321/dl/${tk}`, 17321)).toBe(true);
    expect(isTicketUrl(`http://127.0.0.1:17321/dl/${tk}`, 17322)).toBe(false);
    expect(isTicketUrl(`https://evil.example/dl/${tk}`, 17321)).toBe(false);
    expect(isTicketUrl(`http://127.0.0.1:17321/api/files/karaoke/read?path=x`, 17321)).toBe(false);
  });

  test('chunks round-trip through base64', () => {
    const bytes = new Uint8Array(2_500_003).map((_, i) => (i * 7) & 255);
    const parts = [...chunks(bytes, 1024 * 1024)];
    expect(parts.length).toBe(3);
    const a = new Assembler(bytes.length);
    for (const p of parts.reverse()) a.add(p.offset, p.data);
    expect(a.done()).toBe(true);
    expect(a.bytes).toEqual(bytes);
    expect(fromBase64(toBase64(new Uint8Array([0, 255, 1])))).toEqual(new Uint8Array([0, 255, 1]));
    expect(() => new Assembler(2).add(1, toBase64(new Uint8Array(4)))).toThrow();
  });

  test('names', () => {
    expect(trackName('Demo Song.wav')).toBe('Demo Song');
    expect(trackName('')).toBe('KamiAIO');
    expect(mimeOf('a.WAV')).toBe('audio/wav');
    expect(mimeOf('a.xyz')).toBe('application/octet-stream');
  });
});

describe('agent tickets', () => {
  test('one use, expiry', () => {
    let now = 0;
    const t = new Tickets(() => now);
    const a = t.issue('/x/a.wav', 'a.wav', 1000);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(t.take(a)).toEqual({ abs: '/x/a.wav', name: 'a.wav' });
    expect(t.take(a)).toBeNull();
    const b = t.issue('/x/b.wav', 'b.wav', 1000);
    now = 1001;
    expect(t.take(b)).toBeNull();
    t.issue('/x/c', 'c', 10);
    now = 2000;
    expect(t.size()).toBe(0);
  });

  test('parseFileReadUrl', () => {
    expect(parseFileReadUrl('/api/files/karaoke/read?path=Song%20A%2Fa.wav')).toEqual({ mod: 'karaoke', path: 'Song A/a.wav' });
    expect(parseFileReadUrl('http://127.0.0.1:1/api/files/karaoke/read?path=a')).toEqual({ mod: 'karaoke', path: 'a' });
    expect(parseFileReadUrl('/api/files/karaoke/write?path=a')).toBeNull();
    expect(parseFileReadUrl('/api/files/karaoke/read')).toBeNull();
    expect(parseFileReadUrl(42)).toBeNull();
  });
});
