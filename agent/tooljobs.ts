// Việc âm thanh của module (POST /api/tools/audio): kiểm đầu vào, dựng lệnh ffmpeg từ audio.ts (không nhận đối số
// tuỳ ý), chạy thành job, trả kết quả. Chỉ đọc / ghi file trong thư mục của chính module (FileSpace).
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { analyze } from './analyze.ts';
import { karaokeAss, type AssDisplay, type AssLine } from './ass.ts';
import {
  AUDIO_OPS,
  convertArgs,
  decodeArgs,
  formatOf,
  karaokeVideoArgs,
  loudnessAdvice,
  loudnormPass1,
  loudnormPass2,
  measureArgs,
  parseEbur128,
  parseLoudnormJson,
  pickVideoEncoder,
  trimArgs,
  vocalRemoveArgs,
  type AudioOp,
} from './audio.ts';
import { decodePcm, listEncoders, probeDuration, runFfmpeg } from './ffmpeg.ts';
import type { FileSpace } from './files.ts';

export interface AudioRequest {
  op: AudioOp;
  /** đường dẫn tuyệt đối đã kiểm (trong thư mục module) */
  input: string;
  output: string | null;
  opts: Record<string, unknown>;
}

export class ToolError extends Error {}

/** Kiểm body {op, input, output?, opts?} trong không gian file của module. Lỗi → ToolError(khoá i18n). */
export function checkAudioRequest(fs: FileSpace, b: Record<string, unknown>): AudioRequest {
  const op = String(b.op ?? '') as AudioOp;
  if (!(AUDIO_OPS as readonly string[]).includes(op)) throw new ToolError('tools.err.badRequest');
  const input = fs.resolve(String(b.input ?? ''));
  if (!input || !existsSync(input)) throw new ToolError('tools.err.badPath');
  const opts = b.opts && typeof b.opts === 'object' ? (b.opts as Record<string, unknown>) : {};
  let output: string | null = null;
  if (op !== 'measure' && op !== 'analyze') {
    output = fs.resolve(String(b.output ?? ''));
    if (!output || resolve(output) === resolve(input)) throw new ToolError('tools.err.badPath');
    if (op === 'karaoke-video' ? !output.toLowerCase().endsWith('.mp4') : !formatOf(output)) throw new ToolError('tools.err.badFormat');
  }
  if (op === 'karaoke-video') {
    const lyr = opts.lyrics as { lines?: unknown } | undefined;
    if (!lyr || !Array.isArray(lyr.lines)) throw new ToolError('tools.err.badRequest');
    if (opts.background !== undefined && opts.background !== '') {
      const bg = fs.resolve(String(opts.background));
      if (!bg || !existsSync(bg)) throw new ToolError('tools.err.badPath');
      opts.background = bg;
    } else delete opts.background;
  }
  return { op, input, output, opts };
}

export interface AudioEnv {
  ffmpeg: string;
  /** file font BoldPixels (cho video karaoke) */
  fontFile: string | null;
  mp3Bitrate: string;
}

let encoderCache: string | null = null;

/** Chạy một việc âm thanh; trả kết quả (đường dẫn tuyệt đối, index.ts đổi sang tương đối). */
export async function runAudio(env: AudioEnv, r: AudioRequest, progress: (f: number) => void): Promise<Record<string, unknown>> {
  const bin = env.ffmpeg;
  const out = r.output;
  if (out) mkdirSync(dirname(out), { recursive: true });
  const must = (x: { ok: boolean; error?: string }) => {
    if (!x.ok) throw new ToolError(x.error ?? 'err.server');
  };
  switch (r.op) {
    case 'measure': {
      const x = await runFfmpeg(bin, measureArgs(r.input), { onProgress: progress, tailChars: 8000 });
      must(x);
      const l = parseEbur128(x.tail);
      if (!l) throw new ToolError('tools.err.measure');
      return { ...l, advice: loudnessAdvice(l), duration: x.duration };
    }
    case 'analyze': {
      progress(0.05);
      const sr = 22050;
      const pcm = await decodePcm(bin, decodeArgs(r.input, sr, 150));
      if (!pcm || pcm.length < sr * 3) throw new ToolError('tools.err.tooShort');
      progress(0.4);
      await Bun.sleep(0);
      const a = analyze(pcm, sr);
      return { bpm: a.bpm, bpmConfidence: a.bpmConfidence, key: a.key, keyConfidence: a.keyConfidence, duration: pcm.length / sr };
    }
    case 'convert': {
      const x = await runFfmpeg(bin, convertArgs(r.input, out!, formatOf(out!)!, { mp3Bitrate: env.mp3Bitrate }), { onProgress: progress });
      must(x);
      return { output: out, duration: x.duration };
    }
    case 'trim': {
      const x = await runFfmpeg(bin, trimArgs(r.input, out!, formatOf(out!)!, r.opts), { onProgress: progress });
      must(x);
      return { output: out, duration: x.duration };
    }
    case 'vocal-remove': {
      const x = await runFfmpeg(bin, vocalRemoveArgs(r.input, out!, formatOf(out!)!), { onProgress: progress });
      must(x);
      return { output: out, duration: x.duration };
    }
    case 'loudnorm': {
      const target = clamp(r.opts.target, -30, -6, -14);
      const tp = clamp(r.opts.truePeak, -6, 0, -1);
      const p1 = await runFfmpeg(bin, loudnormPass1(r.input, target, tp), { onProgress: (f) => progress(f * 0.5), tailChars: 8000 });
      must(p1);
      const m = parseLoudnormJson(p1.tail);
      if (!m) throw new ToolError('tools.err.measure');
      const p2 = await runFfmpeg(bin, loudnormPass2(r.input, out!, formatOf(out!)!, target, tp, m), { onProgress: (f) => progress(0.5 + f * 0.5) });
      must(p2);
      return { output: out, duration: p2.duration, before: Number(m.input_i), target };
    }
    case 'karaoke-video': {
      if (!env.fontFile) throw new ToolError('tools.err.noFont');
      encoderCache ??= pickVideoEncoder(await listEncoders(bin));
      const work = join(dirname(out!), `.kami-video-${Date.now().toString(36)}`);
      mkdirSync(join(work, 'fonts'), { recursive: true });
      try {
        copyFileSync(env.fontFile, join(work, 'fonts', 'boldpixels.ttf'));
        const o = r.opts;
        const lyr = o.lyrics as { lines: AssLine[]; offset_ms?: number };
        writeFileSync(
          join(work, 'k.ass'),
          karaokeAss({
            lines: lyr.lines,
            offsetMs: Number(lyr.offset_ms) || 0,
            display: (o.display ?? {}) as AssDisplay,
            title: typeof o.title === 'string' ? o.title.slice(0, 120) : '',
            artist: typeof o.artist === 'string' ? o.artist.slice(0, 120) : '',
            fontName: 'BoldPixels',
          }),
        );
        const disp = (o.display ?? {}) as { bg_color?: string };
        const duration = await probeDuration(bin, r.input);
        const x = await runFfmpeg(
          bin,
          karaokeVideoArgs({ audio: r.input, out: out!, assName: 'k.ass', fontsDir: 'fonts', background: o.background as string | undefined, color: disp.bg_color, encoder: encoderCache }),
          { onProgress: progress, cwd: work, duration },
        );
        must(x);
        return { output: out, duration, encoder: encoderCache };
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    }
  }
}

function clamp(v: unknown, lo: number, hi: number, def: number): number {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def;
}
