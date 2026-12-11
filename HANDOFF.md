# HANDOFF — bàn giao giữa các phiên

## 0. Đang ở đâu (đọc mục này trước)
- Nhánh: `claude/kamiaio-v0.1.0` (giữ tên nhánh cũ, bản trong nhánh là 0.2.0). Bản: **0.2.0 "Connector"** (`PLAN-0.2.0.md`).
- Gate g0 xanh; `bun tests/e2e/run.ts` (ảnh `pc-*`, `m-*`) và `bun tests/e2e/bandlab.ts` (ảnh `bl-*`) xanh, ảnh đã tự xem.
- Plugin `extension/` (MV3) chạy thật trên **BandLab Studio giả lập** (mã BandLab thật từ dump chủ gửi, `tools/bandlab-sim/`):
  - connector `bandlab` hiện trong app khi mở Studio; karaoke theo playhead (lệch < 0.35 s khi đang phát), tua theo;
  - nút phát / dừng của app điều khiển BandLab; "Send to BandLab" → track mới tên bài, đúng thời điểm.
- Dump BandLab ở `/opt/bandlab-dump` (ngoài repo; có dữ liệu tài khoản của chủ — không commit, không đóng gói). Phiên mới cần dump: hỏi chủ file zip `www.bandlab.com.zip` (đã gửi ở phiên 1), giải nén ra thư mục đó; cần `apt-get install wabt`.
- Chưa thử trên bandlab.com thật (mạng phiên chặn). Nếu BandLab đổi tên dịch vụ Angular → sửa `extension/src/page.ts`.
- Logo: GPT → `tools/icons/snap-logo.py` (ô 19.594 / 17.07) → `assets/ui/brand/`, `extension/icons/`.
- Việc kế tiếp gợi ý: đưa plugin lên Chrome Web Store / Edge Add-ons (chủ cần tài khoản dev), module mới (xem PLAN-0.1.0 mục 6), máy chủ thật.
- Chủ cần quyết: máy chủ thật (VPS), khoá ký app, tài khoản Chrome Web Store.

## 1. Cách chạy
```
bun install
bun tools/build.ts          # web → dist/KamiAIO
bun agent/index.ts          # agent + host thử, mở http://127.0.0.1:17321
bun server/index.ts         # host thật (đọc server/config.txt)
node tools/pipeline/gate.mjs g0
bun tests/e2e/run.ts        # ảnh vào tests/e2e/out
bun tests/e2e/bandlab.ts    # plugin + BandLab giả lập (cần dump)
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
- Phiên 1 (tiếp): logo GPT, BandLab giả lập (dịch lại wasm), plugin 0.2.0 + e2e trên giả lập.
