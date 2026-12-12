# HANDOFF — bàn giao giữa các phiên

## 0. Đang ở đâu (đọc mục này trước)
- Nhánh: `claude/kamiaio-v0.1.0` (giữ tên nhánh cũ). Bản: **0.8.3 "Auto-update"** (`PLAN-0.8.3.md`; trước đó 0.8.2 "Support", 0.8.1 "Home", 0.8.0 "Membership", 0.7.0 "Live", 0.6.0 "Comfort", 0.5.0 "Toolbox", 0.4.0 "Studio Link", 0.3.0 "Native").
- App là **Godot 4.8** (`app/`), không webview / Electron / plugin. Agent Bun chạy ngầm (`KamiAIO-agent.exe`), mở BandLab
  trong trình duyệt thật (profile riêng, CDP chỉ 127.0.0.1) và tiêm `agent/bandlab/page.ts`.
- Gate g0 xanh. e2e xanh, ảnh đã tự xem: `bun tests/e2e/run.ts` (app Godot dưới xvfb, ảnh `01`–`13`),
  `bandlab.ts` (CDP + BandLab giả lập + Dock, ảnh `bl-*`), `studio.ts` (app + BandLab cùng màn hình có openbox, mọi bố cục,
  thanh nổi, ảnh `2*`), `toolbox.ts` (6 module mới + karaoke nâng cấp, ảnh `3*`–`4*`, có lượt 455 px),
  `comfort.ts` (tour, Ctrl+K, phím tắt, kéo thả, cài đặt, undo/sao lưu karaoke, phóng to, 455 px không cuộn ngang,
  bản chạy thứ hai; lượt tiếng Việt với `LANG=vi_VN.UTF-8`; ảnh `5*`–`7*`), `live.ts` (cập nhật, quyền riêng tư, host không
  an toàn; ảnh `80`–`87`), `server-node.ts` (gói deploy chạy bằng `node server.mjs`), `admin.ts` (ảnh `88`–`89`, `98` chống lạm
  dụng, `99-admin-support`), `membership.ts` (gói / dùng thử / hết hạn / gia hạn / IP; ảnh `90`–`99`, en + vi, có 455 px), `web.ts` (trang web + hỗ trợ, ảnh `web-*`).
  Cần `apt-get install openbox` cho bandlab / studio.
- Bộ cài: `bun tools/build.ts --installer` → `release/KamiAIO-Setup-<bản>.exe` (~110 MB, kèm ffmpeg LGPL, **chưa ký**).
  Chưa chạy thử trên Windows thật (phiên này là Linux): cần chủ cài thử.
- Dump BandLab ở `/opt/bandlab-dump` (ngoài repo; có dữ liệu tài khoản của chủ — không commit, không đóng gói). Phiên mới
  cần dump: hỏi chủ file zip `www.bandlab.com.zip`, giải nén ra thư mục đó; cần `apt-get install wabt`.
- Máy build cần: godot 4.8 (`/usr/local/bin/godot`) + export template Windows (`~/.local/share/godot/export_templates/4.8.stable/`),
  `makensis`, bun, ffmpeg, xvfb.
