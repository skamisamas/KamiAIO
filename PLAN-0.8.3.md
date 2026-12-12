# PLAN 0.8.3 "Auto-update"

## Yêu cầu gốc
Chủ: app phải **tự cập nhật** khi có bất kỳ thay đổi nào. Tên miền `https://privatesocial.site` còn lỗi 504 nên app tạm trỏ
`http://matrix.pikamc.vn:26036` (chủ chọn) → trước đây tự cập nhật chỉ chạy qua https nên bị tắt.

## Hợp đồng
- Agent tin đúng địa chỉ http ghi cứng lúc build (`--host=`) cho cả API lẫn tải bộ cài (`isTrustedHostUrl(url, pinned)`).
- Bộ cài tải qua http chỉ được cài khi sha256 + cỡ khớp `release-hashes.json` trong repo của chủ, đọc qua **HTTPS**
  (`UPDATE_MANIFEST_URL` = raw.githubusercontent.com, gắn lúc build). Không khớp / không đọc được → không báo bản mới.
- Link tải lấy đường dẫn `/download/<bộ cài>` từ máy chủ nhưng tải từ đúng địa chỉ app đang dùng (không theo `public_url`).
- `tools/build.ts --installer` ghi sha256 + cỡ vào `release-hashes.json` (giữ 20 bản) → commit + push **trước** khi đưa bộ
  cài lên `data/releases/`.
- Mỗi lần ra bản: `bun tools/bump.ts` (số bản phải tăng thì app mới thấy bản mới).
