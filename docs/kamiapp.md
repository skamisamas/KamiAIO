# KamiApp — ứng dụng riêng nối vào KamiAIO (nền 0.8.0, chưa chạy)

KamiApp là chương trình **riêng** (exe của người khác hoặc của chủ) dùng dịch vụ của KamiAIO trên cùng máy: thời gian phát
(transport), một thư mục file riêng, lệnh BandLab. Khác module (GDScript chạy trong app), KamiApp chạy ngoài app và chỉ nói
chuyện với agent qua WebSocket trên `127.0.0.1`. Hợp đồng kiểu: `src/shared/contracts.ts` (`KamiAppScope`, `KamiAppHello`,
`KamiAppReply`). Trong kho, KamiApp là gói có manifest `"kind": "kamiapp"`: agent **không** nạp nó như module, và tier
Pro / Ultra **không** mở nó (`canUse` trong `server/modules/plan.ts`) — KamiApp bán riêng.

## Ghép đôi (một lần)
1. KamiApp mở `ws://127.0.0.1:<cổng agent>/kamiapp` (cổng đọc trong `%USERPROFILE%\.kami\agent-url`), gửi
   `{type:"pair", appId, name, version, scopes}`.
2. Agent hỏi máy chủ `canUse(user, appId)` (tài khoản đang đăng nhập có mua / có quyền KamiApp này không). Không có →
   `{type:"denied", reason:"not_owned"}` và đóng.
3. Agent tạo mã ghép 6 ký tự (hết hạn 2 phút), gửi `{type:"pairing", code, expiresAt}`; KamiApp hiện mã đó.
   KamiAIO hiện hộp thoại: tên app, mã, danh sách quyền xin, nút **Cho phép** / **Từ chối**. Người dùng so mã rồi bấm.
4. Cho phép → agent sinh token cục bộ (32 byte ngẫu nhiên), lưu **sha256** của nó + appId + scopes vào
   `~/.kami/kamiapps.json`, gửi `{type:"paired", token, scopes}`. Từ chối / hết hạn → `denied`.
5. Lần sau KamiApp gửi `{type:"auth", appId, token}`; agent so hash (hằng thời gian) và kiểm lại `canUse` với máy chủ
   (mỗi lần kết nối + theo heartbeat). Người dùng thu hồi trong Cài đặt → xoá dòng đó.

## Phạm vi (scope)
- `transport` — nhận `{type:"transport", state}` (cùng `TransportState` module dùng), chỉ đọc.
- `files:<thư mục>` — đọc / ghi trong `<dữ liệu>/kamiapps/<appId>/<thư mục>` qua agent (cùng luật `FileSpace`: không `..`,
  không tên bắt đầu bằng "."). Không có quyền chung vào thư mục người dùng.
- `bandlab.command` — gửi lệnh tới BandLab qua cầu CDP (cùng danh sách lệnh của `sdk.bandlab`), agent kiểm tham số.

## Luật an toàn
- Chỉ `127.0.0.1`; agent chặn Host / Origin lạ như mọi đường khác. Không bao giờ đưa token đăng nhập KamiAIO cho KamiApp.
- Token cục bộ chỉ lưu dạng hash; mã ghép dùng một lần.
- Quyền do agent kiểm ở mỗi lệnh, không tin KamiApp. Mất quyền trên máy chủ (gói hết hạn, bị thu hồi) → agent ngắt kết nối.

## Chưa làm (sau 0.8.0)
Đường `/kamiapp` trong agent, hộp thoại Cho phép trong app, trang quản lý trong Cài đặt, bán KamiApp trên kho (thẻ
"Sắp ra mắt" đã có).
