# extension — plugin trình duyệt "KamiAIO Connector" (MV3)

Chrome / Edge / Cốc Cốc (đều Chromium, ≥ 116). Build ra `dist/KamiAIO/extension/` (`bun tools/build.ts`); người dùng "Load unpacked" thư mục đó (hướng dẫn trong app: Cài đặt → BandLab plugin).

| File | Chạy ở đâu | Việc |
|---|---|---|
| `src/page.ts` | trang BandLab, world MAIN | đọc AngularJS của BandLab: `EditorState.crTime/isPlaying`, `EditorRevision.current.metronome.bpm`; làm lệnh `importFile` (`EditorImporter.importFile({file,name,time})`), `play`/`pause` (`EditorPlayback.togglePlay/pausePlay`), `seek` (`EditorPlayer.setPlaybackPosition`) |
| `src/content.ts` | trang BandLab, isolated | cầu nối page ⇄ background (`window.postMessage` ⇄ `chrome.runtime` Port), ghép file từ các khúc base64 |
| `src/background.ts` | service worker | WebSocket tới agent `ws://127.0.0.1:<port>/ws` (`hello role=connector name=bandlab`) khi có tab Studio; `ping` 20 s; tải file qua vé `/dl/<vé>` rồi chia khúc 1 MB |
| `src/popup.ts` + `popup.html/css` | cửa sổ icon | trạng thái + đổi cổng (lưu `chrome.storage.local`) |
| `src/logic.ts` | thuần | quy tắc gửi transport, cổng, vé, base64/khúc — unit test `tests/unit/extension.test.ts` |
| `src/messages.ts` | kiểu | thông điệp nội bộ |
| `_locales/en/` | | chữ của plugin (thêm `_locales/vi/messages.json` nếu muốn dịch) |
| `icons/` | | sinh bởi `tools/icons/snap-logo.py` |

Ranh giới: `extension/` chỉ import `src/shared` (kiểm bởi `tools/check-boundaries.ts`). Typecheck riêng: `bunx tsc -p extension` (kiểu `@types/chrome`). Build dạng IIFE (content script không nạp được ESM).

Bảo mật:
- Agent chỉ nhận WS từ chính nó hoặc `chrome-extension://…`; trang BandLab không tự nối được.
- Plugin không gọi được `/api/*` của agent. Muốn đưa file, app gửi lệnh có url `/api/files/<module>/read?path=…` → agent đổi thành vé một lần (10 phút) → plugin chỉ tải đúng file đó. `isTicketUrl()` từ chối mọi url khác.

Thử: `bun tests/e2e/bandlab.ts` (cần bản dump BandLab, xem `tools/bandlab-sim/README.md`).
BandLab đổi mã (tên dịch vụ Angular) → sửa `src/page.ts`, chạy lại e2e trên dump mới.
