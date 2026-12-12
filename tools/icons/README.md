# tools/icons/ — icon pixel bằng pixel-mcp

Icon trong `app/assets/ui/icons/` (mic, note, lyrics, folder, lock, unlock, user, upload, download, plug, volume, pin, globe,
bag, video, wifi-off, logout, edit, list, trash, book, keyboard, sync, layout, window, grip; 0.5.0: wave, metronome, crate, ab, memo) được vẽ bằng
[pixel-mcp](https://github.com/willibrandon/pixel-mcp): máy chủ MCP điều khiển Aseprite (create_canvas, draw_pixels,
get_pixels, downsample_image, apply_outline, quantize_palette, export_sprite…). Các icon còn lại là ảnh gốc của FullAsset (BookLite).

| Lệnh | Việc |
|---|---|
| `bun tools/icons/make-icons.ts [tên…] [--out=thư_mục]` | vẽ icon theo lưới chữ trong `ICONS` (bảng màu BookLite, bóng nâu 1px tự thêm) |
| `python3 tools/icons/snap-logo.py docs/ux/logo-k-gpt.png docs/ux/logo-wide-gpt.png 19.594 17.07` | logo GPT (pixel phóng to, mép nhoè) → pixel art đúng lưới: `brand/k.png` 42×46, `k-48.png`, `k-256.png`, `kamiaio.ico`, `logo-wide.png` 116×27, `extension/icons/icon-*.png` |

Logo chính thức: chủ làm bằng GPT theo `docs/ux/logo-prompt.md` (ảnh gốc ở `docs/ux/logo-*-gpt.png`). `snap-logo.py` tự dò cỡ ô bằng tự tương quan đường biên;
với K tự dò ra 20.04 làm bậc chéo lặp, nên ghi tay 19.594 (= 1254/64). Hiển thị logo luôn ở bội số nguyên (1×, 2×, 3×) với `image-rendering: pixelated`.

## Dựng pixel-mcp + Aseprite (Linux, không giao diện)
```
apt-get install -y libxcursor-dev libxi-dev libxrandr-dev libxinerama-dev libfontconfig1-dev libgl1-mesa-dev
git clone --depth 1 https://github.com/willibrandon/pixel-mcp /opt/pixel/pixel-mcp && (cd /opt/pixel/pixel-mcp && make build)
git clone --depth 1 --recursive --shallow-submodules https://github.com/aseprite/aseprite /opt/pixel/aseprite
# mạng chặn tải zip từ GitHub: clone libjpeg-turbo 3.0.2 và sửa cmake/FindJpegTurbo.cmake: URL/URL_HASH → SOURCE_DIR /opt/pixel/libjpeg-turbo-3.0.2
git clone --depth 1 --branch 3.0.2 https://github.com/libjpeg-turbo/libjpeg-turbo /opt/pixel/libjpeg-turbo-3.0.2
cd /opt/pixel/aseprite && mkdir -p build && cd build
cmake -G Ninja -DCMAKE_BUILD_TYPE=Release -DLAF_BACKEND=none -DENABLE_UI=OFF -DENABLE_SCRIPTING=ON \
  -DENABLE_NEWS=OFF -DENABLE_UPDATER=OFF -DENABLE_WEBSOCKET=OFF -DENABLE_CCACHE=OFF -DENABLE_TESTS=OFF ..
ninja aseprite        # ~15 phút / 4 nhân
```
`~/.config/pixel-mcp/config.json`: `{ "aseprite_path": "/opt/pixel/aseprite/build/bin/aseprite", "temp_dir": "/tmp/pixel-mcp", "timeout": 60 }`.
Aseprite tự biên dịch chỉ để dùng cá nhân (theo EULA của Aseprite); không đóng gói nó vào KamiAIO.
0.6.0: thêm `search` (Ctrl+K), `disk` (dung lượng), `undo` (redo = undo lật ngang trong code).
