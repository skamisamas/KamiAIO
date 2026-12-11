import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assColor, assText, assTime, karaokeAss } from '../../agent/ass.ts';
import { cleanProject, projectFrom } from '../../agent/bandlab/logic.ts';
import { FileSpace } from '../../agent/files.ts';
import { checkAudioRequest, runAudio } from '../../agent/tooljobs.ts';
import { analyze, chroma, detectKey, detectTempo, fft } from '../../agent/analyze.ts';
import {
  codecArgs,
  convertArgs,
  formatOf,
  karaokeVideoArgs,
  loudnessAdvice,
  loudnormPass2,
  parseEbur128,
  parseLoudnormJson,
  pickVideoEncoder,
  trimArgs,
  vocalRemoveArgs,
} from '../../agent/audio.ts';

const SR = 22050;

/** tiếng gõ ngắn (nhiễu tắt dần) mỗi nhịp */
function clicks(bpm: number, sec: number): Float32Array {
  const x = new Float32Array(SR * sec);
  const step = (60 / bpm) * SR;
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let t = 0; t < x.length; t += step) {
    for (let i = 0; i < 800 && t + i < x.length; i++) x[Math.floor(t) + i] = rnd() * Math.exp(-i / 120);
  }
  return x;
}

/** các nốt (MIDI) chơi lần lượt, mỗi nốt dur giây, có hoạ âm */
function notes(midis: number[], dur: number): Float32Array {
  const x = new Float32Array(Math.floor(SR * dur * midis.length));
  midis.forEach((m, k) => {
    const f = 440 * 2 ** ((m - 69) / 12);
    for (let i = 0; i < SR * dur; i++) {
      const t = i / SR;
      const env = Math.min(1, i / 200) * Math.exp(-t * 1.5);
      x[k * Math.floor(SR * dur) + i] = env * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t) + 0.2 * Math.sin(6 * Math.PI * f * t));
    }
  });
  return x;
}

