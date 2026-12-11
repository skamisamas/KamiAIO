// Công cụ âm thanh cho module (qua ffmpeg). Module chỉ chọn thao tác + vài tham số đã kiểm; agent tự dựng lệnh ffmpeg
// (không nhận đối số ffmpeg tuỳ ý). Phần dựng đối số / đọc kết quả là hàm thuần — unit test ở tests/unit/audio.test.ts.

export const AUDIO_FORMATS = ['wav', 'mp3', 'flac', 'ogg'] as const;
export type AudioFormat = (typeof AUDIO_FORMATS)[number];
export const AUDIO_OPS = ['convert', 'trim', 'loudnorm', 'measure', 'vocal-remove', 'analyze', 'karaoke-video'] as const;
export type AudioOp = (typeof AUDIO_OPS)[number];

export function formatOf(path: string): AudioFormat | null {
  const ext = path.toLowerCase().split('.').pop() ?? '';
  return (AUDIO_FORMATS as readonly string[]).includes(ext) ? (ext as AudioFormat) : null;
}

/** Bộ mã âm thanh theo đuôi file ra. */
export function codecArgs(fmt: AudioFormat, o: { mp3Bitrate?: string; sampleRate?: number } = {}): string[] {
  const sr = o.sampleRate ? ['-ar', String(o.sampleRate)] : [];
  switch (fmt) {
    case 'wav':
      return [...sr, '-c:a', 'pcm_s16le'];
    case 'mp3':
      return [...sr, '-c:a', 'libmp3lame', '-b:a', o.mp3Bitrate ?? '320k'];
    case 'flac':
      return [...sr, '-c:a', 'flac'];
    case 'ogg':
      return [...sr, '-c:a', 'libvorbis', '-q:a', '6'];
  }
}

const num = (v: unknown, lo: number, hi: number, def: number) => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def;
};

/** Đổi định dạng: chỉ lấy luồng âm thanh đầu tiên, bỏ ảnh bìa / metadata. */
export function convertArgs(input: string, out: string, fmt: AudioFormat, o: { mp3Bitrate?: string } = {}): string[] {
  return ['-i', input, '-map', '0:a:0', '-vn', '-map_metadata', '-1', ...codecArgs(fmt, o), out];
}

/** Cắt đầu / đuôi: theo giây (start, end; end ≤ 0 = tới hết) hoặc tự bỏ khoảng lặng đầu và cuối (silence). */
export function trimArgs(input: string, out: string, fmt: AudioFormat, o: { start?: unknown; end?: unknown; silence?: unknown; thresholdDb?: unknown }): string[] {
  const filters: string[] = [];
  if (o.silence === true) {
    const th = num(o.thresholdDb, -80, -20, -50);
    const one = `silenceremove=start_periods=1:start_threshold=${th}dB:start_silence=0.05`;
    filters.push(one, 'areverse', one, 'areverse');
  } else {
    const start = num(o.start, 0, 86400, 0);
    const end = num(o.end, 0, 86400, 0);
    filters.push(end > start ? `atrim=start=${start}:end=${end}` : `atrim=start=${start}`, 'asetpts=N/SR/TB');
  }
  return ['-i', input, '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-af', filters.join(','), ...codecArgs(fmt), out];
}

