# src/ — giao diện app

Không framework. Dựng DOM bằng `h()` trong `core/ui.ts`; khung / nút là border-image 9-slice từ `assets/ui/` (FullAsset).

- `shared/` thuần, không DOM: `contracts.ts` (TransportState, ModuleManifest, WsMessage…), `lyrics/` (model, lrc, srt, tap), `clock.ts`, `validate.ts`, `configtxt.ts`, `i18n-core.ts`, `version.ts`, `app-version.ts` (do bump.ts sửa), `sdk-types.ts` (hợp đồng KamiSDK cho module).
- `core/`: `ui.ts` (UiKit), `i18n.ts`, `sfx.ts`, `events.ts`, `theme.css`.
- `app/`: `api.ts`, `hub.ts` (WS + chọn nguồn thời gian + BroadcastChannel giữa cửa sổ), `router.ts` (`#/<route>?…`, module: `#/<id>/<route>`), `session.ts`, `modules.ts`, `sdk.ts`.
- `features/`: `setup`, `auth` (đăng nhập / đăng ký / PIN), `shell` (thanh trên, menu bên, Home), `store`, `settings`.
- `main.ts`: nạp ngôn ngữ → hub → chọn màn: setup / offline / auth / pin / app.

Thêm trang lõi: viết `features/<x>/index.ts`, đăng ký route trong `main.ts`, thêm khoá vào `lang/en.json`.
`?bare=1` ẩn thanh trên + menu (dùng cho cửa sổ lời).
