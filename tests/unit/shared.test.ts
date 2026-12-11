import { describe, expect, test } from 'bun:test';
import { parseLrc, serializeLrc } from '../../src/shared/lyrics/lrc.ts';
import { parseSrt, serializeSrt } from '../../src/shared/lyrics/srt.ts';
import {
  autoWords, findLineIndex, formatTime, fromPlainText, parseTime, shiftLyrics, sungChars,
} from '../../src/shared/lyrics/model.ts';
import { finishTap, startTap, tap, tapDone, undo } from '../../src/shared/lyrics/tap.ts';
import { estimateTime, smoothTime } from '../../src/shared/clock.ts';
import { checkEmail, checkPassword, checkPin, checkUsername, safeName } from '../../src/shared/validate.ts';
import { cfgBool, cfgInt, cfgOrderMap, parseConfig, setConfigLine } from '../../src/shared/configtxt.ts';
import { flatten, format, lookup } from '../../src/shared/i18n-core.ts';
import { compareVersions } from '../../src/shared/version.ts';

describe('time', () => {
  test('format/parse round trip', () => {
    expect(formatTime(83.456)).toBe('01:23.46');
    expect(parseTime('01:23.46')).toBe(83.46);
    expect(parseTime('1:02:03.5')).toBe(3723.5);
    expect(parseTime('abc')).toBeNaN();
  });
});

describe('LRC', () => {
  const src = `[ti:Song]\n[ar:Kami]\n[offset:200]\n[00:12.00]Hello world\n[00:05.50][00:20.00]Repeat\n[00:30.00]<00:30.00>Ka <00:30.50>ra <00:31.00>oke\n`;
  test('parse meta, multi-tag, sort', () => {
    const l = parseLrc(src);
    expect(l.title).toBe('Song');
    expect(l.artist).toBe('Kami');
    expect(l.offsetMs).toBe(200);
    expect(l.lines.map((x) => x.t)).toEqual([5.5, 12, 20, 30]);
    expect(l.lines[0]!.text).toBe('Repeat');
  });
  test('word tags', () => {
    const l = parseLrc(src);
    const last = l.lines[3]!;
    expect(last.text).toBe('Ka ra oke');
    expect(last.words!.map((w) => w.t)).toEqual([30, 30.5, 31]);
  });
  test('serialize -> parse keeps data', () => {
    const l = parseLrc(src);
    const back = parseLrc(serializeLrc(l));
    expect(back.lines.map((x) => [x.t, x.text])).toEqual(l.lines.map((x) => [x.t, x.text]));
    expect(back.lines[3]!.words!.length).toBe(3);
  });
  test('ignores garbage lines', () => {
    expect(parseLrc('hello\n[xx]\n').lines.length).toBe(0);
  });
});

describe('SRT', () => {
  const src = `1\n00:00:01,000 --> 00:00:03,500\nLine <i>one</i>\n\n2\n00:00:04,000 --> 00:00:06,000\nLine two\nsecond row\n`;
  test('parse', () => {
    const l = parseSrt(src);
    expect(l.lines.length).toBe(2);
    expect(l.lines[0]).toEqual({ t: 1, end: 3.5, text: 'Line one' });
    expect(l.lines[1]!.text).toBe('Line two second row');
  });
  test('round trip', () => {
    const l = parseSrt(src);
    expect(parseSrt(serializeSrt(l)).lines).toEqual(l.lines);
  });
});

describe('lyrics helpers', () => {
  const lines = [
    { t: 1, text: 'aa bb' },
    { t: 3, text: 'cc' },
    { t: 6, text: 'dd' },
  ];
  test('findLineIndex', () => {
    expect(findLineIndex(lines, 0.5)).toBe(-1);
    expect(findLineIndex(lines, 1)).toBe(0);
    expect(findLineIndex(lines, 5.9)).toBe(1);
    expect(findLineIndex(lines, 100)).toBe(2);
  });
  test('sungChars without words is linear', () => {
    expect(sungChars(lines, 0, 2)).toBeCloseTo(2.5);
    expect(sungChars(lines, 0, 0)).toBe(0);
    expect(sungChars(lines, 0, 10)).toBe(5);
  });
  test('autoWords spans start..end', () => {
    const w = autoWords('ab cdef', 0, 6);
    expect(w.length).toBe(2);
    expect(w[0]!.t).toBe(0);
    expect(w[1]!.t).toBe(2);
    expect(w.map((x) => x.text).join('')).toBe('ab cdef');
  });
  test('plain text -> untimed', () => {
    const l = fromPlainText('a\n\n b \n');
    expect(l.lines.length).toBe(2);
    expect(Number.isNaN(l.lines[0]!.t)).toBe(true);
  });
  test('shift never negative', () => {
    expect(shiftLyrics({ lines }, -2).lines[0]!.t).toBe(0);
  });
});

