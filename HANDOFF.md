# HANDOFF — bàn giao giữa các phiên

## 0. Đang ở đâu (đọc mục này trước)
- Nhánh: `claude/kamiaio-v0.1.0`. Bản: **0.1.0 "Foundation"**.
- `node tools/pipeline/gate.mjs g1` xanh lần cuối: typecheck, ranh giới, i18n, docs, 48 unit test, build, e2e (25 ảnh PC + điện thoại trong `tests/e2e/out/`, đã tự xem).
- `bun tools/build.ts --exe` ra `dist/KamiAIO/KamiAIO.exe` (Windows x64, ~115 MB, chưa ký). Bản Linux cùng mã đã chạy thử: UI, host thử, ffmpeg đều chạy.
- Việc kế tiếp (0.2.0): extension Chrome/Edge/Cốc Cốc nối BandLab Studio:
  - đọc `angular.element(document).injector().get('EditorState')` → `crTime`, `isPlaying`; BPM từ `EditorRevision`;
  - gửi `{type:'transport', state}` lên `ws://127.0.0.1:17321/ws` với `hello {role:'connector', name:'bandlab'}`;
  - nhận lệnh `importFile {url, name, time}` → tải file từ agent → `EditorImporter.importFile(...)` (hoặc phát sự kiện `MixEditor:importFile`).
- Icon: vẽ bằng pixel-mcp (`tools/icons/`). Logo chính thức chờ chủ làm bằng GPT (`docs/ux/logo-prompt.md`) → chạy `make-brand.ts` với ảnh đó.
- Chủ cần quyết: máy chủ thật (VPS — GitHub Pages chỉ là web tĩnh, không chạy được đăng nhập / SePay), khoá ký app.

## 1. Cách chạy
```
bun install
bun tools/build.ts          # web → dist/KamiAIO
bun agent/index.ts          # agent + host thử, mở http://127.0.0.1:17321
bun server/index.ts         # host thật (đọc server/config.txt)
node tools/pipeline/gate.mjs g0
bun tests/e2e/run.ts        # ảnh vào tests/e2e/out
```

## 2. Quyết định đã chốt
- App trước, plugin sau. Chỉ Chrome / Edge / Cốc Cốc.
- Tiếng Anh là chính; chủ tự dịch qua `Documents/KamiAIO/lang/`.
- Bắt buộc online: agent heartbeat lên host, quá `offline_grace_sec` thì khoá app.
- Đăng nhập email / username + mật khẩu, rồi PIN 6 số (mở khoá `pin_unlock_hours` giờ).
- Thanh toán SePay: mã đơn = tiền tố chữ + số, webhook HMAC hoặc API key, trả đúng `{"success": true}`.
- Cửa sổ lời "ghim trên cùng" = Document Picture-in-Picture; dự phòng: cửa sổ popup.

## 3. Lịch sử phiên
- Phiên 1: đọc BandLab (chỉ đọc), viết PLAN, làm toàn bộ 0.1.0. Sau đó: icon bằng pixel-mcp, dấu K tạm, prompt logo GPT.
