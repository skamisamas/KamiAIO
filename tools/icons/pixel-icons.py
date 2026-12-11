#!/usr/bin/env python3
"""Vẽ các icon pixel còn thiếu theo đúng bảng màu bộ BookLite (FullAsset).
TẠM THỜI: thay bằng icon tạo từ MagicPixel khi có credit.
o = nền kem, x = nét nâu trong, r = đỏ. Bóng nâu 1px tự thêm phía dưới.
Chạy: python3 tools/icons/pixel-icons.py  → assets/ui/icons/*.png
"""
from pathlib import Path
from PIL import Image

FILL = (0xE8, 0xD0, 0xB9, 255)
SHADE = (0x99, 0x72, 0x5D, 255)
RED = (0xD4, 0x3E, 0x3E, 255)

ICONS = {
 'mic': """
....ooooo....
...ooooooo...
...ooxoxoo...
...ooooooo...
...ooxoxoo...
.o.ooooooo.o.
.o.ooooooo.o.
.oo.ooooo.oo.
..oo.....oo..
...ooooooo...
......o......
......o......
...ooooooo...""",
 'note': """
.......oooo..
.....ooooooo.
.....oooo.oo.
.....oo....o.
.....oo......
.....oo......
.....oo......
.....oo......
..ooooo......
.oooooo......
.oooooo......
..oooo.......""",
 'lyrics': """
.ooooooooo...
.oooooooooo..
.oxxxxxxxooo.
.ooooooooooo.
.oxxxxxxxxxo.
.ooooooooooo.
.oxxxxxxxxxo.
.ooooooooooo.
.oxxxxxxoooo.
.ooooooooooo.
.ooooooooooo.""",
 'folder': """
.ooooo.......
ooooooo......
ooooooooooooo
oxxxxxxxxxxxo
ooooooooooooo
ooooooooooooo
ooooooooooooo
ooooooooooooo
ooooooooooooo
.ooooooooooo.""",
 'lock': """
....ooooo....
...oo...oo...
..oo.....oo..
..oo.....oo..
..oo.....oo..
.ooooooooooo.
.ooooooooooo.
.oooooxooooo.
.ooooxxxoooo.
.oooooxooooo.
.oooooxooooo.
.ooooooooooo.
..ooooooooo..""",
 'unlock': """
....ooooo....
...oo...oo...
..oo.....oo..
..oo.........
..oo.........
.ooooooooooo.
.ooooooooooo.
.oooooxooooo.
.ooooxxxoooo.
.oooooxooooo.
.oooooxooooo.
.ooooooooooo.
..ooooooooo..""",
 'user': """
....ooooo....
...ooooooo...
...ooooooo...
...ooooooo...
...ooooooo...
....ooooo....
.............
..ooooooooo..
.ooooooooooo.
ooooooooooooo
ooooooooooooo
ooooooooooooo""",
 'upload': """
......o......
.....ooo.....
....ooooo....
...ooooooo...
..ooooooooo..
.....ooo.....
.....ooo.....
.....ooo.....
o....ooo....o
oo.........oo
ooooooooooooo
.ooooooooooo.""",
 'download': """
.....ooo.....
.....ooo.....
.....ooo.....
.....ooo.....
..ooooooooo..
...ooooooo...
....ooooo....
.....ooo.....
o.....o.....o
oo.........oo
ooooooooooooo
.ooooooooooo.""",
 'plug': """
...o.....o...
...o.....o...
...o.....o...
.ooooooooooo.
.ooooooooooo.
.ooooooooooo.
..ooooooooo..
...ooooooo...
....ooooo....
.....ooo.....
......o......
......o......
......o......""",
 'volume': """
......o......
.....oo...o..
....ooo....o.
ooooooo..o..o
ooooooo...o.o
ooooooo...o.o
ooooooo...o.o
ooooooo..o..o
....ooo....o.
.....oo...o..
......o......""",
 'pin': """
...ooooooo...
....ooooo....
.....ooo.....
.....ooo.....
....ooooo....
...ooooooo...
..ooooooooo..
.ooooooooooo.
......o......
......o......
......o......
......o......""",
 'globe': """
....ooooo....
..ooooxoooo..
.ooooxoxoooo.
.oxxxxxxxxxo.
ooooxoooxoooo
ooooxoooxoooo
oxxxxxxxxxxxo
ooooxoooxoooo
.ooooxoxoooo.
.oxxxxxxxxxo.
..ooooxoooo..
....ooooo....""",
 'bag': """
....ooooo....
...o.....o...
...o.....o...
.ooooooooooo.
.ooooooooooo.
.ooxoooooxoo.
.ooooooooooo.
.ooooooooooo.
.ooooooooooo.
.ooooooooooo.
..ooooooooo..""",
 'video': """
.............
oooooooo.....
oooooooo...o.
ooxooooo..oo.
oooooooo.ooo.
oooooooooooo.
oooooooo.ooo.
oooooooo..oo.
oooooooo...o.
oooooooo.....""",
 'wifi-off': """
r..ooooooo...
.r........oo.
o.r.ooooo...o
...r.....oo..
....rooo.....
.....r.......
.....oro.....
.....ooor....
.........r...
..........r..""",
 'logout': """
ooooooo......
o.....o......
o.....o..o...
o.....o..oo..
o..o..ooooooo
o.....o..oo..
o.....o..o...
o.....o......
ooooooo......""",
 'edit': """
.........oo..
........oooo.
.......oooooo
......ooooxo.
.....ooooxo..
....ooooxo...
...ooooxo....
..ooooxo.....
.ooooxo......
.oooxo.......
.xxx.........""",
 'list': """
oo.oooooooooo
oo.oooooooooo
.............
oo.oooooooooo
oo.oooooooooo
.............
oo.oooooooooo
oo.oooooooooo
.............
oo.oooooooooo
oo.oooooooooo""",
 'trash': """
....ooooo....
ooooooooooooo
ooooooooooooo
.............
.ooooooooooo.
.ooxooxooxoo.
.ooxooxooxoo.
.ooxooxooxoo.
.ooxooxooxoo.
.ooooooooooo.
..ooooooooo..""",
 'book': """
.oooo...oooo.
ooooooooooooo
oxxoooooooxxo
ooooooxoooooo
oxxoooxooxxoo
ooooooxoooooo
oxxoooxoooxxo
ooooooxoooooo
ooooooxoooooo
.oooo.x.oooo.""",
 'keyboard': """
ooooooooooooo
oxoxoxoxoxoxo
ooooooooooooo
ooxoxoxoxoxoo
ooooooooooooo
ooxxxxxxxxxoo
ooooooooooooo""",
 'sync': """
....ooooo..o.
..oo.....ooo.
.o......oooo.
o............
o............
............o
............o
.oooo......o.
.ooo.....oo..
.o..ooooo....""",
}

def render(art: str) -> Image.Image:
    rows = [r for r in art.strip('\n').split('\n')]
    w = max(len(r) for r in rows)
    h = len(rows)
    im = Image.new('RGBA', (w, h + 1), (0, 0, 0, 0))
    filled = set()
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch == 'o':
                im.putpixel((x, y), FILL); filled.add((x, y))
            elif ch == 'x':
                im.putpixel((x, y), SHADE); filled.add((x, y))
            elif ch == 'r':
                im.putpixel((x, y), RED); filled.add((x, y))
    # bóng 1px phía dưới như bộ BookLite
    for (x, y) in list(filled):
        if (x, y + 1) not in filled and im.getpixel((x, y))[:3] != RED[:3]:
            im.putpixel((x, y + 1), SHADE)
    return im

def main():
    out = Path(__file__).resolve().parents[2] / 'assets' / 'ui' / 'icons'
    out.mkdir(parents=True, exist_ok=True)
    for name, art in ICONS.items():
        render(art).save(out / f'{name}.png')
    print(f'{len(ICONS)} icons -> {out}')

if __name__ == '__main__':
    main()
