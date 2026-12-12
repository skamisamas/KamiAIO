# CLAUDE.md — luật làm việc cho AI trên KamiAIO

Đọc file này trước tiên. Sau đó: `HANDOFF.md` (mục 0) → `PLAN-<bản đang làm>.md` → README của thư mục sắp sửa.

## 1. Luật tuyệt đối
- **Bí mật**: không bao giờ in, commit, đóng gói hay nhắc lại khoá (admin, OAuth, SePay, số tài khoản ngân hàng, khoá ký app), kể cả khi chủ đã dán vào chat. Cần khoá thì dùng ô nhập bảo mật (`request_credential` / network secret). Nếu đã lộ: nhắc chủ đổi khoá. Đọc file cấu hình chủ gửi thì chỉ xem **tên khoá** (ẩn giá trị).
- `server/config.txt`, `agent/config.txt`, `data/`, `.dev-data/` **không vào git, không vào gói**. `tools/build.ts` tự dừng nếu thấy `config.txt` trong `dist/`. Kiểm thêm: `unzip -l bản.zip | grep -ci config` chỉ được ra các `*.example.txt`.
- Deploy không đụng `config.txt` và `data/` trên máy chủ. Sửa cấu hình máy chủ chỉ thay đúng dòng cần (`setConfigLine`).
- **Máy chủ quyết tiền / quyền**: giá lấy từ config máy chủ, quyền module do host cấp; không tin số liệu client gửi lên.
- **Ký app** bằng đúng khoá của chủ (không có trong repo). Không tạo khoá mới.
- **Hình ảnh**: chỉ dùng FullAsset (`app/assets/ui/`), thiếu thì vẽ bằng pixel-mcp (`tools/icons/`, bảng màu BookLite) hoặc MagicPixel. Không ảnh người thật, không ảnh có bản quyền.
- Không tạo pull request trừ khi được bảo. Không ghi tên model vào commit / code.
- **Chỉ phiên chính tăng phiên bản** (`bun tools/bump.ts`).
- Chỉ hỏi chủ khi thật sự phải để chủ quyết: tiền, máy chủ thật, khoá ký, nội dung nhạy cảm, điều khoản BandLab.
- **App là app thật (Godot)**. Tuyệt đối không webview / Electron / giao diện web. BandLab chạy trong trình duyệt thật
  của máy (Chrome / Edge / Cốc Cốc) do agent mở và điều khiển qua CDP (chỉ 127.0.0.1).

## 2. Quy trình mỗi phiên bản
1. Viết `PLAN-X.Y.Z.md` (yêu cầu gốc, hợp đồng, thứ tự làm).
2. Làm hết trong một lượt, commit WIP dọc đường.
3. `node tools/pipeline/gate.mjs g0` phải xanh (typecheck + ranh giới + i18n + docs + unit + Godot + build). `g1` thêm e2e.
4. Chụp ảnh mọi màn hình mới (`bun tests/e2e/run.ts` → `tests/e2e/out/`), **tự xem** từng ảnh: PC 1366×800, chỗ bấm ≥ 44px, chữ không tràn. (Chỉ PC, không có bản điện thoại.)
5. Cập nhật `CLAUDE.md` (mục 5), `HANDOFF.md` mục 0, README thư mục đã sửa, `CHANGELOG.md`.
6. Push nhánh `claude/...`. Không PR.

## 3. Bản đồ kỹ thuật
- **App** `app/` = Godot 4.8 (GDScript), vẽ bằng GPU, giao diện dựng bằng code từ FullAsset (StyleBoxTexture 9-slice, font BoldPixels).
  Xem `app/README.md`. Lớp (kiểm bằng `tools/check-boundaries.ts`):
  - `app/shared` thuần (validate, version, FileSpace) — không autoload.
  - `app/core` (look = theme, ui = bộ giao diện, i18n, sfx, prefs) → shared; chỉ dùng autoload của core.
  - `app/runtime` (agent, api, hub WS, session, router, modules, sdk) → core, shared.
  - `app/features/<x>` (setup, auth, shell, store, settings) → runtime, core, shared; **không preload feature khác**.
  - `app/main.gd` ghép tất cả.
  - `modules/<id>` = GDScript (`main.gd`: `activate(sdk) -> {route: Callable}`), chỉ dùng `sdk` (`app/runtime/sdk.gd`) +
    lớp của Godot + file của chính nó (preload tương đối). **Không `res://`, không tên autoload.**
