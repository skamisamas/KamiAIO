# app/features — các màn của app
Mỗi thư mục một màn, dùng runtime + core + shared, không preload feature khác. `setup` (lần đầu: ngôn ngữ + thư mục dữ
liệu), `auth` (đăng nhập, đăng ký, PIN 6 số, quên PIN), `shell` (thanh trên: BandLab, mạng, khoá; menu bên; Home),
`store` (kho module, mua qua SePay QR), `settings` (ngôn ngữ, âm thanh, BandLab, file, tài khoản, giới thiệu).
`studio` (0.4.0): `layouts.gd` (nút + hộp chọn Bố cục có hình minh hoạ `diagram.gd` vẽ từ `shared/layout.gd`), `bar.gd`
(thanh nổi: Window không viền, luôn trên cùng — phát / dừng BandLab, câu karaoke, Send, về chia màn), `keys.gd` (phím
Ctrl+Alt+1..5 / 0, hiện / ẩn thanh nổi theo `Studio.bar_changed`). `shell` nhận nút thêm cho thanh trên từ `main.gd`.
`comfort` (0.6.0): `palette.gd` (Ctrl+K, tìm không dấu bằng `shared/fuzzy.gd`), `shortcuts.gd` (bảng phím, Ctrl+K / Ctrl+1..9 /
Ctrl+, / Ctrl+L / Ctrl+= - 0 / F1), `tour.gd` (hướng dẫn lần đầu: lớp tối có lỗ + bong bóng, `tour_done` trong Prefs),
`drop.gd` (thả file → hộp chọn module mở được đuôi đó). `settings` thêm "Giao diện & cửa sổ" (cỡ hiển thị, khay, chạy cùng
Windows, tour, phím tắt) và "Dung lượng & log" (dọn file tạm, mở log, xuất / nhập cài đặt). `setup` chọn sẵn ngôn ngữ máy.
0.7.0: `settings/update.gd` (hộp "Cập nhật": kiểm → tải, agent kiểm sha256 → "Cài và mở lại" sau khi người dùng xác nhận;
`main.gd` hỏi bản mới một lần khi mở app và hiện toast có nút "Xem"), `settings/legal.gd` (cửa sổ "Quyền riêng tư & điều
khoản", hai thẻ, nội dung `legal.*` giống trang /privacy, /terms của máy chủ). Màn offline hiện lý do host không an toàn.
