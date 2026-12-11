#!/usr/bin/env python3
"""Logo GPT (ảnh pixel phóng to, viền hơi mờ) -> pixel art thật đúng lưới.

Chạy:  python3 tools/icons/snap-logo.py <K vuông>.png <logo ngang>.png [cỡ ô K] [cỡ ô logo ngang]
(logo 0.2.0: 19.594 và 17.07 — ô K tự dò ra 20.04 làm bậc chéo bị lặp, nên ghi tay)
Ra assets/ui/brand/: k.png (gốc), k-48.png, k-256.png, kamiaio.ico, logo-wide.png
và extension/icons/: icon-16/32/48/128.png

Cách làm: tìm cỡ ô bằng tự tương quan của đường biên màu, dò pha lưới, lấy trung vị
vùng giữa mỗi ô (bỏ 30% mép để tránh viền nhoè), alpha cắt 0/255, cắt sát nội dung.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
BRAND = ROOT / 'assets' / 'ui' / 'brand'
EXT = ROOT / 'extension' / 'icons'


def edge_signal(im: np.ndarray, axis: int) -> np.ndarray:
    d = np.abs(np.diff(im, axis=axis)).sum(axis=2)
    return d.sum(axis=0 if axis == 1 else 1)


def cell_size(im: np.ndarray) -> float:
    best = []
    for axis in (1, 0):
        e = edge_signal(im, axis)
        e = e - e.mean()
        ac = [(np.dot(e[:-k], e[k:]) / len(e[k:]), k) for k in range(6, 60)]
        k = max(ac)[1]
        # tinh chỉnh tới 0.01 px: tổng biên rơi đúng vạch lưới là lớn nhất
        cand = max(((sum_on_grid(e + e.mean(), p), p) for p in np.arange(k - 1, k + 1, 0.01)))
        best.append(cand[1])
    return float(np.mean(best))


def sum_on_grid(e: np.ndarray, p: float) -> float:
    return max(e[np.round(np.arange(o, len(e) - 1, p)).astype(int)].mean() for o in np.arange(0, p, 0.5))


def phase(e: np.ndarray, cell: float) -> float:
    return max(((e[np.round(np.arange(o, len(e) - 1, cell)).astype(int)].sum(), o) for o in np.arange(0, cell, 0.25)))[1]


def snap(path: str, cell: float | None = None) -> Image.Image:
    im = np.array(Image.open(path).convert('RGBA')).astype(float)
    h, w, _ = im.shape
    cell = cell or cell_size(im)
    ox, oy = phase(edge_signal(im, 1), cell), phase(edge_signal(im, 0), cell)
    nx, ny = int((w - ox) // cell), int((h - oy) // cell)
    out = np.zeros((ny, nx, 4), np.uint8)
    m = 0.3
    for j in range(ny):
        for i in range(nx):
            blk = im[int(oy + (j + m) * cell):int(oy + (j + 1 - m) * cell), int(ox + (i + m) * cell):int(ox + (i + 1 - m) * cell)]
            out[j, i] = np.median(blk.reshape(-1, 4), axis=0).astype(np.uint8)
    out[:, :, 3] = np.where(out[:, :, 3] >= 128, 255, 0)
    out[out[:, :, 3] == 0] = 0
    img = Image.fromarray(out, 'RGBA')
    img = img.crop(img.getbbox())
    print(f'{Path(path).name}: ô {cell:.2f}px → {img.size[0]}×{img.size[1]}')
    return img


def pad(img: Image.Image, size: int) -> Image.Image:
    c = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    c.paste(img, ((size - img.width) // 2, (size - img.height) // 2))
    return c


def main() -> None:
    k_src, wide_src = sys.argv[1], sys.argv[2]
    BRAND.mkdir(parents=True, exist_ok=True)
    EXT.mkdir(parents=True, exist_ok=True)
    cells = [float(a) for a in sys.argv[3:5]] + [None, None]
    k = snap(k_src, cells[0])
    k.save(BRAND / 'k.png')
    k48 = pad(k, 48)
    k48.save(BRAND / 'k-48.png')
    big = pad(k.resize((k.width * 5, k.height * 5), Image.NEAREST), 256)
    big.save(BRAND / 'k-256.png')
    sizes = [16, 24, 32, 48, 64, 128, 256]
    big.save(BRAND / 'kamiaio.ico', sizes=[(s, s) for s in sizes])
    for s in (16, 32):
        k48.resize((s, s), Image.LANCZOS).save(EXT / f'icon-{s}.png')
    k48.save(EXT / 'icon-48.png')
    pad(k.resize((k.width * 2, k.height * 2), Image.NEAREST), 128).save(EXT / 'icon-128.png')
    snap(wide_src, cells[1]).save(BRAND / 'logo-wide.png')


if __name__ == '__main__':
    main()
