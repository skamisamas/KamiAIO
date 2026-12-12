# tests/

- `unit/` — `bun test tests/unit`: logic thuần TS, host (đăng ký, PIN khoá, kho, SePay HMAC / API key / chống lặp / thiếu
  tiền, rate limit), agent (Host/Origin, ngôn ngữ, token không lộ, module + khoá PIN, ffmpeg tách tiếng từ mp4 thật,
  connector qua WS), `bandlab.test.ts` (logic cầu BandLab: khi nào gửi transport, tìm trình duyệt, chia khúc, page script,
  tin Dock, làm sạch dữ liệu Dock, yêu cầu đặt cửa sổ, lệnh mở `--app`), `audio.test.ts` (0.5.0: lệnh ffmpeg, đo / lời khuyên,
  BPM / tông, ASS karaoke, project BandLab, chạy thật convert / trim / loudnorm / measure / tách giọng / MP4).
- `godot/unit.gd` — test GDScript thuần (lời LRC / SRT, tap, song.json, validate, version, tính bố cục cửa sổ
  `shared/layout.gd`: chia 2/3, trên/dưới, vùng làm việc lệch, DPI 150 %, viền vô hình, thanh nổi, hai màn hình):
  logic thuần của 6 module 0.5.0): `godot --headless --path app --script ../tests/godot/unit.gd`.
- `godot/load_modules.gd` — biên dịch mọi script module (bắt lỗi cú pháp).
- `godot/driver.gd` + `godot/e2e.gd` — lái app thật: tìm nút theo tên node, bấm, gõ, chờ, chụp ảnh, kiểm chữ bị cắt /
  nút thấp hơn 36 px. Kịch bản: cài đặt lần đầu → đăng ký → Home → Kho → Cài đặt → khoá PIN → Karaoke (nhập LRC, nhập
  video, canh giờ, cửa sổ ghim, phát).
- `e2e/run.ts` — agent thử (thư mục tạm, host chạy kèm) + app Godot dưới `xvfb-run` chạy `godot/e2e.gd`; ảnh vào `e2e/out/`.
  **Xem ảnh bằng mắt** sau mỗi lần sửa giao diện.
- `e2e/bandlab.ts` — agent mở Chromium với BandLab Studio giả lập (`tools/bandlab-sim/`), tiêm script qua CDP: connector
  hiện, importFile ra track mới, tua / phát / dừng, đồng hồ khớp. Ảnh `out/bl-*.png`. Không có dump thì bỏ qua.
  0.4.0: mở dạng `--app`, đặt / phóng to cửa sổ qua `/api/bandlab/layout`, Dock hiện câu + file, Send từ Dock thêm track,
  "Mở KamiAIO", tắt Dock. Ảnh `out/bl-dock*.png`.
  Chạy: `xvfb-run -a -s "-screen 0 1366x800x24" bun tests/e2e/bandlab.ts` (có `openbox` thì kiểm cả phóng to).
- `e2e/studio.ts` + `godot/studio.gd` — app Godot + agent + Chromium (Studio giả lập) trên **cùng một màn hình ảo** có
  `openbox`: mở BandLab từ app, phát bài karaoke → Dock trong trang hiện câu đang hát, xếp từng bố cục (kiểm vị trí cả hai
  cửa sổ), thanh nổi (luôn trên cùng, Send), về chia màn, hai màn hình → chia cạnh nhau, phím Ctrl+Alt+3, khung gọn khi hẹp.
  Ảnh cả màn hình bằng `ffmpeg -f x11grab`: `out/2*.png`.
  Chạy: `xvfb-run -a -s "-screen 0 1366x800x24" bun tests/e2e/studio.ts` (cần dump + Chromium + `openbox`).
- `e2e/toolbox.ts` + `godot/toolbox.gd` (0.5.0) — tạo file mẫu (mix.wav, ref.mp3, loop.wav, kick.flac) rồi chạy 6 module
  mới + Karaoke (tách giọng, MP4, cửa sổ stream) với ffmpeg thật; lượt cuối thu cửa sổ còn 455 px. Ảnh `out/3*.png`, `out/4*.png`.
  Chạy: `bun tests/e2e/toolbox.ts` (có trong gate g1).
- `e2e/comfort.ts` + `godot/comfort.gd` (0.6.0) — lượt tiếng Anh: tour, Ctrl+K, phím tắt, thả file, Cài đặt (cỡ, khay, dung
  lượng, xuất / nhập không lộ bí mật, dọn file tạm), undo / sao lưu Karaoke, phóng to, 11 trang ở 455 px không cuộn ngang
  (`driver.check_no_h_overflow`), bản chạy thứ hai chuyển file sang bản đang chạy. Lượt tiếng Việt (`LANG=vi_VN.UTF-8`,
  `KAMI_E2E_LANG=vi`): màn cài đặt tự chọn tiếng Việt, tour, các trang, tìm "cai dat". Ảnh `out/5*.png`–`out/7*.png`.
  Chạy: `bun tests/e2e/comfort.ts [--only=en|vi]` (có trong gate g1).
