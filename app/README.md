# app/ — KamiAIO.exe (Godot 4.8, GDScript)

App thật, vẽ bằng GPU (renderer Compatibility / OpenGL 3), không webview. Mở bằng `godot --path app` (từ mã nguồn app tự
chạy `bun agent/index.ts`); build Windows bằng `bun tools/build.ts --exe` (preset `export_presets.cfg`, pck nhúng trong exe).

## Lớp (kiểm bằng `tools/check-boundaries.ts`)
| Thư mục | Được dùng | Việc |
|---|---|---|
| `shared/` | — | thuần: `validate.gd`, `version.gd` (bump.ts sửa), `files.gd` (FileSpace: thư mục riêng của module, chặn `..`), `layout.gd` (tính bố cục cửa sổ app + BandLab theo vùng làm việc / DPI) |
| `core/` | shared | `look.gd` (theme từ FullAsset: 9-slice, font, biến thể kiểu), `ui.gd` (autoload Ui: nút, khung, ô nhập, modal, toast, chọn file), `auto_grid.gd`, `i18n.gd`, `sfx.gd`, `prefs.gd`, `screen.gd` |
| `runtime/` | core, shared | `agent.gd` (chạy agent ngầm, lấy địa chỉ), `api.gd` (HTTP), `hub.gd` (WS, nguồn thời gian, lệnh connector), `session.gd` (trạng thái, nạp ngôn ngữ), `router.gd`, `modules.gd` (nạp `main.gd` của module), `sdk.gd` (KamiSDK), `studio.gd` (mở BandLab dạng app, xếp cửa sổ, dữ liệu KamiAIO Dock, báo BandLab đổi giao diện) |
| `features/<x>/` | runtime, core, shared | `setup`, `auth` (đăng nhập / đăng ký / PIN), `shell` (thanh trên, menu, Home; gọn khi cửa sổ < 1000 px), `store`, `settings`, `studio` (menu Bố cục, thanh nổi, phím Ctrl+Alt+0..5) — không preload lẫn nhau |
| `main.gd` | tất cả | khởi động và chọn màn: setup / offline / auth / pin / app; ghép nút Bố cục vào thanh trên |

Autoload (thứ tự trong `project.godot`): Prefs, Agent, Api, I18n, Sfx, Ui, Hub, Session, Router, Modules, Studio.

## Studio Link (0.4.0)
- Bố cục: `bandlab_left` (BandLab 2/3 trái), `bandlab_right`, `bandlab_top`, `float` (BandLab phóng to + thanh nổi luôn trên
  cùng, app thu nhỏ), `two_screens` (một màn → tự về `bandlab_left`), `free`. App đặt mình bằng `DisplayServer` (tính cả
  thanh tiêu đề: `Layout.client_rect`), BandLab đặt qua `POST /api/bandlab/layout` (DIP = px / (DPI/96); Windows nới 7 px
  viền vô hình). Nhớ `layout` / `layout_split` trong `settings.cfg`; tự áp khi BandLab vừa kết nối (`layout_auto`).
- Dock: module gọi `sdk.dock.set_line(câu, câu_sau)` / `sdk.dock.set_files([{path, name}])` (manifest `"dock": {lines, files}`)
  → `Studio` → `Hub.send_dock` (kèm chữ đã dịch) → agent làm sạch → trang BandLab (chỉ tên file, không đường dẫn).
- Tuỳ chọn (Cài đặt): `bandlab_app` (mở dạng app), `dock_on`, `layout_auto`.
- Cài đặt → "Liên hệ hỗ trợ" mở `appConfig.supportUrl` (chỉ https) bằng trình duyệt mặc định (0.8.2).

## Gói thuê bao (0.8.0)
- `features/store/plan.gd` (trang `plan` = "Gói của tôi": hạn, dùng thử, gói 1 / 3 / 6 tháng, giá / tháng + tiết kiệm,
  Pro / Ultra "Sắp ra mắt"), `features/store/pay.gd` (hộp chuyển khoản QR dùng chung cho module + gói, hỏi đơn mỗi 4 s).
- Session đổi `owned` / `plans` → nạp lại module + vẽ lại trang. Báo trước 3 ngày và 1 ngày (toast, nhớ trong Prefs
  `plan_warned`), hết hạn: Home hiện module bị khoá + nút "Gia hạn" (dữ liệu giữ nguyên).
- Lambda gọi sau `await` (đóng hộp thanh toán, timer) phải kiểm `is_instance_valid(node)` vì trang có thể đã vẽ lại.

## Quy ước
- Chữ luôn qua khoá i18n (`Ui.text("khoa")`, `label = "khoa"`); chữ thô (tên bài, số) dùng `Ui.raw`.
- Nút: `Ui.button({label, icon, variant: wood|white|red|ghost, size: sm|md|lg, name, on_click})`. Tên node mặc định = khoá
  với `.` → `_` (e2e tìm nút theo tên). Chỗ bấm ≥ 44 px (sm = 36 chỉ cho nút phụ).
- Panel đặt `theme = Ui.ink` (chữ nâu) — chữ con tự đổi màu; nền tối dùng `Ui.cream`.
- Lambda chụp biến cục bộ theo giá trị → giữ trạng thái trong Dictionary (`ref`) hoặc biến thành viên.
- `low_processor_mode` bật (CPU thấp khi rảnh). Cài đặt app: `user://settings.cfg` = `%APPDATA%\KamiAIO\settings.cfg`.
- Biến môi trường cho test: `KAMI_AGENT_URL` (dùng agent có sẵn), `KAMI_E2E=<script.gd>` (driver), `KAMI_SHOTS`, `KAMI_BUN`.
