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
  const args = [bin, '-hide_banner', '-y', ...rest];
  let proc;
  try {
    proc = Bun.spawn(args, { stdout: 'ignore', stderr: 'pipe' });
  } catch (e) {
    return { ok: false, duration: null, error: String(e) };
  }
  let duration: number | null = null;
  let tail = '';
  const dec = new TextDecoder();
  for await (const chunk of proc.stderr) {
    const s = dec.decode(chunk, { stream: true });
    tail = (tail + s).slice(-4000);
    duration ??= parseDuration(tail);
    const t = parseProgressTime(s);
    if (t !== null && duration) onProgress(Math.min(0.99, t / duration));
  }
  const code = await proc.exited;
  if (code !== 0) {
    const noAudio = /does not contain any stream|matches no streams/i.test(tail);
    return { ok: false, duration, error: noAudio ? 'karaoke.err.noAudio' : tail.split('\n').slice(-3).join(' ').slice(0, 300) };
  }
  onProgress(1);
  return { ok: true, duration };
}
