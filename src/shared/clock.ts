// Nội suy thời gian phát giữa các lần nhận TransportState. Thuần: thời gian "now" truyền vào.
import type { TransportState } from './contracts.ts';

/** Thời gian ước lượng (giây) tại nowMs. */
export function estimateTime(state: TransportState | null, nowMs: number): number {
  if (!state) return 0;
  if (!state.playing) return state.timeSec;
  return state.timeSec + Math.max(0, nowMs - state.sentAt) / 1000;
}

/**
 * Làm mượt thời gian hiển thị: lệch nhỏ thì kéo dần (không giật), lệch lớn (tua) thì nhảy luôn.
 * @param shown thời gian đang hiển thị
 * @param target thời gian ước lượng mới
 * @param dtSec thời gian khung hình
 */
export function smoothTime(shown: number, target: number, dtSec: number, playing: boolean): number {
  const diff = target - shown;
  if (!playing || Math.abs(diff) > 0.25) return target;
  // tiến theo thời gian thực + bù 20%/khung phần lệch
  const advanced = shown + dtSec;
  const d2 = target - advanced;
  return advanced + d2 * 0.2;
}

/** Áp độ lệch người dùng chỉnh (ms) */
export function applyOffset(timeSec: number, offsetMs: number): number {
  return timeSec - offsetMs / 1000;
}
