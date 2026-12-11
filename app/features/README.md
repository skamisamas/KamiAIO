# app/features — các màn của app
Mỗi thư mục một màn, dùng runtime + core + shared, không preload feature khác. `setup` (lần đầu: ngôn ngữ + thư mục dữ
liệu), `auth` (đăng nhập, đăng ký, PIN 6 số, quên PIN), `shell` (thanh trên: BandLab, mạng, khoá; menu bên; Home),
`store` (kho module, mua qua SePay QR), `settings` (ngôn ngữ, âm thanh, BandLab, file, tài khoản, giới thiệu).