describe('audio tool commands', () => {
  test('formats and codecs', () => {
    expect(formatOf('a/b.MP3')).toBe('mp3');
    expect(formatOf('x.exe')).toBeNull();
    expect(codecArgs('wav')).toEqual(['-c:a', 'pcm_s16le']);
    expect(codecArgs('mp3', { mp3Bitrate: '192k' })).toEqual(['-c:a', 'libmp3lame', '-b:a', '192k']);
    expect(convertArgs('in.wav', 'out.flac', 'flac')).toEqual(['-i', 'in.wav', '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-c:a', 'flac', 'out.flac']);
  });

  test('trim by time or silence, values clamped', () => {
    expect(trimArgs('i', 'o', 'wav', { start: 1.5, end: 10 })).toContain('atrim=start=1.5:end=10,asetpts=N/SR/TB');
    expect(trimArgs('i', 'o', 'wav', { start: 2 })).toContain('atrim=start=2,asetpts=N/SR/TB');
    expect(trimArgs('i', 'o', 'wav', { start: 'evil;rm', end: -5 })).toContain('atrim=start=0,asetpts=N/SR/TB');
    const s = trimArgs('i', 'o', 'wav', { silence: true, thresholdDb: -999 }).join(' ');
    expect(s).toContain('silenceremove=start_periods=1:start_threshold=-80dB');
    expect(s).toContain('areverse');
  });

  test('loudnorm two passes', () => {
    const tail = 'blah\n[Parsed_loudnorm_0 @ 0x1]\n{\n\t"input_i" : "-20.31",\n\t"input_tp" : "-3.10",\n\t"input_lra" : "6.40",\n\t"input_thresh" : "-30.50",\n\t"output_i" : "-14.0",\n\t"target_offset" : "0.12"\n}\n';
    const m = parseLoudnormJson(tail)!;
    expect(m).toEqual({ input_i: '-20.31', input_tp: '-3.10', input_lra: '6.40', input_thresh: '-30.50', target_offset: '0.12' });
    expect(parseLoudnormJson('{"input_i":"x"}')).toBeNull();
    const a = loudnormPass2('i.wav', 'o.wav', 'wav', -14, -1, m).join(' ');
    expect(a).toContain('loudnorm=I=-14:TP=-1:LRA=11:measured_I=-20.31:measured_TP=-3.10');
    expect(a).toContain('linear=true');
    expect(a).toContain('-ar 48000');
  });

  test('EBU R128 summary and friendly advice', () => {
    const sum = `[Parsed_ebur128_0 @ 0x55] Summary:\n\n  Integrated loudness:\n    I:         -14.2 LUFS\n    Threshold: -24.5 LUFS\n\n  Loudness range:\n    LRA:         6.1 LU\n\n  True peak:\n    Peak:       -0.4 dBFS\n`;
    const l = parseEbur128(sum)!;
    expect(l).toEqual({ lufs: -14.2, lra: 6.1, truePeak: -0.4 });
    expect(loudnessAdvice(l)).toEqual(['tools.advice.good', 'tools.advice.peak']);
    expect(loudnessAdvice({ lufs: -7, lra: 2, truePeak: -2 })).toEqual(['tools.advice.veryLoud', 'tools.advice.squashed']);
    expect(loudnessAdvice({ lufs: -23, lra: 9, truePeak: -6 })).toEqual(['tools.advice.veryQuiet']);
    expect(loudnessAdvice({ lufs: -120, lra: 0, truePeak: -120 })).toEqual(['tools.advice.silent']);
    expect(parseEbur128('nothing')).toBeNull();
    expect(parseEbur128('Summary:\n I: -inf LUFS\n LRA: 0.0 LU\n Peak: -inf dBFS')).toEqual({ lufs: -120, lra: 0, truePeak: -120 });
  });

  test('vocal removal and karaoke video', () => {
    expect(vocalRemoveArgs('i', 'o.wav', 'wav')).toContain('pan=stereo|c0=c0-c1|c1=c1-c0');
    expect(pickVideoEncoder(' V....D libx264   H.264\n V....D mpeg4  MPEG-4')).toBe('libx264');
    expect(pickVideoEncoder(' V....D h264_mf  H264 via MediaFoundation\n V....D libopenh264 x')).toBe('h264_mf');
    expect(pickVideoEncoder(' V....D libopenh264 OpenH264\n')).toBe('libopenh264');
    expect(pickVideoEncoder('')).toBe('mpeg4');
    const v = karaokeVideoArgs({ audio: 'a.wav', out: 'o.mp4', assName: 'kami.ass', fontsDir: '.kami-fonts', color: '#112233', encoder: 'mpeg4' });
    expect(v).toContain('color=c=0x112233:s=1280x720:r=30');
    expect(v.join(' ')).toContain('[0:v]subtitles=kami.ass:fontsdir=.kami-fonts[v]');
    const bad = karaokeVideoArgs({ audio: 'a', out: 'o', assName: 'k.ass', fontsDir: 'f', color: "red';x", encoder: 'mpeg4' });
    expect(bad).toContain('color=c=0x1d1418:s=1280x720:r=30');
    const withBg = karaokeVideoArgs({ audio: 'a', out: 'o', assName: 'k.ass', fontsDir: 'f', background: 'bg.mp4', encoder: 'libx264' });
    expect(withBg.slice(0, 4)).toEqual(['-stream_loop', '-1', '-i', 'bg.mp4']);
    expect(withBg.join(' ')).toContain('force_original_aspect_ratio=decrease');
  });
});

describe('music analysis', () => {
  test('fft of a pure tone peaks at its bin', () => {
    const n = 1024;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.sin((2 * Math.PI * 32 * i) / n);
    fft(re, im);
    let best = 0;
    for (let i = 1; i < n / 2; i++) if (Math.hypot(re[i]!, im[i]!) > Math.hypot(re[best]!, im[best]!)) best = i;
    expect(best).toBe(32);
  });

  test('tempo of click tracks', () => {
    for (const bpm of [90, 120, 128, 140]) {
      const t = detectTempo(clicks(bpm, 20), SR);
      expect(Math.abs(t.bpm - bpm)).toBeLessThan(1.5);
      expect(t.confidence).toBeGreaterThan(0.2);
    }
    // 70 BPM → báo trong khoảng 80–160 (gấp đôi)
    expect(Math.abs(detectTempo(clicks(70, 20), SR).bpm - 140)).toBeLessThan(2);
    expect(detectTempo(new Float32Array(SR), SR).bpm).toBe(0);
  });

  test('key of scales and chords', () => {
    // C major: C D E F G A B C + hợp âm I-IV-V-I
    const cMajor = notes([60, 62, 64, 65, 67, 69, 71, 72, 60, 64, 67, 65, 69, 72, 67, 71, 74, 60, 64, 67], 0.4);
    expect(detectKey(chroma(cMajor, SR)).name).toBe('C major');
    // A minor (tự nhiên) nhấn A, C, E
    const aMinor = notes([57, 59, 60, 62, 64, 65, 67, 69, 57, 60, 64, 57, 60, 64, 62, 65, 69, 64, 68, 71, 57, 60, 64], 0.4);
    expect(detectKey(chroma(aMinor, SR)).name).toBe('A minor');
    // G major
    const gMajor = notes([67, 69, 71, 72, 74, 76, 78, 79, 67, 71, 74, 72, 76, 79, 74, 78, 81, 67, 71, 74], 0.4);
    expect(detectKey(chroma(gMajor, SR)).name).toBe('G major');
  });

  test('analyze returns both', () => {
    const r = analyze(clicks(120, 12), SR);
    expect(Math.abs(r.bpm - 120)).toBeLessThan(1.5);
    expect(typeof r.key).toBe('string');
  });
});

