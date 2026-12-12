# PLAN 0.8.0 "Membership"

## Yêu cầu gốc (chủ giao)
1. Gói thuê bao BandLab: dùng thử 7 ngày, 1 / 3 / 6 tháng (20.000đ / 51.000đ / 90.000đ, giá trong config máy chủ).
   Gói mở các module có `"plan":"bandlab"`. Hết hạn → khoá module của gói, hiện màn "Gia hạn", **không xoá dữ liệu**.
   Báo trước 3 ngày và 1 ngày. Module đã mua trước đó giữ trọn đời.
2. Dùng thử một lần + chống lạm dụng: mã máy (`device_id`), xác minh email (SMTP, không có thì bỏ qua), giới hạn số tài
   khoản / IP, số tài khoản đăng nhập / IP → `flag` (mặc định) hoặc `ban`; danh sách trắng; quản trị gỡ chặn.
3. Điều khoản / quyền riêng tư cập nhật (en + vi, vẫn là bản nháp).
4. Pro / Ultra (chưa bán): API trả `available:false`, app hiện "Sắp ra mắt", máy chủ từ chối đơn.
5. Nền KamiApp: manifest `"kind":"kamiapp"`, tài liệu `docs/kamiapp.md`, hợp đồng trong `contracts.ts`, thẻ "Sắp ra mắt".
6. Test: unit cho tất cả, e2e dùng thử → hết hạn → gia hạn → mở lại; tài khoản thứ 3 cùng IP bị từ chối; kho có thẻ
   "Sắp ra mắt"; admin gỡ chặn. Ảnh `9*`, en + vi, 455 px.

## Thiết kế máy chủ
### Dữ liệu (migration 2, chỉ thêm)
- `licenses.expires_at` (NULL = trọn đời). Gói lưu thành dòng license `module_id = 'plan:<scope>'` (vd `plan:bandlab`,
  `plan:pro`), `source` = `trial` / `order:<mã>` / `admin`.
- `orders.kind` (`module` | `plan`), `orders.plan_id` (`m1`…), `orders.months`.
- `users.email_verified` (người dùng cũ = 1), `users.device_id`, `users.reg_ip`.
- `trial_claims(device_id, user_id, ip, at)`, `login_ips(ip, user_id, at)`, `ip_blacklist(ip, reason, at)`,
  `user_bans(user_id, until, reason, at)`, `abuse_flags(id, ip, kind, detail, at)`, `email_codes(user_id, code_hash,
  expires_at, tries, sent_at)`.

### Quyền dùng module — `server/modules/plan.ts`
- `canUse({licenses, plans}, manifest, now)` thuần (unit test): có license còn hạn **hoặc** manifest.plan khớp gói còn hạn
  **hoặc** có tier Pro / Ultra còn hạn (trừ `kind:"kamiapp"`).
- `usableModules(app, user)` = danh sách module dùng được → trả trong `owned` (heartbeat / login / me) như cũ, nên agent và
  app không phải đổi cách khoá. Thêm `plans: [{id, expiresAt, source}]`.
- Gia hạn: `expires = max(now, expires_at) + months × 30 ngày` (1 tháng = 30 ngày, ghi rõ trong điều khoản).
- `GET /api/plans` (công khai): `plans` (m1/m3/m6: tháng, giá, giá / tháng, tiết kiệm %), `trialDays`, `tiers` (pro / ultra,
  `available`), `kamiapp: {available:false}`.
- `GET /api/plan/me`: gói của tôi, `trial: {eligible, needEmail}`, `warn` (3 / 1 ngày).
- `POST /api/plan/order {planId, tier?}` → đơn `kind=plan`; tier tắt → 403 `tier_unavailable`.
- `POST /api/plan/trial`: nhận dùng thử (cần `x-device-id`; máy và tài khoản chưa từng dùng thử; email đã xác minh khi có
  SMTP). Đăng ký từ app (có `x-device-id`) và không cần xác minh email → tự nhận luôn.
- SePay: đơn `kind=plan` đủ tiền → gia hạn gói.

### Chống lạm dụng — `server/modules/abuse.ts` (dùng chung cho API và trang web 0.8.1)
- `ip_whitelist` bỏ qua mọi kiểm tra; `ip_blacklist` → từ chối đăng ký / đăng nhập.
- Đăng ký: ≥ `max_accounts_per_ip` (2) tài khoản tạo từ IP trong `account_ip_window_days` (30) → từ chối.
- Đăng nhập: > `max_logins_per_ip` (3) tài khoản khác nhau / IP trong `login_ip_window_days` (7) → `ip_abuse_action`:
  `flag` (ghi `abuse_flags`, admin xem) hoặc `ban` (IP vào `ip_blacklist` vĩnh viễn, các tài khoản đó bị `user_bans`
  `ban_days` = 7 ngày). README cảnh báo: CGNAT / mạng di động dùng chung IP → dễ chặn nhầm.