describe('tap sync', () => {
  test('line mode + undo', () => {
    let s = startTap(fromPlainText('one\ntwo'), 'line');
    s = tap(s, 1.234);
    s = tap(s, 2);
    expect(tapDone(s)).toBe(true);
    s = undo(s);
    expect(s.line).toBe(1);
    s = tap(s, 2.5);
    const out = finishTap(s, { lines: [] });
    expect(out.lines.map((l) => l.t)).toEqual([1.234, 2.5]);
  });
  test('word mode taps every word', () => {
    let s = startTap(fromPlainText('a b\nc'), 'word');
    s = tap(s, 1);
    expect(s.line).toBe(0);
    s = tap(s, 1.5);
    expect(s.line).toBe(1);
    s = tap(s, 3);
    const out = finishTap(s, { lines: [] });
    expect(out.lines[0]!.t).toBe(1);
    expect(out.lines[0]!.words!.map((w) => w.t)).toEqual([1, 1.5]);
    expect(out.lines[1]!.t).toBe(3);
  });
});

describe('clock', () => {
  test('estimate while playing', () => {
    expect(estimateTime({ source: 'x', playing: true, timeSec: 10, sentAt: 1000 }, 1500)).toBe(10.5);
    expect(estimateTime({ source: 'x', playing: false, timeSec: 10, sentAt: 1000 }, 9000)).toBe(10);
  });
  test('smooth jumps on seek, eases small drift', () => {
    expect(smoothTime(0, 50, 0.016, true)).toBe(50);
    const v = smoothTime(10, 10.1, 0.016, true);
    expect(v).toBeGreaterThan(10.016);
    expect(v).toBeLessThan(10.1);
  });
});

describe('validate', () => {
  test('email', () => {
    expect(checkEmail('a@b.co')).toBeNull();
    expect(checkEmail('bad')).not.toBeNull();
  });
  test('username', () => {
    expect(checkUsername('kami_01')).toBeNull();
    expect(checkUsername('ab')).not.toBeNull();
    expect(checkUsername('_x_y')).not.toBeNull();
  });
  test('password', () => {
    expect(checkPassword('abc12345')).toBeNull();
    expect(checkPassword('abcdefgh')).not.toBeNull();
  });
  test('pin rejects weak', () => {
    expect(checkPin('482913')).toBeNull();
    expect(checkPin('111111')).toBe('auth.err.pinWeak');
    expect(checkPin('123456')).toBe('auth.err.pinWeak');
    expect(checkPin('987654')).toBe('auth.err.pinWeak');
    expect(checkPin('12345')).toBe('auth.err.pin');
  });
  test('safeName', () => {
    expect(safeName('a/b:c?.mp3')).toBe('abc.mp3');
    expect(safeName('..')).toBe('untitled');
    expect(safeName('CON')).toBe('untitled');
  });
});

describe('config.txt', () => {
  const txt = `# comment\nport = 8080\nflag = yes\nmenu_order = karaoke:10, notes:-1\n`;
  test('parse typed', () => {
    const m = parseConfig(txt);
    expect(cfgInt(m, 'port', 1)).toBe(8080);
    expect(cfgInt(m, 'missing', 5)).toBe(5);
    expect(cfgBool(m, 'flag', false)).toBe(true);
    expect(cfgOrderMap(m, 'menu_order')).toEqual({ karaoke: 10, notes: -1 });
  });
  test('setConfigLine changes only that line', () => {
    const out = setConfigLine(txt, 'port', '9000');
    expect(out).toContain('# comment');
    expect(out).toContain('port = 9000');
    expect(out).toContain('flag = yes');
    expect(setConfigLine(txt, 'new_key', '1')).toContain('new_key = 1');
  });
});

describe('i18n core', () => {
  test('flatten + arrays + $comment', () => {
    const d = flatten({ $comment: 'x', a: { b: 'B', guide: ['l1', 'l2'] } });
    expect(d).toEqual({ 'a.b': 'B', 'a.guide': 'l1\nl2' });
  });
  test('format + lookup fallback', () => {
    expect(format('Hi {n}', { n: 'K' })).toBe('Hi K');
    expect(lookup('x', [{}, { x: 'en' }])).toBe('en');
    expect(lookup('nope', [{}])).toBe('nope');
  });
  test('versions', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBe(1);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
  });
});
