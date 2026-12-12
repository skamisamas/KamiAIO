// Vẽ bộ icon pixel của KamiAIO bằng pixel-mcp (Aseprite chạy không giao diện).
// Phong cách & bảng màu theo bộ BookLite trong FullAsset: nền kem, nét nâu đậm, bóng nâu 1px phía dưới.
// Chạy: bun tools/icons/make-icons.ts [tên…]   → assets/ui/icons/<tên>.png
// Cần: PIXEL_MCP (mặc định /opt/pixel/pixel-mcp/bin/pixel-mcp) + ~/.config/pixel-mcp/config.json trỏ tới aseprite.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PixelMcp } from './pixel-mcp-client.ts';

const OUT = join(import.meta.dir, '..', '..', 'app', 'assets', 'ui', 'icons');
const TMP = '/tmp/pixel-mcp/kami';

export const PAL: Record<string, string> = {
  o: '#E8D0B9', // kem (thân icon)
  s: '#99725D', // bóng nâu
  d: '#493333', // nét đậm bên trong
  r: '#D43E3E', // đỏ
  b: '#3E89D4', // xanh
  y: '#E1C432', // vàng
};
const LAYER = 'Layer 1';

type Step =
  | { line: [number, number, number, number]; c: string; w?: number }
  | { circle: [number, number, number]; c: string; fill?: boolean }
  | { contour: [number, number][]; c: string; w?: number; closed?: boolean };

interface Icon {
  /** lưới chữ: '.' trống, chữ cái = màu trong PAL */
  art?: string;
  /** kích thước khi chỉ vẽ bằng hình (không có art) */
  size?: [number, number];
  /** hình vẽ thêm bằng công cụ của pixel-mcp, chạy sau art */
  steps?: Step[];
  /** không tự thêm bóng */
  noShade?: boolean;
}

