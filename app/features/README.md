# app/features — các màn của app
Mỗi thư mục một màn, dùng runtime + core + shared, không preload feature khác. `setup` (lần đầu: ngôn ngữ + thư mục dữ
liệu), `auth` (đăng nhập, đăng ký, PIN 6 số, quên PIN), `shell` (thanh trên: BandLab, mạng, khoá; menu bên; Home),
`store` (kho module, mua qua SePay QR), `settings` (ngôn ngữ, âm thanh, BandLab, file, tài khoản, giới thiệu).
`studio` (0.4.0): `layouts.gd` (nút + hộp chọn Bố cục có hình minh hoạ `diagram.gd` vẽ từ `shared/layout.gd`), `bar.gd`
(thanh nổi: Window không viền, luôn trên cùng — phát / dừng BandLab, câu karaoke, Send, về chia màn), `keys.gd` (phím
Ctrl+Alt+1..5 / 0, hiện / ẩn thanh nổi theo `Studio.bar_changed`). `shell` nhận nút thêm cho thanh trên từ `main.gd`.
