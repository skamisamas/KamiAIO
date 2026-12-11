# CLAUDE.md — luật làm việc cho AI trên KamiAIO

Đọc file này trước tiên. Sau đó: `HANDOFF.md` (mục 0) → `PLAN-<bản đang làm>.md` → README của thư mục sắp sửa.

## 1. Luật tuyệt đối
- **Bí mật**: không bao giờ in, commit, đóng gói hay nhắc lại khoá (admin, OAuth, SePay, số tài khoản ngân hàng, khoá ký app), kể cả khi chủ đã dán vào chat. Cần khoá thì dùng ô nhập bảo mật (`request_credential` / network secret). Nếu đã lộ: nhắc chủ đổi khoá. Đọc file cấu hình chủ gửi thì chỉ xem **tên khoá** (ẩn giá trị).
- `server/config.txt`, `agent/config.txt`, `data/`, `.dev-data/` **không vào git, không vào gói**. `tools/build.ts` tự dừng nếu thấy `config.txt` trong `dist/`. Kiểm thêm: `unzip -l bản.zip | grep -ci config` chỉ được ra các `*.example.txt`.
- Deploy không đụng `config.txt` và `data/` trên máy chủ. Sửa cấu hình máy chủ chỉ thay đúng dòng cần (`setConfigLine`).
- **Máy chủ quyết tiền / quyền**: giá lấy từ config máy chủ, quyền module do host cấp; không tin số liệu client gửi lên.
- **Ký app** bằng đúng khoá của chủ (không có trong repo). Không tạo khoá mới.
- **Hình ảnh**: chỉ dùng FullAsset (`assets/ui/`), thiếu thì vẽ bằng pixel-mcp (`tools/icons/`, bảng màu BookLite) hoặc MagicPixel. Không ảnh người thật, không ảnh có bản quyền.
- Không tạo pull request trừ khi được bảo. Không ghi tên model vào commit / code.
- **Chỉ phiên chính tăng phiên bản** (`bun tools/bump.ts`).
- Chỉ hỏi chủ khi thật sự phải để chủ quyết: tiền, máy chủ thật, khoá ký, nội dung nhạy cảm.

## 2. Quy trình mỗi phiên bản
1. Viết `PLAN-X.Y.Z.md` (yêu cầu gốc, hợp đồng, thứ tự làm).
2. Làm hết trong một lượt, commit WIP dọc đường.
3. `node tools/pipeline/gate.mjs g0` phải xanh (typecheck + ranh giới + i18n + docs + unit + build). `g1` thêm e2e.
4. Chụp ảnh mọi màn hình mới (`bun tests/e2e/run.ts` → `tests/e2e/out/`), **tự xem** từng ảnh: PC 1366×800 + điện thoại 390×844, chỗ bấm ≥ 44px, chữ không tràn.
5. Cập nhật `CLAUDE.md` (mục 5), `HANDOFF.md` mục 0, README thư mục đã sửa, `CHANGELOG.md`.
6. Push nhánh `claude/...`. Không PR.

## 3. Bản đồ kỹ thuật
- Bun 1.4 + TypeScript strict. Không framework UI: `src/core/ui.ts` (h(), button, panel… dựng bằng border-image 9-slice từ FullAsset).
- **Lớp** (kiểm bằng `tools/check-boundaries.ts`):
  - `src/shared` thuần (không DOM) → dùng chung cho mọi nơi.
  - `src/core` (i18n, ui kit, âm thanh, theme.css) → shared.
  - `src/app` (api, hub WS, router, session, nạp module, SDK) → core, shared.
  - `src/features/<x>` (setup, auth, shell, store, settings) → app, core, shared; **không import feature khác**.
  - `src/main.ts` ghép tất cả.
  - `modules/<id>` chỉ dùng `src/shared` + **KamiSDK** (`src/shared/sdk-types.ts`). Không import core/app.
  - `server/` (host tổng) → shared. `agent/` (.exe) → server (host thử chạy kèm) + shared.
  - `extension/` (plugin trình duyệt) → chỉ shared. Typecheck riêng `bunx tsc -p extension`.