- **Lộ trình chủ giao tới 1.0.0** (làm lần lượt, mỗi bản đủ quy trình CLAUDE.md mục 2):
  - ✅ 0.4.0 "Studio Link": BandLab mở dạng `--app`, bố cục chia màn (5 kiểu, `app/shared/layout.gd` + CDP
    `Browser.setWindowBounds`), thanh nổi luôn trên cùng, "KamiAIO Dock" (Shadow DOM) trong trang BandLab, `sdk.dock`.
    Chưa thử trên Windows thật: DPI hỗn hợp nhiều màn hình (DIP của Chrome ước lượng = px / scale của màn đó), viền 7 px.
    Còn lại: ở cửa sổ 1/3 (455 px) vài trang (Cài đặt, bài karaoke) còn dư ~20 px phải cuộn ngang → làm cùng phóng to 0.6.0.
  - ✅ 0.5.0 "Toolbox": 6 module mới (Audio Tools, Tempo & Key, Sample Library, Lyrics Pad, Reference A/B, Project Notes;
    `builtin:false` → bán trong kho, giá `module.<id>.price` trong config máy chủ, mặc định 0) + Karaoke: tách giọng
    (ffmpeg triệt kênh giữa, chất lượng hạn chế), xuất MP4 (ASS + BoldPixels), màn hát cho stream (nền chroma).
    Agent: `POST /api/tools/audio` (convert / trim / loudnorm / measure ebur128 / analyze BPM+key / vocal-remove /
    karaoke-video). SDK: `sdk.tools`, `sdk.share` + `@inbox`, `sdk.connectors.project()`, `ui.pick_files`.
    Chưa thử: encoder H.264 trên Windows (agent tự chọn libx264 → h264_mf → libopenh264 → mpeg4).
  - ✅ 0.6.0 "Comfort": tiếng Việt (`lang/vi.json` + `modules/*/lang/vi.json`, màn cài đặt chọn sẵn theo ngôn ngữ máy),
    tour lần đầu (`app/features/comfort/tour.gd`), Ctrl+K (`palette.gd`, tìm không dấu `app/shared/fuzzy.gd`), phím tắt
    (`shortcuts.gd`, F1), thả file → chọn module (`drop.gd`, manifest `opens` + route `@open`), cỡ hiển thị 100–200 %
    (`content_scale_factor`), nhớ vị trí / cỡ cửa sổ, một bản chạy + khay + chạy cùng Windows (autoload `Desk`,
    `app/runtime/desk.gd`; agent `agent/system.ts`), Karaoke hoàn tác / làm lại + 10 bản sao lưu (`modules/karaoke/history.gd`),
    lỗi thân thiện + "Mở thư mục log", log xoay vòng đã che bí mật (`agent/log.ts`), xuất / nhập cài đặt, dung lượng + dọn
    file tạm, font khử răng cưa (chữ nhỏ rõ dấu), 455 px không còn cuộn ngang.
    Chưa thử được ở đây (cần Windows): biểu tượng khay, khoá Run trong registry, chuyển file sang bản đang chạy.
  - ✅ 0.7.0 "Live": máy chủ chạy được trên Node (`server/sql.ts`, `pw.ts`, `serve.ts`, `main.ts`, `deploy/server.mjs`) → gói
    `bun tools/deploy-server.ts` → `release/kamiaio-server-<bản>.zip`; sao lưu (`backup.ts`), `/admin` (`admin.ts`,
    `pages.ts`), `/privacy` `/terms`, bản app mới (`release.ts`); agent tải bản cập nhật kiểm sha256 (`agent/update.ts`),
    app hỏi xác nhận (`app/features/settings/update.gd`), NSIS `/RELAUNCH`; host chỉ https (`src/shared/hosturl.ts`); ký app
    `tools/sign.ts` (env của chủ). Chưa làm được ở đây: chạy trên PikaMC thật, Cloudflare, thử cài đè trên Windows.
    **Chủ cần làm để lên máy chủ thật**:
    1. Tải `release/kamiaio-server-0.7.0.zip` lên PikaMC (egg Node ≥ 22.5), giải nén vào `/home/container`, lệnh khởi động
       `node server.mjs` (MAIN_FILE). Lần đầu nó tự tạo `config.txt` (có `admin_key` ngẫu nhiên — mở file để lấy, đừng gửi cho ai).
    2. Trỏ tên miền qua Cloudflare (proxy bật, SSL Full) tới cổng của server; sửa trong `config.txt`:
       `public_url = https://tên-miền`, `trust_proxy = cloudflare`. Điền `sepay_*` khi bán thật.
    3. Build app trỏ tới máy chủ: `bun tools/build.ts --installer --host=https://tên-miền`.
    4. Ký app: đặt `KAMI_SIGN_PFX` + `KAMI_SIGN_PASS_FILE` trên máy build (cần osslsigncode / signtool). Chưa có thì bản
       phát hành **chưa ký** (Windows SmartScreen sẽ cảnh báo).
    5. Đọc và sửa bản nháp Quyền riêng tư / Điều khoản (`server/pages.ts` + khoá `legal.*` trong `lang/*.json`).
    6. Phát hành bản mới: bỏ `KamiAIO-Setup-x.y.z.exe` (+ `x.y.z.txt` ghi chú) vào `data/releases/` trên máy chủ.
  - ✅ 0.8.0 "Membership": gói BandLab (license `plan:bandlab` có `expires_at`; `server/modules/plan.ts`), dùng thử 7 ngày
    một lần / tài khoản / máy, trả trước 1 / 3 / 6 tháng qua SePay (`orders.kind = plan`, gia hạn cộng dồn), hết hạn chỉ khoá
    công cụ; chống lạm dụng IP (`server/modules/abuse.ts`, mặc định `flag`); SMTP (`server/mail.ts`); Pro / Ultra tắt
    ("Sắp ra mắt", máy chủ từ chối đơn); nền KamiApp (`docs/kamiapp.md`, hợp đồng trong `src/shared/contracts.ts`); trang
    admin có gói / dùng thử / chặn IP / khoá; điều khoản + quyền riêng tư viết lại (vẫn **bản nháp**).
    **Chưa có SMTP** → bỏ bước xác minh email (dùng thử nhận ngay khi đăng ký có mã máy). Có SMTP thì điền `smtp_*` (mật khẩu
    nhập qua ô bảo mật, không dán chat).
    **Chủ cần**: (1) chọn `ip_abuse_action` = `flag` (mặc định) hay `ban` — CGNAT có thể khoá nhầm; (2) SMTP; (3) điền số ngày
    hoàn tiền, kênh hỗ trợ và thời gian phản hồi (chỗ `___` trong `legal.*` của `lang/*.json`); (4) module nào thuộc gói
    BandLab (mặc định 6 module Toolbox, Karaoke miễn phí); (5) **nhờ người am hiểu luật bảo vệ người tiêu dùng VN duyệt điều
    khoản**; (6) tự xác nhận việc bán công cụ dùng kèm BandLab không trái điều khoản BandLab (KamiAIO ghi rõ không liên kết).
    **Máy chủ thật**: gói 0.7.0 đang chạy trên PikaMC (`c8192bf4`, cổng 26036, Node 24). Tên miền `privatesocial.site` đi qua
    nginx ở 103.95.196.155: yêu cầu tới được máy chủ và máy chủ trả lời ngay (log `-> 404 … in 32 ms`), nhưng nginx vẫn báo 504
    sau 61 s → lỗi đường mạng / cấu hình upstream giữa nginx và PikaMC (chiều trả về), không phải code. Chủ cần kiểm nginx
    (`proxy_pass` tới đúng `IP:26036`, thử `curl http://<ip-pikamc>:26036/api/health` từ máy nginx, MTU / tường lửa).
    Khi chạy: đặt `trusted_proxies = 103.95.196.155`, `log_requests = no`; URL webhook SePay
    `https://privatesocial.site/api/pay/sepay-webhook`; đổi mọi khoá cũ đã lộ trong chat (khoá panel PikaMC, khoá trong
    config HVM cũ).
  - ✅ 0.8.3 "Auto-update": app trỏ `http://matrix.pikamc.vn:26036` (tên miền còn 504), tự cập nhật qua http có kiểm sha256 với
    `release-hashes.json` trên GitHub (HTTPS); đăng nhập Google trong BandLab (cửa sổ không CDP). Ra bản mới: bump → build
    `--installer --host=http://matrix.pikamc.vn:26036` → commit + push `release-hashes.json` → chủ đưa exe vào `data/releases/`.
  - ✅ 0.8.2 "Support": trang `/support` + hộp thư ở `/admin` (`server/support.ts`, migration 4), Cài đặt → "Liên hệ hỗ trợ",
    điều khoản hoàn tiền 7 ngày / trả lời 48 giờ. Chủ để AI tự quyết các câu còn mở (xem `PLAN-0.8.2.md`).
  - ✅ 0.8.1 "Home": trang web của máy chủ (`server/site.ts`, `server/site/`; xem `server/README.md`). e2e `tests/e2e/web.ts`
    (Playwright tắt JS, ảnh `web-*` 1366 / 360, en + vi); `server-node.ts` kiểm trang chạy bằng Node.
    **Chủ cần**: câu giới thiệu (`site_tagline`) + kênh hỗ trợ (`support_url`, https hoặc mailto); có cho đăng ký trên web
    không (mặc định có, `allow_register` dùng chung với app). Bộ cài cho trang `/download`: build trên máy có godot + nsis
    `bun tools/build.ts --installer --host=https://<tên miền>` rồi chép `release/KamiAIO-Setup-x.y.z.exe` vào
    `data/releases/` trên máy chủ (file ~110 MB, tải qua SFTP của PikaMC).
  - 0.9 RC: chủ thử trên Windows + bandlab.com thật, rà bảo mật. 1.0.0 khi đủ tiêu chí (chủ xác nhận).
