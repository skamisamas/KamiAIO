# server/ — host tổng

Chạy được trên **Bun** (dev: `bun server/index.ts`) và **Node ≥ 22.5** (máy chủ thật PikaMC / Pterodactyl: `node server.mjs`).
SQLite qua `bun:sqlite` hoặc `node:sqlite`; HTTP qua `Bun.serve` hoặc `node:http`. Đọc `config.txt` (thiếu thì tự tạo từ
`config.example.txt` kèm `admin_key` ngẫu nhiên, không in ra).
**Không commit `config.txt` và `data/`.** Deploy không đụng hai thứ đó.

## Deploy lên PikaMC (Pterodactyl, chỉ Node)
1. `bun tools/deploy-server.ts` → `release/kamiaio-server-<bản>.zip` (server.mjs + kamiaio-core.mjs + packages/ + README.txt +
   config.example.txt; **không** có config.txt / data/ — script tự dừng nếu thấy).
2. Tải zip lên File Manager, giải nén vào `/home/container`, lệnh chạy `node server.mjs` (biến MAIN_FILE = server.mjs). Máy chủ nghe `0.0.0.0:$SERVER_PORT`.
3. Lần đầu tự tạo `config.txt`: sửa `public_url = https://tên-miền`, `trust_proxy = cloudflare`; lấy `admin_key` trong file.
4. Tên miền qua Cloudflare (proxy bật, SSL "Full"). App chỉ tin máy chủ `https://` (hoặc 127.0.0.1 khi thử).
Chi tiết cho chủ: `server/deploy/README.txt`. Lệnh trong console: `stop`, `backup`. CLI: `node server.mjs --backup`,
`--restore <file>`, `--check`.

## File
- `config.ts` đọc config · `db.ts` bảng users / sessions / licenses / orders / payment_tx · `http.ts` json(), fail(), rate limit, sha256, safeEqual
- `sql.ts` lớp `Db` chung cho bun:sqlite / node:sqlite (`get/all/run/tx`) · `pw.ts` băm scrypt (hash argon2 cũ vẫn kiểm được
  trên Bun và được băm lại khi đăng nhập) · `serve.ts` Bun.serve hoặc node:http (giới hạn body 2 MB)
- `main.ts` khởi động cho deploy (`ensureConfig`, `publishBundled`, lịch sao lưu, lệnh console) · `deploy/server.mjs` lối vào Node (ESM)
- `backup.ts` sao lưu `VACUUM INTO` + giữ N bản + khôi phục an toàn · `admin.ts` API quản trị · `pages.ts` trang /admin,
  /privacy, /terms · `release.ts` bản app mới nhất + tải bộ cài
- `modules/auth.ts` tài khoản + PIN · `modules/session.ts` phiên, quyền module · `modules/catalog.ts` kho module · `modules/pay.ts` SePay
- 0.8.0: `modules/plan.ts` gói thuê bao (`canUse`, `extendPlan`, dùng thử, giá theo tháng) · `modules/abuse.ts` giới hạn
  theo IP, cờ / khoá IP, khoá tài khoản · `mail.ts` gửi mail SMTP tối giản (mã xác minh email)
- `db.ts` có `MIGRATIONS` (chạy theo `user_version`, giữ dữ liệu cũ): 0.8.0 thêm `licenses.expires_at`, `orders.kind/plan_id/months`,
  `users.email_verified/device_id/reg_ip`, bảng `trial_claims`, `login_ips`, `ip_blacklist`, `user_bans`, `abuse_flags`, `email_codes`

## An toàn
- IP khách chỉ lấy từ header proxy khi `trust_proxy = cloudflare` (`cf-connecting-ip`) hoặc `yes` (`x-forwarded-for`); mặc
  định dùng IP kết nối (không cho giả IP để lách giới hạn).
- `/admin` + `/api/admin/*` chỉ bật khi `admin_key` ≥ 24 ký tự (không thì 404). Header `x-admin-key`, so sánh hằng thời gian;
  sai 5 lần / 10 phút / IP → 429. Trang admin có CSP chặt, chỉ dùng textContent, khoá giữ trong sessionStorage.