- **Agent** (`agent/`): máy chủ nội bộ 127.0.0.1:17321, phục vụ UI, file, ffmpeg, WS `/ws`, chuyển tiếp đăng nhập lên host (giữ token, UI không thấy token). Chặn Host/Origin lạ.
- **Host** (`server/`): SQLite, tài khoản + PIN, kho module (`.kpkg.json`), SePay webhook.
- **Module**: `manifest.json` + `index.js` (ESM, `export default activate(sdk)` → `{ routes }`). Menu dựng từ manifest; thứ tự / ẩn do `menu_order` trong config host.
- **Nguồn thời gian**: mọi nguồn phát `TransportState {source, playing, timeSec, bpm?, sentAt}` qua WS. Module chỉ đọc `sdk.transport`.
- **Plugin BandLab** (`extension/`): page (world MAIN, đọc Angular của BandLab) ⇄ content ⇄ service worker ⇄ WS agent. Lệnh `command {id}` → `result {id}` về đúng UI. File cho plugin chỉ qua vé một lần `/dl/<vé>` (agent tự đổi url `/api/files/…/read`). Xem `extension/README.md`.
- **BandLab giả lập**: `tools/bandlab-sim/` + bản dump của chủ (ngoài repo, chứa dữ liệu tài khoản — không commit). e2e: `bun tests/e2e/bandlab.ts`.
- **i18n**: `lang/en.json` (app) + `modules/<id>/lang/en.json` + `Documents/KamiAIO/lang/*.json` (người dùng tự dịch). Mảng chuỗi = nhiều dòng (`# ` tiêu đề, `- ` gạch đầu dòng). Thiếu khoá → tiếng Anh.
- **Âm thanh**: `assets/ui/sfx/*.mp3`, gọi `sfx(name)`; nút / modal / toast tự phát.

## 4. Bẫy đã gặp
- `crypto.timingSafeEqual` không có trên crypto toàn cục của Bun → import từ `node:crypto`.
- HostLink: chỉ xoá phiên khi lỗi 401 có `error === 'unauthorized'` (PIN sai cũng là 401 nhưng không được đăng xuất).
- WAV trong Sounds.rar có ảnh bìa PNG nhúng → chuyển bằng `-map 0:a:0 -map_metadata -1`.
- Khoá i18n trông giống tên file (`karaoke.media.wav`) bị bộ kiểm bỏ qua → đặt tên khác (`wavFile`).
- Offset lời theo chuẩn LRC: dương = lời hiện **sớm hơn**. Tính tập trung ở `lyricClock()` (`modules/karaoke/src/song.ts`).
- `tsconfig` của TS 7 không còn `baseUrl`.
- e2e không nằm trong typecheck (Playwright cài toàn cục, không có kiểu).
- Đăng nhập lại giữ nguyên trang đang mở (hash), không về Home.
- Bun chỉ gắn icon/tên vào exe (`--windows-icon`) khi build **trên Windows**; build chéo từ Linux thì exe không có icon.
- Bản dump BandLab: DevTools lưu `.wasm` dạng chữ WAT và đặt nhãn sai sau `delegate` (V8 không pop label stack) → `tools/bandlab-sim/fixwat.py` giả lập lỗi đó để ra độ sâu đúng. `route.fulfill` file 88 MB làm vỡ pipe DevTools (100 MB) → phục vụ dump bằng máy chủ HTTPS thật + `--host-resolver-rules`.
- Dump thiếu `encoderWorker` của BandLab → `importFile` báo "file corrupted"; dùng `tools/bandlab-sim/stubs/encoderWorker.js`.
- `EditorImporter.importFile` của BandLab nuốt lỗi (tự hiện thông báo, vẫn resolve) → plugin đếm số track trước / sau để biết thành công.
- e2e chạy agent cổng ngẫu nhiên; plugin mặc định 17321 → e2e nhập cổng qua popup.
- pixel-mcp: `quantize_palette` chỉ thật sự giảm màu khi `convert_to_indexed: true`; vẽ viền **trước** khi giảm màu, nếu không màu viền bị đổi sang màu gần nhất.
- Cùng commit Aseprite: mạng chặn tải zip GitHub → clone libjpeg-turbo và trỏ SOURCE_DIR.

## 5. Trạng thái hiện tại
- Bản **0.2.0 "Connector"** — xong: plugin BandLab (theo playhead, phát / dừng / tua, Send to BandLab thành track mới), mục plugin trong Cài đặt, logo chính thức. Đã chạy thật trên BandLab Studio giả lập từ dump.
- 0.1.0 "Foundation": host, agent, giao diện, hệ module, module Karaoke, build `.exe` (chưa ký), e2e chụp ảnh.
- Chưa có: đưa plugin lên Chrome Web Store (cần tài khoản của chủ), máy chủ thật (đang dùng host thử chạy kèm `host_url = embedded`), ký app, ffmpeg.exe trong gói (chủ tự bỏ vào `ffmpeg/`). Chưa thử trên BandLab thật (mạng phiên này chặn bandlab.com).
- Icon thiếu (mic, lyrics, folder…) vẽ lại bằng pixel-mcp + Aseprite không giao diện (`tools/icons/README.md`).
- Logo chính thức (GPT, `docs/ux/logo-*-gpt.png`) đã chuẩn lưới bằng `tools/icons/snap-logo.py` → `assets/ui/brand/` + `extension/icons/`.
