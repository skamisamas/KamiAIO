// Âm thanh giao diện (assets/ui/sfx, từ bộ Sounds của chủ). Âm lượng lưu trong máy.
export type SfxName =
  | 'button-pressed' | 'cancel' | 'clicked-in' | 'clicked-out' | 'confirm' | 'currency' | 'dialogue-blip'
  | 'dialogue-expression' | 'failure' | 'highlight' | 'lock' | 'menu-close' | 'menu-open' | 'pause'
  | 'purchase' | 'sell' | 'success' | 'unlock' | 'unpause' | 'warning';

const KEY = 'kami.sfx.volume';
const cache = new Map<string, HTMLAudioElement>();
let volume = Number(localStorage.getItem(KEY) ?? '0.6');
if (!Number.isFinite(volume)) volume = 0.6;

export function sfx(name: SfxName | string): void {
  if (volume <= 0) return;
  let base = cache.get(name);
  if (!base) {
    base = new Audio(`/assets/ui/sfx/${name}.mp3`);
    base.preload = 'auto';
    cache.set(name, base);
  }
  // nhân bản để bấm nhanh liên tục vẫn kêu
  const a = base.cloneNode() as HTMLAudioElement;
  a.volume = volume;
  void a.play().catch(() => undefined);
}

export function sfxVolume(): number {
  return volume;
}

export function setSfxVolume(v: number): void {
  volume = Math.max(0, Math.min(1, v));
  localStorage.setItem(KEY, String(volume));
}