- Chủ cần làm / quyết: thử bộ cài trên Windows 10 / 11 + BandLab thật; khoá ký app; máy chủ thật (PikaMC) + tên miền
  (các bước ở 0.7.0 bên trên); duyệt văn bản quyền riêng tư / điều khoản; tên chính thức cho 1.0.0.

## 1. Cách chạy
```
bun install
godot --path app                       # chạy app từ mã nguồn (tự chạy bun agent/index.ts)
bun tools/build.ts --installer         # → release/KamiAIO-Setup-<ver>.exe
bun server/index.ts                    # host (Bun, đọc server/config.txt)
bun tools/deploy-server.ts             # → release/kamiaio-server-<ver>.zip (PikaMC: node server.mjs)
bun tests/e2e/live.ts                  # cập nhật + quyền riêng tư + host không an toàn (ảnh 80–87)
node tools/pipeline/gate.mjs g0        # g1 = + e2e
bun tests/e2e/run.ts                   # app Godot dưới xvfb, ảnh vào tests/e2e/out
xvfb-run -a -s "-screen 0 1366x800x24" bun tests/e2e/bandlab.ts   # CDP + BandLab giả lập + Dock (cần dump)
xvfb-run -a -s "-screen 0 1366x800x24" bun tests/e2e/studio.ts    # app + BandLab, mọi bố cục (cần dump + openbox)
```

