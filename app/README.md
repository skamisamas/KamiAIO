# app/ — KamiAIO.exe (Godot 4.8, GDScript)

App thật, vẽ bằng GPU (renderer Compatibility / OpenGL 3), không webview. Mở bằng `godot --path app` (từ mã nguồn app tự
chạy `bun agent/index.ts`); build Windows bằng `bun tools/build.ts --exe` (preset `export_presets.cfg`, pck nhúng trong exe).

## Lớp (kiểm bằng `tools/check-boundaries.ts`)
| Thư mục | Được dùng | Việc |
|---|---|---|
| `shared/` | — | thuần: `validate.gd`, `version.gd` (bump.ts sửa), `files.gd` (FileSpace: thư mục riêng của module, chặn `..`) |
| `core/` | shared | `look.gd` (theme từ FullAsset: 9-slice, font, biến thể kiểu), `ui.gd` (autoload Ui: nút, khung, ô nhập, modal, toast, chọn file), `auto_grid.gd`, `i18n.gd`, `sfx.gd`, `prefs.gd`, `screen.gd` |
| `runtime/` | core, shared | `agent.gd` (chạy agent ngầm, lấy địa chỉ), `api.gd` (HTTP), `hub.gd` (WS, nguồn thời gian, lệnh connector), `session.gd` (trạng thái, nạp ngôn ngữ), `router.gd`, `modules.gd` (nạp `main.gd` của module), `sdk.gd` (KamiSDK) |
| `features/<x>/` | runtime, core, shared | `setup`, `auth` (đăng nhập / đăng ký / PIN), `shell` (thanh trên, menu, Home), `store`, `settings` — không preload lẫn nhau |
| `main.gd` | tất cả | khởi động và chọn màn: setup / offline / auth / pin / app |

Autoload (thứ tự trong `project.godot`): Prefs, Agent, Api, I18n, Sfx, Ui, Hub, Session, Router, Modules.

## Quy ước
- Chữ luôn qua khoá i18n (`Ui.text("khoa")`, `label = "khoa"`); chữ thô (tên bài, số) dùng `Ui.raw`.
- Nút: `Ui.button({label, icon, variant: wood|white|red|ghost, size: sm|md|lg, name, on_click})`. Tên node mặc định = khoá
  với `.` → `_` (e2e tìm nút theo tên). Chỗ bấm ≥ 44 px (sm = 36 chỉ cho nút phụ).
- Panel đặt `theme = Ui.ink` (chữ nâu) — chữ con tự đổi màu; nền tối dùng `Ui.cream`.
- Lambda chụp biến cục bộ theo giá trị → giữ trạng thái trong Dictionary (`ref`) hoặc biến thành viên.
- `low_processor_mode` bật (CPU thấp khi rảnh). Cài đặt app: `user://settings.cfg` = `%APPDATA%\KamiAIO\settings.cfg`.
- Biến môi trường cho test: `KAMI_AGENT_URL` (dùng agent có sẵn), `KAMI_E2E=<script.gd>` (driver), `KAMI_SHOTS`, `KAMI_BUN`.
