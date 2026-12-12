# PLAN 0.8.2 "Support"

## Yêu cầu gốc
Chủ: "bạn tự quyết hết đi" cho 7 câu hỏi còn mở. Đã chốt:
1. Chống lạm dụng IP giữ `ip_abuse_action = flag` (mặc định, chỉ đánh dấu).
2. Chưa có SMTP → bỏ qua xác minh email.
3. Hoàn tiền trong 7 ngày, trả lời hỗ trợ trong 48 giờ. Kênh hỗ trợ: trang `/support` trên web + hộp thư trong `/admin`
   (không lộ email cá nhân của chủ).
4. Gói BandLab mở 6 module Toolbox; Karaoke miễn phí.
5. Khẩu hiệu mặc định, đăng ký trên web bật.
6. Build bộ cài với `--host=https://privatesocial.site`, đưa lên `data/releases/` của máy chủ.
7. Nhắc chủ đổi khoá đã lộ; webhook SePay phải trỏ `/api/pay/sepay-webhook`.

## Hợp đồng
- DB migration 4: `support_msgs(id, user_id, email, topic, body, order_code, ip, at, status, reply, replied_at)`.
- `server/support.ts`: `addSupport` (email hợp lệ, chủ đề ∈ payment / account / bug / other, 5–2000 ký tự, ≤ 8 tin / IP / ngày),
  `mySupport`, `listSupport`, `replySupport`, `purgeSupport` (xoá tin > 1 năm).
- Web: GET / POST `/support` (CSRF + Origin như các form khác; 3 tin / 10 phút / IP; IP bị chặn / tài khoản bị khoá vẫn gửi
  được). Đã đăng nhập: không hỏi email, thấy tin đã gửi + câu trả lời. Chân trang luôn có link Hỗ trợ.
- Admin: `GET /api/admin/support[?all=1]` → `{messages}`, `POST /api/admin/support/reply {id, reply, done}`; thẻ "Hỗ trợ".
- `appConfig.supportUrl` mặc định `public_url + /support` khi trang web bật. App: Cài đặt → "Liên hệ hỗ trợ" (chỉ https).
- Văn bản pháp lý: điền 48 giờ / 7 ngày, chỉ tới trang Hỗ trợ; quyền riêng tư thêm "tin hỗ trợ giữ 1 năm".

## Thứ tự
migration → support.ts → admin API + trang → site /support → app nút Cài đặt → chữ en/vi → unit → e2e web + admin → docs → bump.
