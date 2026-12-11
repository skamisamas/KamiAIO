// Gọi ffmpeg: kiểm có ffmpeg, tách âm thanh từ video ra WAV + MP3, chuyển hình sang Theora (.ogv, app Godot phát được), báo tiến độ.

export async function ffmpegAvailable(bin: string): Promise<boolean> {
  try {
    const p = Bun.spawn([bin, '-version'], { stdout: 'ignore', stderr: 'ignore' });
    return (await p.exited) === 0;
  } catch {
    return false;
  }
}

/** "Duration: 00:03:21.45" → giây */
export function parseDuration(text: string): number | null {
  const m = text.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  return m ? +m[1]! * 3600 + +m[2]! * 60 + parseFloat(m[3]!) : null;
}

/** dòng tiến độ "time=00:01:02.33" → giây (lấy mốc cuối cùng) */
export function parseProgressTime(text: string): number | null {
  const all = [...text.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
  const m = all[all.length - 1];
  return m ? +m[1]! * 3600 + +m[2]! * 60 + parseFloat(m[3]!) : null;
}

export interface ExtractOptions {
  bin: string;
  input: string;
  wavOut: string;
  mp3Out: string;
  sampleRate: number;
  mp3Bitrate: string;
  onProgress: (fraction: number) => void;
}

/** Tách âm một lần chạy ffmpeg, ghi đồng thời WAV (PCM 16-bit) và MP3. */
export async function extractAudio(o: ExtractOptions): Promise<{ ok: boolean; duration: number | null; error?: string }> {
  return run(o.bin, [
    '-i', o.input,
    '-map', '0:a:0', '-vn', '-ar', String(o.sampleRate), '-ac', '2', '-c:a', 'pcm_s16le', o.wavOut,
    '-map', '0:a:0', '-vn', '-ar', String(o.sampleRate), '-ac', '2', '-c:a', 'libmp3lame', '-b:a', o.mp3Bitrate, o.mp3Out,
  ], o.onProgress);
}

/** Đối số ffmpeg chuyển hình (không tiếng) sang Theora .ogv cao tối đa 720, 30 khung/giây — nền karaoke trong app. */
export function videoArgs(input: string, out: string): string[] {
  return ['-i', input, '-map', '0:v:0', '-an', '-sn', '-vf', "scale=-2:'min(720,ih)'", '-r', '30', '-c:v', 'libtheora', '-q:v', '7', out];
}

export async function convertVideo(bin: string, input: string, out: string, onProgress: (f: number) => void): Promise<{ ok: boolean; duration: number | null; error?: string }> {
  return run(bin, videoArgs(input, out), onProgress);
}

async function run(bin: string, rest: string[], onProgress: (f: number) => void): Promise<{ ok: boolean; duration: number | null; error?: string }> {
  const r = await runFfmpeg(bin, rest, { onProgress });
  return { ok: r.ok, duration: r.duration, error: r.error };
}

export interface RunResult {
  ok: boolean;
  duration: number | null;
  error?: string;
  /** đoạn cuối stderr (đọc số đo loudnorm / ebur128) */
  tail: string;
}

/** Chạy ffmpeg, báo tiến độ theo "time=" / độ dài (hoặc duration cho trước), giữ đoạn cuối stderr. */
export async function runFfmpeg(bin: string, rest: string[], o: { onProgress?: (f: number) => void; cwd?: string; duration?: number | null; tailChars?: number } = {}): Promise<RunResult> {
  const args = [bin, '-hide_banner', '-y', ...rest];
  let proc;
  try {
    proc = Bun.spawn(args, { stdout: 'ignore', stderr: 'pipe', cwd: o.cwd });
  } catch (e) {
    return { ok: false, duration: null, error: String(e), tail: '' };
  }
  let duration: number | null = o.duration ?? null;
  let tail = '';
  const keep = o.tailChars ?? 4000;
  const dec = new TextDecoder();
  for await (const chunk of proc.stderr) {
    const s = dec.decode(chunk, { stream: true });
    tail = (tail + s).slice(-keep);
    duration ??= parseDuration(tail);
    const t = parseProgressTime(s);
    if (t !== null && duration) o.onProgress?.(Math.min(0.99, t / duration));
  }
  const code = await proc.exited;
  if (code !== 0) {
    const noAudio = /does not contain any stream|matches no streams/i.test(tail);
    return { ok: false, duration, error: noAudio ? 'karaoke.err.noAudio' : tail.split('\n').slice(-3).join(' ').slice(0, 300), tail };
  }
  o.onProgress?.(1);
  return { ok: true, duration, tail };
}

/** Độ dài file (giây) đọc từ thông tin ffmpeg in ra. */
export async function probeDuration(bin: string, input: string): Promise<number | null> {
  try {
    const p = Bun.spawn([bin, '-hide_banner', '-i', input], { stdout: 'ignore', stderr: 'pipe' });
    const text = await new Response(p.stderr).text();
    await p.exited;
    return parseDuration(text);
  } catch {
    return null;
  }
}

/** Đọc PCM float mono từ stdout của ffmpeg. */
export async function decodePcm(bin: string, args: string[]): Promise<Float32Array | null> {
  try {
    const p = Bun.spawn([bin, '-hide_banner', ...args], { stdout: 'pipe', stderr: 'ignore' });
    const buf = await new Response(p.stdout).arrayBuffer();
    if ((await p.exited) !== 0) return null;
    return new Float32Array(buf, 0, Math.floor(buf.byteLength / 4));
  } catch {
    return null;
  }
}

/** Danh sách bộ mã của ffmpeg (để chọn bộ mã hình). */
export async function listEncoders(bin: string): Promise<string> {
  try {
    const p = Bun.spawn([bin, '-hide_banner', '-encoders'], { stdout: 'pipe', stderr: 'ignore' });
    const t = await new Response(p.stdout).text();
    await p.exited;
    return t;
  } catch {
    return '';
  }
}
