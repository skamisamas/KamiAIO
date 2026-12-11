// Dấu "K" (logo tạm) bằng pixel-mcp: thu ảnh logo gốc về lưới 28×28 → bỏ viền mờ → viền nâu 1px → giảm còn 9 màu (gồm màu viền) → khung 32×32.
// Khi có logo pixel từ GPT (docs/ux/logo-prompt.md): chạy lại với đường dẫn ảnh đó.
// Chạy: bun tools/icons/make-brand.ts <ảnh K đã cắt vuông, nền trong suốt>.png
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PixelMcp } from './pixel-mcp-client.ts';

const OUT = join(import.meta.dir, '..', '..', 'assets', 'ui', 'brand');
const src = process.argv[2] ?? '/tmp/pixel-mcp/k-src.png';
const GRID = 28;
const SIZE = 32;

const m = new PixelMcp();
await m.init();
try {
  const ds = await m.call('downsample_image', { source_path: src, target_width: GRID, target_height: GRID, output_path: '/tmp/pixel-mcp/k-ds.aseprite' });
  const base = { layer_name: 'Layer 1', frame_number: 1 };
  const got = await m.call('get_pixels', { sprite_path: ds.output_path, ...base, x: 0, y: 0, width: GRID, height: GRID, page_size: 1000 });
  // Pixel art thật: mỗi điểm hoặc đặc hoặc trong suốt.
  const px = (got.pixels as { x: number; y: number; color: string }[])
    .filter((p) => parseInt(p.color.slice(7, 9) || 'ff', 16) >= 110)
    .map((p) => ({ x: p.x + (SIZE - GRID) / 2, y: p.y + (SIZE - GRID) / 2, color: p.color.slice(0, 7) }));
  const c = await m.call('create_canvas', { width: SIZE, height: SIZE, color_mode: 'rgb' });
  await m.call('draw_pixels', { sprite_path: c.file_path, ...base, pixels: px });
  await m.call('apply_outline', { sprite_path: c.file_path, ...base, color: '#2B1F24', thickness: 1 });
  await m.call('quantize_palette', { sprite_path: c.file_path, target_colors: 9, algorithm: 'kmeans', dither: false, preserve_transparency: true, convert_to_indexed: true });
  mkdirSync(OUT, { recursive: true });
  const out = join(OUT, 'k-32.png');
  await m.call('export_sprite', { sprite_path: c.file_path, output_path: out, format: 'png', frame_number: 1 });
  console.log('brand →', out);
} finally {
  m.close();
}