- **Agent** `agent/` (Bun → `KamiAIO-agent.exe`, app chạy ngầm khi mở): máy chủ nội bộ 127.0.0.1 (cổng ngẫu nhiên, ghi vào
  `KAMI_URL_FILE`), file của module, ffmpeg (WAV + MP3 + video `.ogv` Theora cho nền karaoke), WS `/ws`, chuyển tiếp đăng
  nhập lên host (giữ token). Chặn Host/Origin lạ. Tự tắt khi app (`KAMI_PARENT_PID`) tắt.
- **BandLab** `agent/bandlab/`: agent mở trình duyệt thật với profile riêng `~/.kami/browser` + `--remote-debugging-port=0`,
  gắn CDP, tiêm `page.ts` (`Page.addScriptToEvaluateOnNewDocument` + `Runtime.addBinding('__kamiSend')`). Lệnh `__kamiRun`,
  file gửi theo khúc 2 MB `__kamiChunk`. Logic thuần ở `logic.ts` (unit test). Xem `agent/README.md`.
- **Host** `server/` (Bun khi dev, **Node ≥ 22.5** trên máy chủ thật PikaMC / Pterodactyl: `node server.mjs`): SQLite
  (`server/sql.ts` bọc bun:sqlite / node:sqlite), tài khoản + PIN (scrypt), kho module (`.kpkg.json`), SePay webhook, sao lưu,
  `/admin` (khoá `admin_key`), `/privacy` `/terms`, bản app mới (`data/releases/`). Giá / quyền do host quyết.
  Gói deploy: `bun tools/deploy-server.ts`. App chỉ tin host `https://` (hoặc 127.0.0.1).
- **Nguồn thời gian**: `{source, playing, time_sec, bpm, sent_at}`; module đọc qua `sdk.transport` (local = phát trong app, bandlab).
- **i18n**: `lang/en.json` + `lang/vi.json` (app) + `modules/<id>/lang/{en,vi}.json` + `Documents/KamiAIO/lang/*.json`. Mảng chuỗi = nhiều dòng
  (`# ` tiêu đề, `- ` gạch đầu dòng). Thiếu khoá → tiếng Anh. Kiểm bằng `tools/check-i18n.ts` (quét cả `.gd`).
- **Build** `tools/build.ts --installer`: agent exe (bun compile), app exe (Godot export, pck nhúng), ffmpeg LGPL (BtbN),
  NSIS → `release/KamiAIO-Setup-<ver>.exe`. Ký bằng khoá của chủ khi có `KAMI_SIGN_PFX` + `KAMI_SIGN_PASS_FILE`
  (`tools/sign.ts`), không thì chưa ký.
- **Tự cập nhật**: host `/api/app/latest` → agent tải (https, kiểm sha256 + cỡ) → người dùng xác nhận → bộ cài `/S /RELAUNCH`.
- **BandLab giả lập**: `tools/bandlab-sim/` + bản dump của chủ (ngoài repo, chứa dữ liệu tài khoản — không commit).

