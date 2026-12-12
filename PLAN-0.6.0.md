# PLAN 0.6.0 "Comfort"

## Yêu cầu gốc (chủ giao)
- vi.json cho app + mọi module; chọn ngôn ngữ lúc cài lần đầu (mặc định = ngôn ngữ hệ điều hành).
- Tour lần đầu; bảng lệnh Ctrl+K; phím tắt.
- Kéo thả file → chọn module; phóng to giao diện 100–200 %; nhớ vị trí / cỡ cửa sổ; chỉ một bản chạy; icon khay; chạy cùng Windows.
- Karaoke undo/redo + 10 bản sao lưu xoay vòng.
- Lỗi dễ hiểu + "mở thư mục log"; log xoay vòng, không có bí mật.
- Xuất / nhập cài đặt; xem dung lượng; dọn file tạm; hiệu năng.
- Sửa trang dư ~20 px ngang ở cửa sổ 1/3 (455 px).

## Thiết kế
### Agent (Bun)
- `agent/log.ts` (thuần + ghi file): `redact(text)` che token / key / pin / password / Authorization / số dài (tài khoản);
  `RotatingLog(dir, {maxBytes 1 MB, files 5})` → `<dataDir>/logs/agent.log`, `agent.1.log`…; `console.*` của agent đi qua đây.
- `agent/system.ts` (thuần, unit test): `autostartArgs(enabled, exe)` (lệnh `reg` HKCU\…\Run, tên `KamiAIO`),
  `diskUsage(dir)` (cỡ từng thư mục con), `cleanupTargets(dir)` (thư mục `tmp/` của module, `.kami-video-*` sót, log cũ),
  `exportSettings` / `importSettings` (chỉ các khoá được phép: lang, browser, mp3_bitrate…; không token, không đường dẫn bí mật).
- API: `GET/POST /api/system/autostart`, `GET /api/system/disk`, `POST /api/system/cleanup`, `POST /api/system/open-logs`,
  `GET /api/system/export`, `POST /api/system/import`.

### App (Godot)
- Autoload mới `Desk` (`app/runtime/desk.gd`): cửa sổ (nhớ vị trí / cỡ / phóng to, giữ trong màn hình), phóng to giao diện
  (`content_scale_factor` 1.0–2.0, Ctrl+= / Ctrl+- / Ctrl+0), một bản chạy (TCP 127.0.0.1 cổng ngẫu nhiên ghi ở
  `user://instance.txt`; bản thứ hai gửi `show` + file rồi thoát), khay (`DisplayServer.create_status_indicator` khi hỗ trợ;
  "đóng thì thu xuống khay"), file thả vào (`files_dropped` → tín hiệu `files_opened`).
- `app/features/comfort/`: `palette.gd` (Ctrl+K: tìm trang / lệnh, ↑↓ Enter Esc), `shortcuts.gd` (Ctrl+1..9 mục menu,
  Ctrl+, Cài đặt, Ctrl+L khoá, F1 phím tắt), `tour.gd` (lần đầu vào khung app: 5 bước, có "Bỏ qua"), `drop.gd`
  (file thả vào → chọn module nhận theo đuôi file).
- Module khai `"opens": ["wav", "mp3", …]` trong manifest + route `"@open"` nhận `{paths}`; `sdk.files.import_from(path, sub)`.
- Cài đặt: thẻ "Giao diện & cửa sổ" (phóng to, khay, chạy cùng Windows, tour lại), thẻ "Dữ liệu" (dung lượng, dọn tạm,
  mở log, xuất / nhập cài đặt).
- Lỗi dễ hiểu: `Ui.error(key, detail)` toast lỗi có nút "Mở log"; Godot ghi log file (`user://logs`, 5 file).
- Ngôn ngữ: lần đầu chọn theo `OS.get_locale_language()` nếu có bản dịch; `lang/vi.json` + `modules/*/lang/vi.json`.
- Karaoke: `history.gd` (thuần: undo / redo theo ảnh chụp song, tối đa 50) + sao lưu `Backups/song-<thời gian>.json` giữ 10.
- 455 px: sửa trang dư ngang (page_head xuống dòng, lưới 1 cột, nút co).

## Thứ tự
1. Agent log + system (+ unit test). 2. Desk (cửa sổ, scale, một bản, khay, thả file). 3. Comfort (palette, phím, tour,
drop) + Cài đặt. 4. Karaoke undo / backup. 5. 455 px. 6. vi.json. 7. e2e comfort + ảnh. 8. Tài liệu, bump, push.

## Chưa thử được ở đây (Linux)
Khay hệ thống, chạy cùng Windows (registry), một bản chạy trên Windows → chủ thử ở RC.
