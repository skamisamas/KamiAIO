# tools/icons/ — icon pixel bằng pixel-mcp

Icon trong `assets/ui/icons/` (mic, note, lyrics, folder, lock, unlock, user, upload, download, plug, volume, pin, globe,
bag, video, wifi-off, logout, edit, list, trash, book, keyboard, sync) và dấu K trong `assets/ui/brand/` được vẽ bằng
[pixel-mcp](https://github.com/willibrandon/pixel-mcp): máy chủ MCP điều khiển Aseprite (create_canvas, draw_pixels,
get_pixels, downsample_image, apply_outline, quantize_palette, export_sprite…). Các icon còn lại là ảnh gốc của FullAsset (BookLite).

| Lệnh | Việc |
|---|---|
| `bun tools/icons/make-icons.ts [tên…] [--out=thư_mục]` | vẽ icon theo lưới chữ trong `ICONS` (bảng màu BookLite, bóng nâu 1px tự thêm) |
| `bun tools/icons/make-brand.ts <ảnh K vuông, nền trong suốt>.png` | thu logo về lưới 28×28, viền nâu, 9 màu → `brand/k-32.png` |

Sau `make-brand.ts`: tạo `kamiaio.ico` + `k-256.png` (Python/PIL, phóng nearest) — xem lịch sử commit 0.1.0.
Logo chính thức: chủ làm bằng GPT theo `docs/ux/logo-prompt.md`; khi có ảnh thì chạy lại `make-brand.ts` với ảnh đó.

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
