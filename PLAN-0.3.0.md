# PLAN 0.3.0 "Native" — app PC thật, không webview

## Yêu cầu gốc (chủ)
- "app tôi là app phải down về máy có file setup … đầy đủ mà ko phải app web … chỉ dùng pc thôi vì có thể inject từ app sang web"
- "Tuyệt đối ko làm app webview tôi cần là một app thật sự"

## Quyết định
- Giao diện viết lại bằng **Godot 4.8 (GDScript)**: tự vẽ bằng GPU, cửa sổ thật của Windows, không HTML / webview / Electron.
  Skin vẫn là FullAsset (9-slice bằng `StyleBoxTexture`), font BoldPixels, âm thanh `sfx`.
- **Agent** (Bun, `KamiAIO-agent.exe`) chạy ngầm cạnh app (không cửa sổ console): giữ phiên host, kho module, ngôn ngữ, ffmpeg,
  WS nguồn thời gian. Không phục vụ giao diện web nữa.
- **BandLab**: agent mở **trình duyệt thật của máy** (Chrome / Edge / Cốc Cốc, hồ sơ riêng `Documents/KamiAIO/.kami/browser`)
  bằng cổng gỡ lỗi CDP rồi **tiêm script** vào trang BandLab (`Page.addScriptToEvaluateOnNewDocument` + `Runtime.addBinding`).
  Không extension, không webview. File WAV gửi qua CDP theo từng mảnh base64.
- Xoá: `extension/`, `desktop/` (Electron), giao diện web `src/core|app|features|main.ts|index.html`, vé `/dl/`, `/api/files`.
- Module = `manifest.json` + `main.gd` (GDScript, `func activate(sdk) -> Dictionary` route → `func(page, params)`).
  Chỉ dùng `sdk` + lớp Control của Godot; không `res://`, không autoload của app (kiểm bằng `check-boundaries`).
- Video nền karaoke: Godot chỉ phát Ogg Theora → khi nhập video, ffmpeg làm thêm `video.ogv` (không âm thanh).
- Cửa sổ lời: `Window` của Godot — "ghim trên cùng" (`always_on_top`) hoặc cửa sổ thường; kéo mép đổi cỡ.

## Hợp đồng
- Agent ← app: `KAMI_DESKTOP=1`, `KAMI_URL_FILE=<file>` (agent ghi `http://127.0.0.1:<port>/`), `KAMI_PARENT_PID`.
- API mới: `POST /api/bandlab/open` → `{ok, browser}`; `GET /api/bandlab` → `{running, connected, browser}`.
- WS giữ nguyên: `hello / transport / connectors / status / job / command{id} / result{id}`. Connector `bandlab` là nội bộ agent.
- Lệnh `importFile {module, path, name, time}`: agent tự đọc file (chỉ trong thư mục của module) rồi gửi vào trang.
- Biến môi trường test: `KAMI_AGENT_URL` (app dùng agent có sẵn), `KAMI_E2E=<script.gd>` (lái app + chụp ảnh),
  `KAMI_BROWSER`, `KAMI_BROWSER_ARGS` (trình duyệt + cờ cho BandLab giả lập).

## Thứ tự làm
1. Agent: bỏ UI web / files / vé; thêm `bandlab.ts` (CDP) + page script; chế độ desktop ghi URL ra file.
2. Godot `app/`: core (theme, ui kit, i18n, sfx), app (agent process, api, hub, session, modules, sdk, router),
   features (setup, auth, shell, store, settings), shared (lyrics, clock, validate, version).
3. Module karaoke viết lại bằng GDScript.
4. Build: `tools/build.ts` → agent exe + Godot export Windows + ffmpeg LGPL + NSIS `release/KamiAIO-Setup-0.3.0.exe`.
5. Test: unit Bun (agent / server / shared / bandlab logic) + unit GDScript (lyrics) + e2e Godot chụp ảnh
   + e2e BandLab giả lập (agent CDP).
6. Gate g0, docs, bump 0.3.0, push.