export const ICONS: Record<string, Icon> = {
  mic: {
    art: `
.....ooo.....
....ooooo....
....odddo....
....ooooo....
....odddo....
.o..ooooo..o.
.o..ooooo..o.
.oo..ooo..oo.
..ooo...ooo..
....ooooo....
......o......
......o......
...ooooooo...`,
  },
  note: {
    art: `
....ooooooooo
....ooooooooo
....oo.....oo
....oo.....oo
....oo.....oo
....oo.....oo
..oooo...oooo
.ooooo..ooooo
.ooooo..ooooo
..ooo....ooo.`,
  },
  lyrics: {
    art: `
.oooooooo....
.ooooooooo...
.oddddoooooo.
.ooooooooooo.
.oddddddddoo.
.ooooooooooo.
.oddddddoooo.
.ooooooooooo.
.oddddddddoo.
.ooooooooooo.
.ooooooooooo.`,
  },
  folder: {
    art: `
.ooooo.......
ooooooo......
ooooooooooooo
odddddddddddo
ooooooooooooo
ooooooooooooo
ooooooooooooo
ooooooooooooo
ooooooooooooo
.ooooooooooo.`,
  },
  lock: {
    art: `
....ooooo....
...ooooooo...
..ooo...ooo..
..oo.....oo..
..oo.....oo..
.ooooooooooo.
.ooooooooooo.
.ooooodooooo.
.oooodddoooo.
.ooooodooooo.
.ooooooooooo.
.ooooooooooo.`,
  },
  unlock: {
    art: `
....ooooo....
...ooooooo...
..ooo...ooo..
..oo.....oo..
..oo.........
..oo.........
.ooooooooooo.
.ooooodooooo.
.oooodddoooo.
.ooooodooooo.
.ooooooooooo.
.ooooooooooo.`,
  },
  user: {
    art: `
....ooooo....
...ooooooo...
...ooooooo...
...ooooooo...
....ooooo....
.....ooo.....
..ooooooooo..
.ooooooooooo.
.ooooooooooo.
.ooooooooooo.
.ooooooooooo.`,
  },
  upload: {
    art: `
......o......
.....ooo.....
....ooooo....
...ooooooo...
.....ooo.....
.....ooo.....
.....ooo.....
.o...ooo...o.
.o.........o.
.ooooooooooo.
.ooooooooooo.`,
  },
  download: {
    art: `
.....ooo.....
.....ooo.....
.....ooo.....
...ooooooo...
....ooooo....
.....ooo.....
.o....o....o.
.o.........o.
.ooooooooooo.
.ooooooooooo.`,
  },
  plug: {
    art: `
...o.....o...
...o.....o...
...o.....o...
.ooooooooooo.
.ooooooooooo.
.ooooooooooo.
..ooooooooo..
...ooooooo...
....ooooo....
......o......
......o......
......oo.....`,
  },
  volume: {
    art: `
......o......
.....oo...o..
....ooo....o.
oooooooo.o..o
oooooooo..o.o
oooooooo..o.o
oooooooo..o.o
oooooooo.o..o
....ooo....o.
.....oo...o..
......o......`,
  },
  pin: {
    art: `
....rrrrr....
....rrrrr....
.....rrr.....
.....rrr.....
....rrrrr....
...rrrrrrr...
..ooooooooo..
......o......
......o......
......o......
......o......`,
  },
  globe: {
    art: `
....ooooo....
..oooodoooo..
.ooodododooo.
ooodoodoodooo
ooodoodoodooo
ooodoodoodooo
odddddddddddo
ooodoodoodooo
ooodoodoodooo
ooodoodoodooo
.ooodododooo.
..oooodoooo..
....ooooo....`,
  },

  bag: {
    art: `
....ooooo....
...oo...oo...
...oo...oo...
.ooooooooooo.
.ooodoooodoo.
.ooooooooooo.
.ooooooooooo.
.ooooooooooo.
.ooooooooooo.
..ooooooooo..`,
  },
  video: {
    art: `
oooooooooo...
oooooooooo..o
oodooooooo.oo
ooooooooooooo
ooooooooooooo
oooooooooo.oo
oooooooooo..o
oooooooooo...`,
  },
  'wifi-off': {
    // mất mạng: đám mây gạch đỏ
    art: `
.r...........
..r.ooo......
...roooo.oo..
..oorooooooo.
.ooooroooooo.
ooooooroooooo
ooooooorooooo
.ooooooorooo.
.........r...
..........r..`,
  },




  logout: {
    art: `
oooooo.......
oo...........
oo.......oo..
oo.......ooo.
oo..ooooooooo
oo..ooooooooo
oo.......ooo.
oo.......oo..
oo...........
oooooo.......`,
  },
  edit: {
    art: `
..........rr.
.........rrrr
........dddr.
.......ooodd.
......oooo...
.....oooo....
....oooo.....
...oooo......
..oooo.......
.dooo........
.ddo.........
dd...........`,
  },

  list: {
    art: `
oo.oooooooooo
oo.oooooooooo
.............
oo.oooooooooo
oo.oooooooooo
.............
oo.oooooooooo
oo.oooooooooo`,
  },
  wave: {
    art: `
......o......
....o.o......
....o.o.o....
..o.o.o.o....
..o.o.o.o.o..
o.o.o.o.o.o.o
..o.o.o.o.o..
..o.o.o.o....
....o.o.o....
....o.o......
......o......`,
  },
  metronome: {
    art: `
.....ooo.....
....oo.oo....
....o...o....
...oo...oo...
...o.....o...
..oo.....oo..
..o.......o..
.oo.......oo.
.o.........o.
ooooooooooooo
ooooooooooooo`,
    steps: [
      { line: [6, 8, 10, 1], c: 'd' },
      { circle: [8, 5, 1], c: 'y', fill: true },
    ],
  },
  crate: {
    art: `
ooooooooooooo
o...........o
ooooooooooooo
.o.........o.
.o..ddddd..o.
.o.........o.
.o..ddddd..o.
.o.........o.
.ooooooooooo.`,
  },
  ab: {
    art: `
.ooo....yyyy.
o...o...y...y
o...o...y...y
ooooo...yyyy.
o...o...y...y
o...o...y...y
o...o...yyyy.`,
  },
  memo: {
    art: `
......r......
..ooooooooo..
..o.......o..
..o.ddddd.o..
..o.......o..
..o.ddddd.o..
..o.......o..
..o.ddd..oo..
..ooooooo....`,
  },
  layout: {
    art: `
ooooooooooooo
o.......o...o
o.......o...o
o.......o...o
o.......o...o
o.......o...o
o.......o...o
o.......o...o
ooooooooooooo`,
  },
  grip: {
    art: `
oo..oo
oo..oo
......
oo..oo
oo..oo
......
oo..oo
oo..oo
......
oo..oo
oo..oo`,
  },
  window: {
    art: `
ooooooooooooo
oyyyyyyyyyyyo
ooooooooooooo
o...........o
o...........o
o...........o
o...........o
ooooooooooooo`,
  },
  trash: {
    art: `
....ooooo....
ooooooooooooo
.............
.ooooooooooo.
.oodoodoodoo.
.oodoodoodoo.
.oodoodoodoo.
.oodoodoodoo.
.oodoodoodoo.
.ooooooooooo.
..ooooooooo..`,
  },
  book: {
    art: `
.oooo...oooo.
oooooo.oooooo
oddddo.oddddo
oooooo.oooooo
oddddo.oddddo
oooooo.oooooo
oddddo.oddddo
oooooo.oooooo
ooooooooooooo
....ooooo....`,
  },
  keyboard: {
    art: `
ooooooooooooo
ododododododo
ooooooooooooo
oodododododoo
ooooooooooooo
oodddddddddoo
ooooooooooooo`,
  },
  sync: {
    art: `
....ooooo..o.
..ooooooooooo
.ooo.....oooo
.oo.....ooooo
oo...........
oo...........
...........oo
...........oo
ooooo.....oo.
oooo.....ooo.
ooooooooooo..
.o..ooooo....`,
  },
  search: {
    art: `
..ooooo......
.oo...oo.....
oo.....oo....
o.......o....
o.......o....
o.......o....
oo.....oo....
.oo...ooo....
..ooooo.ooo..
.........ooo.
..........ooo
...........oo`,
  },
  disk: {
    art: `
ooooooooooooo
o...........o
o.ddddddddd.o
o...........o
ooooooooooooo
o...........o
o.dd.dd...y.o
o...........o
ooooooooooooo`,
  },
  undo: {
    art: `
...o.........
..oo.........
.ooooooooo...
ooooooooooo..
.oo.......oo.
..o........oo
...........oo
...........oo
..........oo.
......ooooo..
......oooo...`,
  },
};

