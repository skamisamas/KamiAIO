// Phân tích nhạc thuần TS (không phụ thuộc): BPM (dòng onset + tự tương quan) và tông (chroma + hồ sơ Krumhansl–Kessler).
// Vào: PCM mono float. Unit test bằng tín hiệu tổng hợp ở tests/unit/audio.test.ts.

/** FFT radix-2 tại chỗ (re, im có độ dài luỹ thừa 2). */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b]! * cr - im[b]! * ci;
        const xi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/** Phổ biên độ từng khung (cửa sổ Hann). Trả mảng khung, mỗi khung size/2 giá trị. */
export function stft(x: Float32Array, size: number, hop: number): Float64Array[] {
  const win = new Float64Array(size);
  for (let i = 0; i < size; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  const frames: Float64Array[] = [];
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let off = 0; off + size <= x.length; off += hop) {
    for (let i = 0; i < size; i++) {
      re[i] = x[off + i]! * win[i]!;
      im[i] = 0;
    }
    fft(re, im);
    const mag = new Float64Array(size / 2);
    for (let i = 0; i < size / 2; i++) mag[i] = Math.hypot(re[i]!, im[i]!);
    frames.push(mag);
  }
  return frames;
}

export interface Tempo {
  bpm: number;
  /** 0..1: đỉnh tự tương quan nổi bật cỡ nào */
  confidence: number;
}

/** BPM: dòng "spectral flux" → tự tương quan trong khoảng 60–200 BPM, ưu tiên 80–160 khi gấp đôi / nửa. */
export function detectTempo(x: Float32Array, sampleRate: number): Tempo {
  const size = 1024;
  const hop = 256;
  const frames = stft(x, size, hop);
  if (frames.length < 64) return { bpm: 0, confidence: 0 };
  const flux = new Float64Array(frames.length);
  for (let f = 1; f < frames.length; f++) {
    let s = 0;
    const a = frames[f]!;
    const b = frames[f - 1]!;
    for (let i = 1; i < a.length; i++) {
      const d = Math.log1p(a[i]!) - Math.log1p(b[i]!);
      if (d > 0) s += d;
    }
    flux[f] = s;
  }
  // bỏ thành phần chậm (trừ trung bình trượt) để chỉ còn nhịp
  const w = 16;
  const env = new Float64Array(flux.length);
  for (let i = 0; i < flux.length; i++) {
    let m = 0;
    let c = 0;
    for (let j = Math.max(0, i - w); j <= Math.min(flux.length - 1, i + w); j++, c++) m += flux[j]!;
    env[i] = Math.max(0, flux[i]! - m / c);
  }
  const fps = sampleRate / hop;
  const lagOf = (bpm: number) => (60 * fps) / bpm;
  const minLag = Math.floor(lagOf(200));
  const maxLag = Math.ceil(lagOf(60));
  const ac = new Float64Array(maxLag + 2);
  let zero = 0;
  for (let i = 0; i < env.length; i++) zero += env[i]! * env[i]!;
  if (zero <= 0) return { bpm: 0, confidence: 0 };
  for (let lag = minLag; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let i = 0; i + lag < env.length; i++) s += env[i]! * env[i + lag]!;
    ac[lag] = s / (env.length - lag);
  }
  // điểm của một nhịp = tự tương quan ở lag + một nửa ở 2×lag (nhịp thật lặp lại)
  let best = 0;
  let bestScore = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const l2 = lag * 2 <= maxLag + 1 ? ac[lag * 2]! : 0;
    const score = ac[lag]! + 0.5 * l2;
    if (score > bestScore) (bestScore = score), (best = lag);
  }
  // nội suy parabol quanh đỉnh cho lag lẻ
  const y0 = ac[best - 1] ?? 0;
  const y1 = ac[best]!;
  const y2 = ac[best + 1] ?? 0;
  const den = y0 - 2 * y1 + y2;
  const lag = den !== 0 ? best + (0.5 * (y0 - y2)) / den : best;
  let bpm = (60 * fps) / lag;
  while (bpm < 80) bpm *= 2;
  while (bpm > 160) bpm /= 2;
  const mean = ac.slice(minLag, maxLag + 1).reduce((a, b) => a + b, 0) / (maxLag - minLag + 1);
  const confidence = Math.max(0, Math.min(1, (y1 - mean) / (y1 + 1e-12)));
  return { bpm: Math.round(bpm * 10) / 10, confidence: Math.round(confidence * 100) / 100 };
}

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// Krumhansl–Kessler
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Chroma (12 lớp cao độ) cộng dồn cả bài, chuẩn hoá tổng = 1. */
export function chroma(x: Float32Array, sampleRate: number): number[] {
  const size = 8192;
  const frames = stft(x, size, size / 2);
  const out = new Array<number>(12).fill(0);
  const binHz = sampleRate / size;
  const lo = Math.ceil(55 / binHz);
  const hi = Math.min(size / 2 - 1, Math.floor(2000 / binHz));
  const pcOf = new Int8Array(size / 2).fill(-1);
  for (let b = lo; b <= hi; b++) {
    const midi = 69 + 12 * Math.log2((b * binHz) / 440);
    pcOf[b] = ((Math.round(midi) % 12) + 12) % 12;
  }
  for (const mag of frames) {
    for (let b = lo; b <= hi; b++) out[pcOf[b]!]! += mag[b]! * mag[b]!;
  }
  const sum = out.reduce((a, b) => a + b, 0);
  return sum > 0 ? out.map((v) => v / sum) : out;
}

function corr(a: number[], b: number[]): number {
  const ma = a.reduce((s, v) => s + v, 0) / a.length;
  const mb = b.reduce((s, v) => s + v, 0) / b.length;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i]! - ma) * (b[i]! - mb);
    da += (a[i]! - ma) ** 2;
    db += (b[i]! - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

export interface Key {
  /** vd "A minor" */
  name: string;
  tonic: string;
  mode: 'major' | 'minor';
  /** tương quan của tông chọn (−1..1) */
  confidence: number;
}

export function detectKey(c: number[]): Key {
  let best: Key = { name: '', tonic: '', mode: 'major', confidence: -2 };
  for (let t = 0; t < 12; t++) {
    const rot = (p: number[]) => c.map((_, i) => p[(i - t + 12) % 12]!);
    for (const [mode, prof] of [['major', MAJOR], ['minor', MINOR]] as const) {
      const r = corr(c, rot(prof));
      if (r > best.confidence) best = { name: `${NOTE_NAMES[t]} ${mode}`, tonic: NOTE_NAMES[t]!, mode, confidence: Math.round(r * 100) / 100 };
    }
  }
  return best;
}

export function analyze(x: Float32Array, sampleRate: number): { bpm: number; bpmConfidence: number; key: string; keyConfidence: number } {
  const t = detectTempo(x, sampleRate);
  const k = detectKey(chroma(x, sampleRate));
  return { bpm: t.bpm, bpmConfidence: t.confidence, key: k.name, keyConfidence: k.confidence };
}
