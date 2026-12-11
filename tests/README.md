# tests/

- `unit/` — `bun test tests/unit`: logic thuần TS, host (đăng ký, PIN khoá, kho, SePay HMAC / API key / chống lặp / thiếu
  tiền, rate limit), agent (Host/Origin, ngôn ngữ, token không lộ, module + khoá PIN, ffmpeg tách tiếng từ mp4 thật,
  connector qua WS), `bandlab.test.ts` (logic cầu BandLab: khi nào gửi transport, tìm trình duyệt, chia khúc, page script).
- `godot/unit.gd` — test GDScript thuần (lời LRC / SRT, tap, song.json, validate, version):
  `godot --headless --path app --script ../tests/godot/unit.gd`.
- `godot/load_modules.gd` — biên dịch mọi script module (bắt lỗi cú pháp).
- `godot/driver.gd` + `godot/e2e.gd` — lái app thật: tìm nút theo tên node, bấm, gõ, chờ, chụp ảnh, kiểm chữ bị cắt /
  nút thấp hơn 36 px. Kịch bản: cài đặt lần đầu → đăng ký → Home → Kho → Cài đặt → khoá PIN → Karaoke (nhập LRC, nhập
  video, canh giờ, cửa sổ ghim, phát).
- `e2e/run.ts` — agent thử (thư mục tạm, host chạy kèm) + app Godot dưới `xvfb-run` chạy `godot/e2e.gd`; ảnh vào `e2e/out/`.
  **Xem ảnh bằng mắt** sau mỗi lần sửa giao diện.
- `e2e/bandlab.ts` — agent mở Chromium với BandLab Studio giả lập (`tools/bandlab-sim/`), tiêm script qua CDP: connector
  hiện, importFile ra track mới, tua / phát / dừng, đồng hồ khớp. Ảnh `out/bl-*.png`. Không có dump thì bỏ qua.
  Chạy: `xvfb-run -a bun tests/e2e/bandlab.ts`.