## 4. Bẫy đã gặp
- `crypto.timingSafeEqual` không có trên crypto toàn cục của Bun → import từ `node:crypto`.
- HostLink: chỉ xoá phiên khi lỗi 401 có `error === 'unauthorized'` (PIN sai cũng là 401 nhưng không được đăng xuất).
- WAV trong Sounds.rar có ảnh bìa PNG nhúng → chuyển bằng `-map 0:a:0 -map_metadata -1`.
- Khoá i18n trông giống tên file (`karaoke.media.wav`) bị bộ kiểm bỏ qua → đặt tên khác (`wavFile`).
- Offset lời theo chuẩn LRC: dương = lời hiện **sớm hơn**. Tính tập trung ở `lyric_clock()` (`modules/karaoke/song.gd`).
- `tsconfig` của TS 7 không còn `baseUrl`.
- `tests/e2e` không nằm trong typecheck (Playwright cài toàn cục, không có kiểu).
- Đăng nhập / mở khoá PIN lại giữ nguyên trang đang mở (Router.route), không về Home — e2e phải bấm `menu_home`.
- Bun chỉ gắn icon/tên vào exe (`--windows-icon`) khi build **trên Windows**; build chéo từ Linux thì exe không có icon.
- Bản dump BandLab: DevTools lưu `.wasm` dạng chữ WAT và đặt nhãn sai sau `delegate` (V8 không pop label stack) → `tools/bandlab-sim/fixwat.py` giả lập lỗi đó để ra độ sâu đúng. `route.fulfill` file 88 MB làm vỡ pipe DevTools (100 MB) → phục vụ dump bằng máy chủ HTTPS thật + `--host-resolver-rules`.
- Dump thiếu `encoderWorker` của BandLab → `importFile` báo "file corrupted"; dùng `tools/bandlab-sim/stubs/encoderWorker.js`.
- `EditorImporter.importFile` của BandLab nuốt lỗi (tự hiện thông báo, vẫn resolve) → page script đếm số track trước / sau để biết thành công.
- pixel-mcp: `quantize_palette` chỉ thật sự giảm màu khi `convert_to_indexed: true`; vẽ viền **trước** khi giảm màu, nếu không màu viền bị đổi sang màu gần nhất.
- Cùng commit Aseprite: mạng chặn tải zip GitHub → clone libjpeg-turbo và trỏ SOURCE_DIR.
- **GDScript**:
  - Lambda chụp biến cục bộ **theo giá trị lúc tạo**: `var btn: Button` gán sau khi tạo lambda → trong lambda vẫn `null`;
    lambda tự gọi lại chính nó cũng hỏng. Dùng `var ref := {}` rồi `ref.btn = …`, hoặc biến thành viên của node.
  - Tên trùng builtin / lớp có sẵn: `pass` (từ khoá), `wrap()`, `abs()`, lớp `Skin` → đặt tên khác (`wrapl`, `path_of`, `Look`).
  - Giá trị Variant (từ Dictionary / JSON) không dùng được với `:=` → ghi kiểu rõ (`var p: String = d.path`).
  - Chạy `--script` (SceneTree) thì tên autoload không có → kiểm script app bằng cách chạy project headless
    (`tools/check-godot.ts`); chỉ script không dùng autoload (module, unit) mới chạy `--script`.
  - `run/low_processor_mode` chỉ vẽ khi có thay đổi → `await RenderingServer.frame_post_draw` có thể treo mãi; e2e tắt
    `OS.low_processor_usage_mode` trước khi chụp.
  - Godot chỉ phát video Theora (`.ogv`) → agent chuyển video karaoke sang `video.ogv` (không tiếng) khi nhập.
  - Sau khi đổi tên / chuyển thư mục script: xoá `app/.godot/` rồi `godot --headless --path app --import`.
- Macro Bun không gọi được `Bun.build` → `agent/bandlab/bundle.ts` chạy `bun build` bằng `Bun.spawnSync`.
- CDP: sau khi điều hướng phải có `Page.enable` trước `Runtime.enable` và tiêm lại khi `Runtime.executionContextCreated`
  (isDefault); page script chỉ chạy ở khung trên cùng.
- `xvfb-run` không giết con khi bị kill → e2e bọc godot trong `timeout`.
- Xvfb không có trình quản lý cửa sổ → trình duyệt không phóng to được và cửa sổ không có thanh tiêu đề → e2e chạy
  `openbox` (apt) trên cùng màn hình. App + trình duyệt phải chung `$DISPLAY` → `tests/e2e/studio.ts` chạy cả bài dưới
  `xvfb-run` và app Godot dùng màn hình kế thừa (`inheritDisplay`).
- Trang BandLab chưa có cookie bị chuyển sang `accounts.bandlab.com` → trang lỗi `chrome-error://` (URL không còn
  "bandlab.com"): test lấy trang đầu tiên của trình duyệt, không lọc theo URL.
