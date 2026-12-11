# tests/

- `unit/` — `bun test tests/unit`: logic thuần (lời, tap, đồng hồ, kiểm dữ liệu, config), host (đăng ký, PIN khoá, kho, SePay HMAC / API key / chống lặp / thiếu tiền, rate limit), agent (Host/Origin, ngôn ngữ, token không lộ, file + Range + chặn `..`, ffmpeg tách tiếng từ mp4 thật).
- `e2e/run.ts` — build, chạy agent thật với thư mục tạm, đi qua mọi màn hình bằng Chromium (PC 1366×800 + điện thoại 390×844), chụp ảnh vào `e2e/out/`, kiểm: chỗ bấm ≥ 44px trên điện thoại, chữ tràn, khoá i18n lọt ra, lỗi console. **Xem ảnh bằng mắt** sau mỗi lần sửa giao diện.