- Tài khoản bị khoá: đăng nhập và mọi API cần đăng nhập trả 403 `suspended` (kèm hạn).
- Thông báo lỗi chung chung, không nói cách phát hiện (`auth.err.limit`, `auth.err.suspended`).

### Email — `server/mail.ts`
- SMTP tối giản (node:net / node:tls; `smtp_secure` = `tls` | `starttls` | `none`, AUTH LOGIN). Có `smtp_host` → bật xác minh.
- Mã 6 số, lưu sha256, 15 phút, 5 lần sai, gửi lại sau 60 giây. `POST /api/auth/send-code`, `POST /api/auth/verify-email`.
- Không có SMTP: coi như đã xác minh (ghi trong HANDOFF).

### Quản trị
- `GET /api/admin/abuse` (IP bị chặn, tài khoản bị khoá + lý do, danh sách đáng ngờ), `POST /api/admin/ip/block|unblock`,
  `POST /api/admin/user/ban|unban`, `POST /api/admin/user/plan {username, days}` (cấp / gia hạn tay, âm = trừ),
  `POST /api/admin/trial/reset {username}` (xoá dùng thử của tài khoản và máy của nó). Bảng người dùng có cột gói / khoá.

## Agent
- `device_id` = sha256(MachineGuid (Windows registry) | /etc/machine-id | ngẫu nhiên lưu trong `~/.kami/device` + muối cố
  định của app) → header `x-device-id` mọi lời gọi host.
- `HostState.plans`; `/api/status` có `plans`. Proxy: `GET /api/plan`, `GET /api/plans`, `POST /api/plan/order`,
  `POST /api/plan/trial`, `GET /api/plan/order/:code`; `auth/send-code`, `auth/verify-email`.
- `modules.list`: `allowed = (!paid && !plan) || owned.includes(id)`; module `kind:"kamiapp"` không nạp như module.

## App
- `app/features/store/plan.gd` (route `plan`, "Gói của tôi"): trạng thái (dùng thử / còn N ngày / hết hạn), nút gia hạn
  1 / 3 / 6 tháng (giá / tháng, tổng, "tiết kiệm X %"), Pro / Ultra "Sắp ra mắt", nhận dùng thử, nhập mã email.
  `store/pay.gd`: hộp thanh toán dùng chung (module + gói).
- Kho: đầu trang thẻ gói BandLab + Pro / Ultra; cuối trang mục KamiApp "Sắp ra mắt"; module của gói có huy hiệu "Trong gói".
- Trang chủ: module của gói bị khoá → "Gói đã hết hạn" + nút "Gia hạn". Cài đặt → mục "Gói của tôi".
- Báo trước: toast khi còn ≤ 3 ngày và ≤ 1 ngày (mỗi mốc một lần), Cài đặt hiện dòng cảnh báo.
- Menu: "Gói của tôi" (icon star) trong nhóm cài đặt.

## KamiApp (nền, chưa chạy)
- `docs/kamiapp.md` + `contracts.ts`: WS 127.0.0.1, mã ghép một lần hiện trong KamiAIO + nút "Cho phép", token cục bộ có
  phạm vi (`transport`, `files:<dir>`, `bandlab.command`), agent hỏi máy chủ `canUse`.

## Kiểm thử
- Unit: canUse, gia hạn cộng dồn, giá / tiết kiệm, tier tắt, dùng thử một lần (máy / tài khoản), giới hạn IP, flag / ban,
  whitelist, gỡ chặn, migration giữ dữ liệu cũ (module mua cũ trọn đời), SePay đơn gói, SMTP giả, device_id.
- e2e `tests/e2e/membership.ts` (host trong tiến trình, giờ giả qua `KAMI_FAKE_NOW_FILE`): đăng ký (nhận dùng thử) →
  module gói mở → tua giờ qua hạn → màn Gia hạn → mua 1 tháng (webhook giả) → mở lại; tài khoản thứ 3 cùng IP bị từ chối;
  kho có Pro / Ultra / KamiApp "Sắp ra mắt"; admin gỡ khoá. Ảnh `9*`, en + vi, 455 px.
- server-node e2e chạy lại: DB 0.7.0 → 0.8.0 giữ dữ liệu, module đã mua trọn đời.

## Hỏi chủ (không chặn việc làm)
- `ip_abuse_action` cho máy chủ thật: `flag` (mặc định) hay `ban`. SMTP (qua ô nhập bảo mật). Số ngày hoàn tiền, thời gian
  và kênh hỗ trợ. Module nào thuộc gói BandLab (mặc định: 6 module trong kho, Karaoke miễn phí).

## Thứ tự
1. DB + config. 2. plan.ts + abuse.ts + mail.ts + SePay + admin, unit. 3. Agent. 4. App. 5. Pháp lý. 6. KamiApp docs.
7. e2e + ảnh. 8. Tài liệu, bump.