- CDP `Browser.setWindowBounds` không đặt được cỡ khi cửa sổ đang phóng to / toàn màn → về `normal` trước.
- Cửa sổ Godot: `position` / `size` là vùng khách (không gồm thanh tiêu đề) → dùng `window_get_*_with_decorations` để khít.
- `FileSpace.resolve` từ chối tên bắt đầu bằng "." → thư mục tạm của module đặt `tmp/`, không `.import`.
- e2e `wait_for` tìm node theo tên: nút và cửa sổ trùng tên (`karaoke_stream`) → tìm nhầm; đặt tên khác nhau.
- Khoá route `"@inbox"` không viết lẫn trong dict `{a = …}` → tạo `var routes := {…}` rồi `routes["@inbox"] = …`.
- ebur128 báo −70 LUFS cho im lặng → ngưỡng "im lặng" là ≤ −60.
- `JSON.parse_string` in lỗi ra log khi chuỗi hỏng → dùng `JSON.new().parse()`.
- Ảnh chụp cả màn hình (ffmpeg x11grab) thấy cửa sổ khác đè lên → kiểm vị trí cả hai cửa sổ trước khi kết luận lỗi vẽ.
- `match` viết nhánh một dòng bên trong lambda → lỗi parse; chuyển sang hàm riêng (if / elif).
- `ConfigFile.get_value(s, k, null)` in lỗi khi thiếu khoá → kiểm `has_section_key` trước (Prefs đã làm).
- Phóng to dùng `get_window().content_scale_factor` (chạy cả khi stretch = disabled); cỡ viewport là cỡ logic, nên ở 150 %
  khung gọn (< 1000) bật sớm hơn — đúng ý.
- `set_auto_accept_quit(false)`: Desk tự xử lý đóng cửa sổ (thu xuống khay hoặc `Desk.quit()`); Agent chỉ dừng ở PREDELETE.
- Font BoldPixels gốc 16 px/em: tắt khử răng cưa ở cỡ 12–14 làm mất cột điểm ảnh ("c" thành "o", dấu dính) → dùng
  `FONT_ANTIALIASING_GRAY`.
- e2e muốn `OS.get_locale_language()` = "vi" → đặt `LANG=vi_VN.UTF-8` (và `LC_ALL`) cho tiến trình Godot.
- e2e chạy song song / lặp lại: `KAMI_PREFS_FILE`, `KAMI_INSTANCE_FILE` riêng mỗi lượt, nếu không bản thứ hai chuyển file
  sang app của lượt trước rồi thoát.
- Máy chủ chạy cả Bun lẫn Node: không dùng `Bun.*` trong `server/` (trừ chỗ đã rẽ nhánh). `bun:sqlite` → import tên module
  dựng lúc chạy (top-level await) để `bun build --target=node` không gói nó. `import.meta.main` không có trên Node 22 → lối
  vào deploy là `server.mjs` (ESM, MAIN_FILE của egg) gọi `boot()`. `Bun.password` (argon2) không có trên Node → scrypt (`server/pw.ts`), hash cũ băm
  lại khi đăng nhập. Node 22.5–22.12 cần `--experimental-sqlite` → `server.mjs` tự chạy lại; lọc cảnh báo trước khi require.
- `x-forwarded-for` giả được → chỉ tin header proxy khi `trust_proxy` bật (Cloudflare: `cf-connecting-ip`).
- Khôi phục sao lưu: chép bản nguồn ra chỗ tạm **trước** khi tạo bản sao lưu "trước khi khôi phục" (dọn bớt bản cũ có thể
  xoá đúng file đang khôi phục).
- Gói module là JSON nhưng phải tải dạng byte (`HostLink.call(..., raw=true)`), không thì agent parse rồi `Buffer.from(Object)` lỗi.
- Lambda chạy sau `await` / timer (đóng hộp thanh toán, toast) có thể gặp node đã bị vẽ lại → kiểm `is_instance_valid`.
- Đăng ký **không** tính là "đăng nhập từ IP" (nếu tính, người thứ 3 đăng ký đã bị khoá cả nhóm). Gỡ chặn IP phải xoá
  `login_ips` của IP đó, không thì lần đăng nhập kế tiếp lại bị khoá.
