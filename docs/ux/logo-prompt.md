# Prompt logo KamiAIO cho GPT (ChatGPT / GPT image)

Cách dùng: mở ChatGPT, **đính kèm ảnh logo gốc** (chữ K tím–xanh + chữ KamiAIO), dán prompt dưới đây.
Mỗi lần chỉ xin **một** ảnh (ảnh 1 trước, ảnh 2 sau), GPT làm từng ảnh sẽ đẹp hơn.
Xong thì gửi lại cho tôi: tôi sẽ thu về đúng lưới pixel, làm favicon, icon file .exe và logo trên thanh trên cùng của app.

---

## Ảnh 1: icon vuông (chỉ chữ K)

```
Recreate the attached KamiAIO logo mark (the folded-ribbon letter "K") as TRUE PIXEL ART.

Style:
- Strict pixel grid: draw it on a 32x32 pixel canvas, then upscale 32x with nearest-neighbor to 1024x1024. Every "pixel" must be a perfectly square, hard-edged block. No anti-aliasing, no blur, no soft gradients, no sub-pixel detail, no noise.
- Keep the exact silhouette idea of the original: a tall left stem with a rounded top-left corner, an upper arm sweeping up-right, a lower leg sweeping down-right, and the overlapping fold where the arm and leg cross the stem.
- Replace the smooth gradient with 4–5 flat color bands (stepped / dithered pixel shading), going from purple at the bottom-left to cyan at the top-right:
  #5B10F5, #7B2FF7, #3D4BFF, #1E8BFF, #00C2FF.
- Make the overlapping fold one step darker (#2A0FA8) so the folded-ribbon look still reads.
- 1-pixel outline in #2B1F24 (warm dark brown) around the whole shape, and a 1-pixel light highlight (#FFFFFF at the top edge of the upper arm only).
- Fully TRANSPARENT background (PNG with alpha). No frame, no shadow, no text, no extra decorations.
- The K must stay readable when shrunk to 16x16 pixels. Centered, with about 2 pixels of empty space on every side of the 32x32 grid.
```

## Ảnh 2: logo ngang (K + chữ KamiAIO)

```
Using the pixel-art "K" mark you just made, create a horizontal pixel-art logo: the K mark on the left, the word "KamiAIO" on the right, exactly like the layout of the attached original logo.

- Canvas: 128x32 pixel grid, upscaled 8x with nearest-neighbor to 1024x256. Hard square pixels only, no anti-aliasing, no blur.
- Lettering: chunky bold pixel font (like a 7–9 px tall bold bitmap font), all strokes 2 pixels thick, letter shapes clean and evenly spaced with 1-pixel gaps.
- "Kami" in solid warm off-white #FFF6E5 with a 1-pixel dark outline #2B1F24, so it reads on dark brown backgrounds.
- "AIO" in the same stepped purple-to-cyan bands as the K (#7B2FF7 → #3D4BFF → #00C2FF, left to right), also with a 1-pixel #2B1F24 outline.
- Keep the spelling exactly "KamiAIO" (capital K, lowercase "ami", capital "AIO").
- Fully TRANSPARENT background PNG. No slogan, no extra symbols, no shadow, no frame.
```

## Nếu GPT làm ra ảnh bị mờ / không đúng pixel
Gửi thêm câu này:
```
The result is not real pixel art: edges are smooth and some pixels are not square. Redo it on the exact pixel grid I specified, with nearest-neighbor upscaling and only the listed flat colors.
```