- Đứng sau nginx / proxy riêng (không phải Cloudflare): `trust_proxy = yes` + `trusted_proxies = <IP proxy>` (chỉ tin
  `x-forwarded-for` khi kết nối đến từ IP đó). `log_requests = yes` ghi từng yêu cầu + mã trả + thời gian (để dò lỗi).
- **Chống lạm dụng (0.8.0)**: tối đa `max_accounts_per_ip` (2) tài khoản tạo từ một IP trong `account_ip_window_days` (30);
  quá `max_logins_per_ip` (3) tài khoản đăng nhập từ một IP trong `login_ip_window_days` (7) → `ip_abuse_action`:
  `flag` (mặc định, chỉ ghi vào danh sách nghi vấn ở /admin) hoặc `ban` (chặn IP vĩnh viễn + khoá các tài khoản đó
  `ban_days` ngày). **Cảnh báo CGNAT**: nhà mạng di động / ký túc xá / quán net cho nhiều người chung một IP → `ban` có thể
  khoá nhầm người thật. Dùng `flag` trước, thêm IP đó vào `ip_whitelist`, gỡ khoá ở /admin. Dữ liệu IP đăng nhập giữ 90 ngày,
  cờ nghi vấn 180 ngày.
- Dùng thử: một lần cho mỗi tài khoản **và** mỗi máy (`x-device-id` = sha256(MachineGuid + muối), agent gửi). Có SMTP → phải
  xác minh email trước khi nhận dùng thử; chưa có SMTP → bỏ bước này (ghi trong HANDOFF).

## Trang web (0.8.1, `site.ts` + `site/`)
- `/` (giới thiệu, ảnh, công cụ lấy từ kho, các gói, cấu hình máy, hỏi đáp, cột tải), `/download` (bộ cài trong
  `data/releases` mới → cũ + sha256, hướng dẫn SmartScreen; chưa có → "Sắp có bản tải"), `/changelog` (từ `CAP-NHAT.txt`),
  `/register`, `/login`, `/account` (gói, công cụ đã mua, đổi mật khẩu), POST `/logout`. 404 dạng HTML cho trình duyệt
  (API vẫn JSON). Tắt: `site_enabled = no`.