- Tên module chưa cài: lấy từ `lang/<mã>.json` trong gói (`catalog.ts` `localText`, `?lang=`); cài xong phải nạp lại ngôn ngữ.
- Node `http`: `Headers.forEach` gộp nhiều `Set-Cookie` bằng dấu phẩy → trình duyệt chỉ nhận cái đầu; dùng `getSetCookie()`.
- Trang web tải ~20 file tĩnh mỗi lần → không tính `/site/*` vào giới hạn tốc độ chung (không thì 429 ngay trang đầu).
- Máy chủ sau nginx riêng: `trusted_proxies` + `log_requests` để xem yêu cầu có tới và đã trả lời chưa (`-> mã … in N ms`).
- Giới hạn tốc độ của form web cố định trong code (hỗ trợ 3 tin / 10 phút / IP) → e2e chạy 4 lượt cùng IP thì lượt 4 bị chặn; test kiểm luôn câu báo.
- Sau nginx của chủ (privatesocial.site): trả lời `Transfer-Encoding: chunked` không tới được trình duyệt (máy chủ trả lời 3 ms, nginx vẫn 504; HVM cũ dùng Express luôn có `Content-Length`) → `serve.ts` đọc hết thân rồi gửi kèm `Content-Length`; `keepAliveTimeout` 65 s.
- Chủ chọn tạm cho app trỏ `http://matrix.pikamc.vn:26036` (tên miền còn 504): `isTrustedHostUrl(url, DEFAULT_HOST_URL)` chỉ tin đúng địa chỉ http ghi cứng lúc build; tải bản cập nhật vẫn chỉ https. Khi tên miền chạy lại: build lại với `--host=https://privatesocial.site`.
- Google từ chối đăng nhập ("This browser or app may not be secure") trong trình duyệt mở với `--remote-debugging-port` → `bridge.login()` đóng trình duyệt, mở cùng hồ sơ **không** CDP (`loginArgs`), người dùng đóng cửa sổ thì mở lại có CDP (cookie còn trong hồ sơ). Tự chuyển khi thấy trang `accounts.google.com/…/rejected`.
- Panel PikaMC: `files/write` 20 MB → 500, 5 MB được; tải bộ cài lớn = chia 5 MB `<bộ cài>.partN` + `<bộ cài>.parts.json` `{sha256,size,parts}` vào `data/releases/`, restart → máy chủ tự ghép + kiểm sha256 (`joinReleaseParts`). Upload URL của panel (wings-proxy) qua Cloudflare hay 522.
- Label tự xuống dòng đặt `SIZE_SHRINK_CENTER` → co còn 60 px, mỗi dòng một từ; giữ `SIZE_FILL` cho chữ dài.

## 5. Trạng thái hiện tại
- Bản **0.8.3 "Auto-update"** — tự cập nhật qua địa chỉ http chủ chọn (`http://matrix.pikamc.vn:26036`): sha256 đối chiếu
  `release-hashes.json` (HTTPS, repo của chủ); build ghi file đó → **commit + push trước** khi đưa bộ cài lên `data/releases/`.
  Đăng nhập Google trong BandLab qua cửa sổ không CDP. Xem `PLAN-0.8.3.md`.
- Bản **0.8.2 "Support"** — trang `/support` trên web (gửi tin, xem trả lời; IP bị chặn vẫn gửi được) + hộp thư ở `/admin`;
  Cài đặt → "Liên hệ hỗ trợ"; điều khoản: hoàn tiền 7 ngày, trả lời 48 giờ. Chủ để AI tự quyết: `flag`, chưa SMTP, gói BandLab
  = 6 module Toolbox, Karaoke miễn phí (xem `PLAN-0.8.2.md`).
- Bản **0.8.1 "Home"** — trang web của máy chủ (`server/site.ts` + `server/site/`): giới thiệu, tải về (sha256), có gì mới,
  đăng ký / đăng nhập / tài khoản; phiên cookie `kind = 'web'` (API app không nhận), CSRF + Origin, CSP không script, tắt JS vẫn
  chạy; 1366 / 360 px, en + vi. Luật "không web" chỉ áp cho giao diện **app**.
- Bản **0.8.0 "Membership"** — gói BandLab (license `plan:<scope>` + `expires_at`, `canUse` trong `server/modules/plan.ts`,
  `owned` gửi về agent = mọi module dùng được), dùng thử 7 ngày một lần / tài khoản / máy (`x-device-id`), trả trước 1 / 3 / 6
  tháng qua SePay, hết hạn chỉ khoá; chống lạm dụng IP (`abuse.ts`, mặc định `flag`); SMTP tuỳ chọn (`mail.ts`); Pro / Ultra
  tắt; nền KamiApp (`docs/kamiapp.md`); admin quản lý gói / IP / khoá; migration DB theo `user_version`.
