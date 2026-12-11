# tests/

- `unit/` — `bun test tests/unit`: logic thuần (lời, tap, đồng hồ, kiểm dữ liệu, config), host (đăng ký, PIN khoá, kho, SePay HMAC / API key / chống lặp / thiếu tiền, rate limit), agent (Host/Origin, ngôn ngữ, token không lộ, file + Range + chặn `..`, ffmpeg tách tiếng từ mp4 thật).
- `unit/extension.test.ts` — logic plugin (khi nào gửi transport, cổng, vé, chia / ghép khúc base64) + vé tải file của agent. `agent.test.ts` thêm luồng connector qua WS: lệnh → vé một lần → kết quả về đúng UI; trang lạ không mở được WS.
- `e2e/bandlab.ts` — app + plugin thật + BandLab Studio giả lập (`tools/bandlab-sim/`) trong cùng Chromium: popup nhập cổng, plugin nối, Send to BandLab ra track mới, karaoke theo playhead, nút phát điều khiển BandLab, Cài đặt hiện trạng thái. Ảnh `out/bl-*.png`. Không có dump thì bỏ qua.
- `e2e/run.ts` — build, chạy agent thật với thư mục tạm, đi qua mọi màn hình bằng Chromium (PC 1366×800 + điện thoại 390×844), chụp ảnh vào `e2e/out/`, kiểm: chỗ bấm ≥ 44px trên điện thoại, chữ tràn, khoá i18n lọt ra, lỗi console. **Xem ảnh bằng mắt** sau mỗi lần sửa giao diện.