export interface LoudnormMeasure {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

/** Lượt 1 của loudnorm: chỉ đo, in JSON ở cuối stderr. */
export function loudnormPass1(input: string, target: number, tp: number): string[] {
  return ['-i', input, '-map', '0:a:0', '-af', `loudnorm=I=${target}:TP=${tp}:LRA=11:print_format=json`, '-f', 'null', '-'];
}

/** Lượt 2: chỉnh tuyến tính theo số đo lượt 1 (giữ nguyên động học), trả về 48 kHz (loudnorm tự lên 192 kHz nếu không đặt). */
export function loudnormPass2(input: string, out: string, fmt: AudioFormat, target: number, tp: number, m: LoudnormMeasure): string[] {
  const f = `loudnorm=I=${target}:TP=${tp}:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  return ['-i', input, '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-af', f, ...codecArgs(fmt, { sampleRate: 48000 }), out];
}

/** Đọc khối JSON loudnorm in ra ở cuối stderr. */
export function parseLoudnormJson(text: string): LoudnormMeasure | null {
  const i = text.lastIndexOf('{');
  const j = text.lastIndexOf('}');
  if (i < 0 || j < i) return null;
  try {
    const o = JSON.parse(text.slice(i, j + 1)) as Record<string, string>;
    const keys = ['input_i', 'input_tp', 'input_lra', 'input_thresh', 'target_offset'] as const;
    for (const k of keys) if (!Number.isFinite(Number(o[k]))) return null;
    return { input_i: o.input_i!, input_tp: o.input_tp!, input_lra: o.input_lra!, input_thresh: o.input_thresh!, target_offset: o.target_offset! };
  } catch {
    return null;
  }
}

/** Đo độ to theo EBU R128 + True Peak. */
export function measureArgs(input: string): string[] {
  return ['-i', input, '-map', '0:a:0', '-af', 'ebur128=peak=true:framelog=verbose', '-f', 'null', '-'];
}

export interface Loudness {
  /** độ to tích hợp (LUFS) */
  lufs: number;
  /** dải độ to (LU) */
  lra: number;
  /** đỉnh thật (dBTP) */
  truePeak: number;
}

/** Đọc phần "Summary" của ebur128. */
export function parseEbur128(text: string): Loudness | null {
  const at = text.lastIndexOf('Summary:');
  const s = at >= 0 ? text.slice(at) : text;
  const i = s.match(/I:\s*(-?[\d.]+|-inf)\s*LUFS/);
  const lra = s.match(/LRA:\s*(-?[\d.]+)\s*LU\b/);
  const tp = s.match(/Peak:\s*(-?[\d.]+|-inf)\s*dBFS/);
  if (!i || !lra) return null;
  const v = (x: string | undefined) => (x === undefined || x === '-inf' ? -120 : Number(x));
  return { lufs: v(i[1]), lra: Number(lra[1]), truePeak: tp ? v(tp[1]) : -120 };
}

/** Lời nhận xét dễ hiểu cho số đo (khoá i18n + tham số). Mốc theo nền tảng nghe nhạc phổ biến (-14 LUFS, đỉnh ≤ -1 dBTP). */
export function loudnessAdvice(l: Loudness): string[] {
  const out: string[] = [];
  // ebur128 báo -70 LUFS (ngưỡng cổng tuyệt đối) cho file lặng
  if (l.lufs <= -60) return ['tools.advice.silent'];
  if (l.lufs > -9) out.push('tools.advice.veryLoud');
  else if (l.lufs > -13) out.push('tools.advice.loud');
  else if (l.lufs >= -15) out.push('tools.advice.good');
  else if (l.lufs >= -20) out.push('tools.advice.quiet');
  else out.push('tools.advice.veryQuiet');
  if (l.truePeak > -1) out.push('tools.advice.peak');
  if (l.lra < 4 && l.lufs > -13) out.push('tools.advice.squashed');
  return out;
}

/** Bỏ giọng giữa đơn giản (trừ kênh trái / phải). Chỉ hiệu quả khi giọng đặt giữa và nhạc nền stereo. */
export function vocalRemoveArgs(input: string, out: string, fmt: AudioFormat): string[] {
  return ['-i', input, '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-af', 'pan=stereo|c0=c0-c1|c1=c1-c0', ...codecArgs(fmt), out];
}

/** Giải mã sang PCM float mono (phân tích BPM / tông), tối đa maxSec giây. */
export function decodeArgs(input: string, sampleRate: number, maxSec: number): string[] {
  return ['-v', 'error', '-i', input, '-map', '0:a:0', '-t', String(maxSec), '-ac', '1', '-ar', String(sampleRate), '-f', 'f32le', 'pipe:1'];
}

/** Bộ mã hình tốt nhất có trong ffmpeg (bản LGPL không có libx264). */
export function pickVideoEncoder(encodersText: string): string {
  for (const e of ['libx264', 'h264_mf', 'libopenh264']) if (new RegExp(`\\s${e}\\s`).test(encodersText)) return e;
  return 'mpeg4';
}

export function encoderArgs(enc: string): string[] {
  switch (enc) {
    case 'libx264':
      return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p'];
    case 'h264_mf':
      return ['-c:v', 'h264_mf', '-b:v', '4M', '-pix_fmt', 'nv12'];
    case 'libopenh264':
      return ['-c:v', 'libopenh264', '-b:v', '4M', '-pix_fmt', 'yuv420p'];
    default:
      return ['-c:v', 'mpeg4', '-q:v', '3', '-pix_fmt', 'yuv420p'];
  }
}

/**
 * Video karaoke MP4: nền (video lặp hoặc màu) + lời ASS (chữ chạy màu \kf) + nhạc. Chạy ffmpeg với thư mục làm việc =
 * thư mục ra, tên ASS và thư mục font tương đối (tránh phải thoát dấu ':' của đường dẫn Windows trong bộ lọc).
 */
export function karaokeVideoArgs(o: { audio: string; out: string; assName: string; fontsDir: string; background?: string; color?: string; encoder: string; width?: number; height?: number }): string[] {
  const w = o.width ?? 1280;
  const h = o.height ?? 720;
  const color = /^#[0-9a-f]{6}$/i.test(o.color ?? '') ? `0x${o.color!.slice(1)}` : '0x1d1418';
  const bg = o.background ? ['-stream_loop', '-1', '-i', o.background] : ['-f', 'lavfi', '-i', `color=c=${color}:s=${w}x${h}:r=30`];
  const fit = o.background ? `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,fps=30,` : '';
  return [
    ...bg,
    '-i', o.audio,
    '-filter_complex', `[0:v]${fit}subtitles=${o.assName}:fontsdir=${o.fontsDir}[v]`,
    '-map', '[v]', '-map', '1:a:0', '-shortest',
    ...encoderArgs(o.encoder),
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', o.out,
  ];
}