- Bản **0.7.0 "Live"** — máy chủ chạy trên Node cho PikaMC (Pterodactyl): `server.mjs`, nghe `0.0.0.0:$SERVER_PORT`, dữ liệu
  `/home/container`, gói deploy không có config / data; tự tạo `config.txt` + `admin_key` lần đầu; sau Cloudflare
  (`trust_proxy`); sao lưu SQLite tự động + khôi phục (CLI + trang admin); trang `/admin` (thống kê, người dùng, cấp / thu
  module, đơn, sao lưu, thông báo); app tự cập nhật (toast khi mở, Cài đặt → Cập nhật, kiểm sha256, hỏi xác nhận, bộ cài
  `/RELAUNCH`); app chỉ tin host https; ký app bằng khoá của chủ (chưa có → bản chưa ký); Quyền riêng tư & điều khoản (bản
  nháp, trong app + `/privacy` `/terms`).
- 0.6.0 "Comfort" — tiếng Việt cho app + mọi module (màn cài đặt chọn sẵn theo ngôn ngữ máy); tour lần đầu;
  Ctrl+K tìm trang / lệnh (không dấu vẫn ra); phím tắt (F1); thả file vào cửa sổ → chọn module (manifest `opens`, route
  `@open`); cỡ hiển thị 100–200 % (Ctrl+= / Ctrl+-); nhớ cửa sổ; một bản chạy (bản thứ hai chuyển file rồi thoát); khay +
  chạy cùng Windows (autoload `Desk`); Karaoke hoàn tác / làm lại + 10 bản sao lưu; lỗi có nút "Mở thư mục log"; log xoay
  vòng che bí mật; xuất / nhập cài đặt; dung lượng + dọn file tạm; cửa sổ 455 px không cuộn ngang.
- 0.5.0 "Toolbox" — 6 module mới bán trong kho (`builtin:false`, giá từ config máy chủ): Audio Tools (đổi định
  dạng, cắt đầu/đuôi, chuẩn −14 LUFS, đo LUFS / True Peak kèm lời khuyên), Tempo & Key (tap, BPM + tông từ file, máy đếm
  nhịp theo transport), Sample Library (thẻ, nghe thử, tìm, gửi vào BandLab), Lyrics Pad (đoạn, âm tiết, hợp âm, gửi sang
  Karaoke), Reference A/B (so cùng độ to), Project Notes (ghi chú theo project BandLab). Karaoke: tách giọng, xuất MP4,
  màn hát cho stream. Agent `POST /api/tools/audio` (`agent/tooljobs.ts`); SDK `sdk.tools`, `sdk.share` / `@inbox`.
- 0.4.0 "Studio Link" — BandLab mở dạng cửa sổ app (`--app`), menu Bố cục 5 kiểu (2/3 trái / phải, trên-dưới,
  toàn màn + thanh nổi luôn trên cùng, hai màn hình) + phím Ctrl+Alt+0..5, tự xếp khi BandLab mở; KamiAIO Dock trong trang
  BandLab (câu karaoke, Send file, "Mở KamiAIO"); `sdk.dock`; báo khi BandLab đổi giao diện; khung app gọn khi hẹp.
- 0.3.0 "Native" — app viết lại bằng Godot (không còn giao diện web / plugin trình duyệt); agent chạy ngầm, mở
  BandLab trong trình duyệt thật và tiêm script qua CDP; module Karaoke viết lại bằng GDScript (lời chạy màu từng chữ, video
  nền Theora, cửa sổ ghim luôn trên cùng, canh giờ bằng tap, Send to BandLab); bộ cài NSIS (kèm ffmpeg LGPL, chưa ký).
- 0.2.0 "Connector" (plugin, đã bỏ), 0.1.0 "Foundation" (host, agent, hệ module, Karaoke bản web).
- Chưa có: máy chủ thật đang chạy (gói deploy sẵn sàng, chủ tải lên PikaMC + tên miền), ký app (cần khoá của chủ), thử trên
  Windows + bandlab.com thật (mạng phiên chặn bandlab.com), chủ duyệt nội dung quyền riêng tư / điều khoản. Lộ trình tới 1.0.0: xem `HANDOFF.md` mục 0.