describe('karaoke ASS', () => {
  test('colors, times, escaping', () => {
    expect(assColor('#f3c13a', '#000000')).toBe('&H003AC1F3');
    expect(assColor('nope', '#112233')).toBe('&H00332211');
    expect(assTime(3723.456)).toBe('1:02:03.46');
    expect(assText('a{\\b}\nc')).toBe('a(/b) c');
  });

  test('word timing with \\kf and alternating slots', () => {
    const ass = karaokeAss({
      lines: [
        { t: 5, text: 'Hello world', words: [{ t: 5, text: 'Hello ' }, { t: 6, text: 'world' }] },
        { t: 8, text: 'Second line' },
        { t: null, text: 'untimed' },
      ],
      title: 'Demo',
      artist: 'Kami',
      fontName: 'BoldPixels',
    });
    expect(ass).toContain('Style: Lyric,BoldPixels,62,&H003AC1F3,&H00E4F8FF');
    expect(ass).toContain('Dialogue: 0,0:00:00.00,0:00:04.00,Title,,0,0,0,,{\\pos(640,324)}Demo');
    // dòng 1: hiện từ 3 s (2 s trước), chờ 200 cs, "Hello " 100 cs, "world" tới đầu dòng sau (200 cs)
    expect(ass).toContain('Dialogue: 0,0:00:03.00,0:00:08.30,Lyric,,0,0,128,,{\\k200}{\\kf100}Hello {\\kf200}world');
    // dòng 2: hiện từ lúc dòng 1 bắt đầu, chia đều tới +4 s
    expect(ass).toMatch(/Dialogue: 0,0:00:05\.00,0:00:12\.30,Lyric,,0,0,50,,\{\\k300\}\{\\kf\d+\}Second \{\\kf\d+\}line/);
    expect(ass).not.toContain('untimed');
  });

  test('LRC offset moves lyrics earlier', () => {
    const ass = karaokeAss({ lines: [{ t: 10, text: 'x' }], offsetMs: 1000, fontName: 'F', display: { show_title: false } });
    expect(ass).toContain('Dialogue: 0,0:00:07.00,0:00:13.30');
  });
});

describe('BandLab project', () => {
  test('from URL and title', () => {
    expect(projectFrom('https://www.bandlab.com/studio?revId=abc-123_X', 'My Song | BandLab Studio')).toEqual({ id: 'abc-123_X', name: 'My Song' });
    expect(projectFrom('https://www.bandlab.com/studio/9f8e7d6c', 'Beat 1 - BandLab')).toEqual({ id: '9f8e7d6c', name: 'Beat 1' });
    expect(projectFrom('https://www.bandlab.com/studio', 'BandLab')).toBeNull();
    expect(projectFrom('https://www.bandlab.com/feed?revId=abc123', 'x')).toBeNull();
    expect(projectFrom('https://www.bandlab.com/studio?revId=../../etc', 'x')).toBeNull();
    expect(cleanProject({ id: 'abc123', name: 'a\u0000b'.padEnd(200, 'z') })!.name.length).toBe(80);
    expect(cleanProject({ id: 1 })).toBeNull();
  });
});

const HAS_FFMPEG = Bun.spawnSync(['ffmpeg', '-version'], { stdout: 'ignore', stderr: 'ignore' }).exitCode === 0;

