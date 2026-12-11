# HANDOFF — bàn giao giữa các phiên

## 0. Đang ở đâu (đọc mục này trước)
- Nhánh: `claude/kamiaio-v0.1.0` (giữ tên nhánh cũ). Bản: **0.3.0 "Native"** (`PLAN-0.3.0.md`).
- App là **Godot 4.8** (`app/`), không webview / Electron / plugin. Agent Bun chạy ngầm (`KamiAIO-agent.exe`), mở BandLab
  trong trình duyệt thật (profile riêng, CDP chỉ 127.0.0.1) và tiêm `agent/bandlab/page.ts`.
- Gate g0 xanh. e2e: `bun tests/e2e/run.ts` (app Godot thật dưới xvfb, ảnh `01`–`13`) và `xvfb-run -a bun tests/e2e/bandlab.ts`
  (CDP + BandLab giả lập, ảnh `bl-*`) xanh; ảnh đã tự xem.
- Bộ cài: `bun tools/build.ts --installer` → `release/KamiAIO-Setup-0.3.0.exe` (~110 MB, kèm ffmpeg LGPL, **chưa ký**).
  Chưa chạy thử trên Windows thật (phiên này là Linux): cần chủ cài thử.
- Dump BandLab ở `/opt/bandlab-dump` (ngoài repo; có dữ liệu tài khoản của chủ — không commit, không đóng gói). Phiên mới
  cần dump: hỏi chủ file zip `www.bandlab.com.zip`, giải nén ra thư mục đó; cần `apt-get install wabt`.
- Máy build cần: godot 4.8 (`/usr/local/bin/godot`) + export template Windows (`~/.local/share/godot/export_templates/4.8.stable/`),
  `makensis`, bun, ffmpeg, xvfb.
- **Lộ trình chủ giao tới 1.0.0** (làm lần lượt, mỗi bản đủ quy trình CLAUDE.md mục 2):
  - 0.4.0 "Studio Link": BandLab mở dạng `--app`, bố cục chia màn (5 kiểu, hàm thuần + CDP `Browser.setWindowBounds`),
    thanh nổi luôn trên cùng, "KamiAIO Dock" (Shadow DOM) trong trang BandLab, `sdk.dock`.
  - 0.5.0 "Toolbox": Audio Tools, Tempo & Key, Sample Library, Lyrics Pad, Reference A/B, Project Notes, Karaoke nâng cấp.
  - 0.6.0 "Comfort": tiếng Việt, tour, Ctrl+K, kéo thả file, phóng to, một bản chạy, khay, undo, log, hiệu năng.
  - 0.7.0 "Live": máy chủ PikaMC (Pterodactyl), HTTPS, sao lưu, trang quản trị, tự cập nhật, ký app.
  - 0.8–0.9 RC: chủ thử trên Windows + bandlab.com thật, rà bảo mật. 1.0.0 khi đủ tiêu chí (chủ xác nhận).
- Chủ cần làm / quyết: thử bộ cài trên Windows 10 / 11 + BandLab thật; khoá ký app; máy chủ thật (PikaMC) + tên miền.

## 1. Cách chạy
```
bun install
godot --path app                       # chạy app từ mã nguồn (tự chạy bun agent/index.ts)
bun tools/build.ts --installer         # → release/KamiAIO-Setup-<ver>.exe
bun server/index.ts                    # host thật (đọc server/config.txt)
node tools/pipeline/gate.mjs g0        # g1 = + e2e
bun tests/e2e/run.ts                   # app Godot dưới xvfb, ảnh vào tests/e2e/out
xvfb-run -a bun tests/e2e/bandlab.ts   # CDP + BandLab giả lập (cần dump)
```

## 2. Quyết định đã chốt
- App PC thật (Godot) + bộ cài; không webview / Electron. BandLab trong trình duyệt thật (Chrome / Edge / Cốc Cốc) do agent mở qua CDP.
- Tiếng Anh là chính; chủ tự dịch qua `Documents/KamiAIO/lang/`.
- Bắt buộc online: agent heartbeat lên host, quá `offline_grace_sec` thì khoá app.
- Đăng nhập email / username + mật khẩu, rồi PIN 6 số (mở khoá `pin_unlock_hours` giờ).
- Thanh toán SePay: mã đơn = tiền tố chữ + số, webhook HMAC hoặc API key, trả đúng `{"success": true}`.
- Cửa sổ lời "ghim trên cùng" = cửa sổ Godot `always_on_top`; video nền karaoke chuyển sang Theora `.ogv`.

## 3. Lịch sử phiên
- Phiên 1: đọc BandLab (chỉ đọc), viết PLAN, làm toàn bộ 0.1.0. Sau đó: icon bằng pixel-mcp, dấu K tạm, prompt logo GPT.
- Phiên 1 (tiếp): logo GPT, BandLab giả lập (dịch lại wasm), plugin 0.2.0 + e2e trên giả lập.
- Phiên 2: bỏ web UI / plugin / Electron theo yêu cầu chủ → 0.3.0 "Native": app Godot, agent CDP, Karaoke GDScript, bộ cài NSIS.