function parseArt(art: string): { w: number; h: number; px: { x: number; y: number; c: string }[] } {
  const rows = art.replace(/^\n/, '').split('\n');
  const w = Math.max(...rows.map((r) => r.length));
  const px: { x: number; y: number; c: string }[] = [];
  rows.forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && px.push({ x, y, c: ch })));
  return { w, h: rows.length, px };
}

/** Vẽ một icon qua pixel-mcp, trả về đường dẫn PNG. */
export async function drawIcon(m: PixelMcp, name: string, icon: Icon, outDir = OUT): Promise<string> {
  const art = icon.art ? parseArt(icon.art) : null;
  const [w, h] = art ? [art.w, art.h] : icon.size!;
  const shade = icon.noShade ? 0 : 1;
  const c = await m.call('create_canvas', { width: w, height: h + shade, color_mode: 'rgb' });
  const sprite = c.file_path as string;
  const base = { sprite_path: sprite, layer_name: LAYER, frame_number: 1 };
  if (art) await m.call('draw_pixels', { ...base, pixels: art.px.map((p) => ({ x: p.x, y: p.y, color: PAL[p.c] })) });
  for (const s of icon.steps ?? []) {
    if ('line' in s) {
      const [x1, y1, x2, y2] = s.line;
      await m.call('draw_line', { ...base, x1, y1, x2, y2, color: PAL[s.c], thickness: s.w ?? 1 });
    } else if ('circle' in s) {
      const [cx, cy, r] = s.circle;
      await m.call('draw_circle', { ...base, center_x: cx, center_y: cy, radius: r, color: PAL[s.c], filled: !!s.fill });
    } else {
      await m.call('draw_contour', { ...base, points: s.contour.map(([x, y]) => ({ x, y })), color: PAL[s.c], thickness: s.w ?? 1, closed: !!s.closed });
    }
  }
  if (shade) {
    // Bóng BookLite: điểm ngay dưới mỗi điểm có màu, nếu chỗ đó còn trống.
    const got = await m.call('get_pixels', { ...base, x: 0, y: 0, width: w, height: h + shade, page_size: 1000 });
    const list: { x: number; y: number; color: string }[] = got.pixels ?? [];
    const filled = new Set(list.filter((p) => !/^#?.{6}00$/i.test(p.color) && p.color.length >= 7).map((p) => `${p.x},${p.y}`));
    const shadePx = [...filled]
      .map((k) => k.split(',').map(Number) as [number, number])
      .filter(([x, y]) => !filled.has(`${x},${y + 1}`))
      .map(([x, y]) => ({ x, y: y + 1, color: PAL.s }));
    if (shadePx.length) await m.call('draw_pixels', { ...base, pixels: shadePx });
  }
  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, `${name}.png`);
  await m.call('export_sprite', { sprite_path: sprite, output_path: out, format: 'png', frame_number: 1 });
  return out;
}

if (import.meta.main) {
  mkdirSync(TMP, { recursive: true });
  const want = process.argv.slice(2).filter((a) => !a.startsWith('--out='));
  const outArg = process.argv.find((a) => a.startsWith('--out='))?.slice(6);
  const m = new PixelMcp();
  await m.init();
  try {
    for (const [name, icon] of Object.entries(ICONS)) {
      if (want.length && !want.includes(name)) continue;
      console.log('icon', name, '→', await drawIcon(m, name, icon, outArg ?? OUT));
    }
  } finally {
    m.close();
  }
}