- Không có script, không style inline: CSP `default-src 'self'; script-src 'none'; frame-ancestors 'none'…`,
  `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `nosniff`. Tắt JS vẫn dùng được hết.
- Phiên web: cookie `kami_web` (HttpOnly, Secure, SameSite=Lax, 30 ngày), DB chỉ lưu sha256, `sessions.kind = 'web'`;
  API của app **không** nhận phiên web. Mọi POST cần `csrf` trùng cookie `kami_csrf` (SameSite=Strict) + Origin / Referer
  cùng gốc (`public_url` hoặc chính địa chỉ được gọi). Đăng ký / đăng nhập dùng chung `createAccount` / `checkLogin` với app
  (giới hạn IP, khoá, chặn IP). Đăng ký trên web **không** nhận dùng thử (vào app mới nhận, cần mã máy). Lỗi không lộ tài
  khoản có tồn tại hay không. Đổi mật khẩu trên web huỷ **mọi** phiên (web + app); đổi trong app huỷ mọi phiên khác.
- Chữ: `site/lang/{en,vi}.json` (gói vào bundle); file tĩnh `site/` (css, font BoldPixels, ảnh FullAsset + ảnh chụp app)
  được giữ trong bộ nhớ và không tính vào giới hạn tốc độ chung. Gói deploy có `site/` + `CAP-NHAT.txt`.
- Node: nhiều `Set-Cookie` phải gửi thành nhiều header (`serve.ts` dùng `getSetCookie()`).
- 0.8.2 `/support` (`support.ts`): form gửi tin (chủ đề, mã đơn, nội dung 5–2000 ký tự); đã đăng nhập thì không hỏi email và
  thấy tin + câu trả lời. 3 tin / 10 phút và 8 tin / ngày / IP; IP bị chặn / tài khoản bị khoá **vẫn gửi được** (đó là lúc cần
  hỗ trợ). Chủ đọc / trả lời ở `/admin` → thẻ "Hỗ trợ" (`GET /api/admin/support[?all=1]`, `POST /api/admin/support/reply`).
  Chưa gửi mail: người chưa đăng nhập được trả lời qua email họ để lại. Tin giữ 1 năm. `support_url` trống → app dùng
  `public_url/support`.

## Header
- Mọi phản hồi có `x-app-version` và `x-public-url`. Client gửi `x-app-version`; thấp hơn `min_app_version` → 426 `app_outdated`.
- Đăng nhập: `Authorization: Bearer <token>` (chỉ agent giữ token; DB lưu sha256).
- Lỗi luôn là `{ error: "<mã>", message: "<khoá i18n>", ...thêm }`.

## API
| Phương thức | Đường dẫn | Vào | Ra |
|---|---|---|---|
| GET | /api/health | – | `{ ok, version, time }` |
| GET | /api/app-config | – | `AppConfig` (brandName, menuOrder, announcement, heartbeatSec, offlineGraceSec…) |
| POST | /api/heartbeat | (auth) | `{ ok, serverTime, unlocked, owned[], plans[], appConfig }` (`owned` = mọi module dùng được: miễn phí, đã mua, trong gói còn hạn) |
| POST | /api/auth/register | `{ email, username, password, pin }` | 201 `{ token, user, unlocked: true, owned }` |
| POST | /api/auth/login | `{ login, password }` (login = email hoặc username) | `{ token, user, unlocked: false, owned }` → cần PIN |
| POST | /api/auth/pin | `{ pin }` | `{ ok, unlockedUntil }` · 401 `bad_pin {triesLeft}` · 423 `pin_locked {retryAfterSec}` |
| POST | /api/auth/lock · /logout | – | `{ ok }` |
| GET | /api/auth/me | – | `{ user, unlocked, owned }` |
| POST | /api/auth/change-password | `{ oldPassword, newPassword }` (cần mở khoá) | `{ ok }` — đăng xuất phiên khác |
| POST | /api/auth/change-pin | `{ password, newPin }` | `{ ok }` |
| GET | /api/catalog | (auth) | `CatalogEntry[]` (giá từ config, owned) |
| GET | /api/modules/:id/package | (mở khoá) | `{ manifest, files{path: base64} }` + header `x-sha256`; 402 nếu chưa mua |
| POST | /api/pay/order | `{ moduleId }` (mở khoá) | 201 `{ code, moduleId, amount, status, expiresAt, qrUrl, bank, accountNumber, accountName, content }` (giá lấy từ config máy chủ) |
| GET | /api/pay/order/:code | (auth) | cùng dạng, `status`: pending / paid / expired |
| POST | /api/pay/sepay-webhook | body SePay | đúng `{"success": true}`; xác thực `X-SePay-Signature: sha256=<hex>` (HMAC của `{ts}.{body}`, lệch ≤ 300 s) hoặc `Authorization: Apikey <key>`; chống trùng theo `id` |
| GET | /api/plans | – | `PlansInfo`: `{scope, trialDays, options[{id, months, price, perMonth, saving}], tiers{pro, ultra: {available, price}}, kamiapp{available:false}}` |
| GET | /api/plan/me | (auth) `?lang=` | `MyPlanInfo` `{mine[], trial{used, available}, emailVerified, planModules, planModuleNames, warn (3/1/0 ngày), now}` |
| POST | /api/plan/trial | (mở khoá, `x-device-id`) | `{ok, expiresAt, plan}` · 409 `trial_used` · 403 `need_email` |
| POST | /api/plan/order | `{planId, tier?}` (mở khoá) | 201 đơn SePay `kind: plan` (giá từ config) · 403 `tier_unavailable` khi tier tắt |
| POST | /api/auth/send-code · verify-email | `{}` · `{code}` | mã 6 số, 15 phút, 5 lần thử, gửi lại sau 60 s; chỉ khi có SMTP |
| GET | /api/admin/abuse | `x-admin-key` | `{blacklist, bans, flags, settings}` |
| POST | /api/admin/ip/block · ip/unblock · user/ban · user/unban · user/plan · trial/reset | `{ip, reason?}` · `{username, days?, reason?}` · `{username, days (âm = bớt), plan?}` · `{username}` | `{ ok }` (gỡ chặn IP xoá luôn lịch sử đăng nhập của IP đó; reset dùng thử xoá dấu của tài khoản + máy) |
| POST | /api/admin/grant | `{ username, moduleId }` (user trong `admin_users`) | `{ ok }` |
| GET | /api/app/latest | – | `{ version, notes, sha256, size, url }` hoặc `{ version: null }` (từ `data/releases/KamiAIO-Setup-x.y.z.exe` + `x.y.z.txt`, hoặc khoá `app_*` trong config) |
| GET/HEAD | /download/KamiAIO-Setup-x.y.z.exe | – | file bộ cài (chỉ tên đúng mẫu, không đi ra ngoài thư mục) |
| GET | /privacy · /terms | `?lang=vi\|en` hoặc Accept-Language | trang HTML (bản nháp, chủ duyệt) |
| GET | /admin | – | trang quản trị (tiếng Việt) |
| GET | /api/admin/stats · users?q= · orders · backups | header `x-admin-key` | số liệu (không trả hash) |
| POST | /api/admin/user/grant · user/revoke | `{ username, moduleId }` | `{ ok }` |
| POST | /api/admin/backup · restore `{ name }` · announcement `{ text }` | | khôi phục tạo bản sao lưu trước; thông báo chỉ thay đúng dòng `announcement` |

## Cấu hình (config.example.txt)
port, public_url, data_dir, brand_name, support_url, announcement, menu_order (`karaoke:10, …`), default_modules,
heartbeat_sec, offline_grace_sec, min_app_version, session_days, pin_unlock_hours, pin_max_fail, pin_lock_minutes,
allow_register, rate limit, `module.<id>.price`, admin_users, sepay_* , order_prefix, order_digits, order_expire_minutes.
0.7.0: `trust_proxy` (no / cloudflare / yes), `admin_key`, `backup_hours` (6), `backup_keep` (28), `app_latest_version`,
`app_download_url`, `app_sha256`, `app_size` (khi bộ cài để ở nơi khác thay vì `data/releases/`).
0.7.x: `trusted_proxies`, `log_requests`. 0.8.0: `plan.scope` (bandlab), `plan.trial.days` (7), `plan.<id>.months / price`
(m1 / m3 / m6 = 20000 / 51000 / 90000), `tier.pro|ultra.enabled / price` (tắt), `max_accounts_per_ip`,
`account_ip_window_days`, `max_logins_per_ip`, `login_ip_window_days`, `ip_abuse_action` (flag / ban), `ban_days`,
`ip_whitelist`, `smtp_host / port / secure / user / pass / from`. 0.8.1: `site_enabled`, `site_tagline`. Module có `"plan": "bandlab"` trong manifest được gói mở.

## Phát hành bản app
Đặt `KamiAIO-Setup-x.y.z.exe` (+ ghi chú `x.y.z.txt`) vào `data/releases/` trên máy chủ → app báo bản mới, agent tải
qua https, kiểm sha256 + cỡ, người dùng bấm xác nhận mới cài (`/S /RELAUNCH`).

## Đăng module
`bun tools/build.ts` → `bun tools/publish-module.ts <id> <data_dir>` → đặt giá `module.<id>.price` nếu bán.
0.5.0: `config.example.txt` có sẵn `menu_order` và `module.<id>.price = 0` cho 6 module Toolbox (audio-tools, lyrics-pad,
tempo-key, sample-library, project-notes, reference-ab) — chủ tự đặt giá.