## 2. Quyết định đã chốt
- App PC thật (Godot) + bộ cài; không webview / Electron. BandLab trong trình duyệt thật (Chrome / Edge / Cốc Cốc) do agent mở qua CDP.
- Có sẵn tiếng Anh + tiếng Việt (lần đầu chọn theo ngôn ngữ máy); ngôn ngữ khác chủ tự thêm qua `Documents/KamiAIO/lang/`.
- Bắt buộc online: agent heartbeat lên host, quá `offline_grace_sec` thì khoá app.
- Đăng nhập email / username + mật khẩu, rồi PIN 6 số (mở khoá `pin_unlock_hours` giờ).
- Thanh toán SePay: mã đơn = tiền tố chữ + số, webhook HMAC hoặc API key, trả đúng `{"success": true}`.
- Cửa sổ lời "ghim trên cùng" = cửa sổ Godot `always_on_top`; video nền karaoke chuyển sang Theora `.ogv`.
- Bố cục: BandLab 2/3, KamiAIO 1/3 (app tối thiểu 420 px, khung gọn khi < 1000 px); trên/dưới 62 % / 38 %; phím chỉ hoạt
  động khi app đang được chọn (không đăng ký phím toàn hệ thống). Dock chỉ thấy tên file, không thấy đường dẫn trên máy.
- Máy chủ thật = PikaMC Pterodactyl chỉ có Node → máy chủ viết trung lập Bun / Node, SQLite có sẵn của runtime, mật khẩu scrypt.
- Tự cập nhật luôn hỏi người dùng; agent chỉ tải qua https và chỉ chạy file đúng sha256 máy chủ công bố.
- App không bao giờ gửi mật khẩu tới host `http://` (trừ 127.0.0.1 khi thử).

## 3. Lịch sử phiên
- Phiên 1: đọc BandLab (chỉ đọc), viết PLAN, làm toàn bộ 0.1.0. Sau đó: icon bằng pixel-mcp, dấu K tạm, prompt logo GPT.
- Phiên 1 (tiếp): logo GPT, BandLab giả lập (dịch lại wasm), plugin 0.2.0 + e2e trên giả lập.
- Phiên 2: bỏ web UI / plugin / Electron theo yêu cầu chủ → 0.3.0 "Native": app Godot, agent CDP, Karaoke GDScript, bộ cài NSIS.
- Phiên 2 (tiếp): chủ giao lộ trình 0.3.0 → 1.0.0. Dọn nợ 0.3.0 (ranh giới Godot, `runtime/`, `look.gd`), 0.4.0 "Studio Link".
- Phiên 2 (tiếp): 0.5.0 "Toolbox", 0.6.0 "Comfort" (tiếng Việt, tour, Ctrl+K, kéo thả, phóng to, một bản chạy, khay, undo, log).
- Phiên 2 (tiếp): 0.7.0 "Live" (máy chủ chạy Node cho PikaMC, gói deploy, sao lưu, /admin, tự cập nhật kiểm sha256, host chỉ https, ký app bằng khoá chủ, quyền riêng tư / điều khoản).
