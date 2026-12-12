# server/ — host tổng

Bun.serve + SQLite. Chạy: `bun server/index.ts` (đọc `server/config.txt`, không có thì dùng `config.example.txt`).
**Không commit `config.txt` và `data/`.** Deploy không đụng hai thứ đó.

## File
- `config.ts` đọc config · `db.ts` bảng users / sessions / licenses / orders / payment_tx · `http.ts` json(), fail(), rate limit, sha256, safeEqual
- `modules/auth.ts` tài khoản + PIN · `modules/session.ts` phiên, quyền module · `modules/catalog.ts` kho module · `modules/pay.ts` SePay

## Header
- Mọi phản hồi có `x-app-version` và `x-public-url`. Client gửi `x-app-version`; thấp hơn `min_app_version` → 426 `app_outdated`.
- Đăng nhập: `Authorization: Bearer <token>` (chỉ agent giữ token; DB lưu sha256).
- Lỗi luôn là `{ error: "<mã>", message: "<khoá i18n>", ...thêm }`.

## API
| Phương thức | Đường dẫn | Vào | Ra |
|---|---|---|---|
| GET | /api/health | – | `{ ok, version, time }` |
| GET | /api/app-config | – | `AppConfig` (brandName, menuOrder, announcement, heartbeatSec, offlineGraceSec…) |
| POST | /api/heartbeat | (auth) | `{ ok, serverTime, unlocked, owned[], appConfig }` |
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
| POST | /api/admin/grant | `{ username, moduleId }` (user trong `admin_users`) | `{ ok }` |

## Cấu hình (config.example.txt)
port, public_url, data_dir, brand_name, support_url, announcement, menu_order (`karaoke:10, …`), default_modules,
heartbeat_sec, offline_grace_sec, min_app_version, session_days, pin_unlock_hours, pin_max_fail, pin_lock_minutes,
allow_register, rate limit, `module.<id>.price`, admin_users, sepay_* , order_prefix, order_digits, order_expire_minutes.

## Đăng module
`bun tools/build.ts` → `bun tools/publish-module.ts <id> <data_dir>` → đặt giá `module.<id>.price` nếu bán.
0.5.0: `config.example.txt` có sẵn `menu_order` và `module.<id>.price = 0` cho 6 module Toolbox (audio-tools, lyrics-pad,
tempo-key, sample-library, project-notes, reference-ab) — chủ tự đặt giá.