describe.skipIf(!HAS_FFMPEG)('audio jobs with real ffmpeg', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kami-audio-'));
  const fs = new FileSpace(dir, 'audio-tools');
  const abs = (rel: string) => fs.resolve(rel)!;
  const env = { ffmpeg: 'ffmpeg', fontFile: join(import.meta.dir, '..', '..', 'app', 'assets', 'ui', 'font', 'boldpixels.ttf'), mp3Bitrate: '128k' };
  const run = (b: Record<string, unknown>) => runAudio(env, checkAudioRequest(fs, b), () => {});
  // 6 giây: tiếng gõ 120 BPM + nốt A (220 Hz) nhỏ, 1 giây lặng ở đầu
  mkdirSync(abs('in'), { recursive: true });
  Bun.spawnSync(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo:d=1', '-f', 'lavfi', '-i', 'sine=f=220:r=44100:d=6,volume=0.2,aformat=channel_layouts=stereo', '-filter_complex', '[0][1]concat=n=2:v=0:a=1', abs('in/tone.wav')]);

  test('request checks stay inside the module folder', () => {
    expect(() => checkAudioRequest(fs, { op: 'rm', input: 'in/tone.wav' })).toThrow('tools.err.badRequest');
    expect(() => checkAudioRequest(fs, { op: 'measure', input: '../x.wav' })).toThrow('tools.err.badPath');
    expect(() => checkAudioRequest(fs, { op: 'convert', input: 'in/tone.wav', output: 'in/tone.wav' })).toThrow('tools.err.badPath');
    expect(() => checkAudioRequest(fs, { op: 'convert', input: 'in/tone.wav', output: 'out/x.exe' })).toThrow('tools.err.badFormat');
    expect(() => checkAudioRequest(fs, { op: 'karaoke-video', input: 'in/tone.wav', output: 'o.mp4', opts: {} })).toThrow('tools.err.badRequest');
  });

  test('measure, normalize, convert, trim, vocal removal', async () => {
    const m = await run({ op: 'measure', input: 'in/tone.wav' });
    expect(Number(m.lufs)).toBeLessThan(-14);
    expect(m.advice).toBeArray();
    const n = await run({ op: 'loudnorm', input: 'in/tone.wav', output: 'out/norm.wav' });
    expect(n.output).toBe(abs('out/norm.wav'));
    const m2 = await run({ op: 'measure', input: 'out/norm.wav' });
    expect(Math.abs(Number(m2.lufs) + 14)).toBeLessThan(1);
    await run({ op: 'convert', input: 'in/tone.wav', output: 'out/tone.mp3' });
    await run({ op: 'convert', input: 'in/tone.wav', output: 'out/tone.flac' });
    await run({ op: 'convert', input: 'in/tone.wav', output: 'out/tone.ogg' });
    for (const f of ['mp3', 'flac', 'ogg']) expect(existsSync(abs(`out/tone.${f}`))).toBe(true);
    const t = await run({ op: 'trim', input: 'in/tone.wav', output: 'out/trim.wav', opts: { silence: true } });
    expect(Number(t.duration)).toBeGreaterThan(0);
    const cut = await run({ op: 'measure', input: 'out/trim.wav' });
    expect(Number(cut.duration)).toBeLessThan(6.2);
    await run({ op: 'vocal-remove', input: 'in/tone.wav', output: 'out/inst.wav' });
    // nốt đặt giữa (hai kênh giống nhau) → bị trừ hết
    const v = await run({ op: 'measure', input: 'out/inst.wav' });
    expect(v.advice).toEqual(['tools.advice.silent']);
  }, 60_000);

  test('analyze and karaoke video', async () => {
    const a = await run({ op: 'analyze', input: 'in/tone.wav' });
    expect(String(a.key)).toMatch(/^A /);
    const v = await run({ op: 'karaoke-video', input: 'in/tone.wav', output: 'out/k.mp4', opts: { lyrics: { lines: [{ t: 1, text: 'Hello world' }, { t: 3, text: 'Sing it' }] }, title: 'T', display: { bg_color: '#223344' } } });
    expect(existsSync(abs('out/k.mp4'))).toBe(true);
    expect(String(v.encoder)).toBeString();
    expect(readdirSync(abs('out')).some((f) => f.startsWith('.kami-video'))).toBe(false);
  }, 60_000);
});
