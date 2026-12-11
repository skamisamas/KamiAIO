# modules/ — tính năng thêm / bớt được (GDScript)

Mỗi module là một thư mục:
```
modules/<id>/
  manifest.json      { id, version, name, description, icon, entry: "main.gd", minApp, menu[], needs?, paid?, guide?, dock? }
  lang/en.json       chữ của module (khoá bắt đầu bằng "<id>.")
  main.gd            extends RefCounted; func activate(sdk) -> Dictionary { <route>: func(page: Control, params: Dictionary) -> Variant }
  *.gd               file khác của module, nạp bằng preload("ten.gd") (đường dẫn tương đối)
```
- Route nhận `page` (VBox trong khung cuộn của app) và `params`; trả `null` hoặc một Callable dọn dẹp.
- **Chỉ dùng `sdk`** + lớp của Godot + file của chính module. Không `res://`, không tên autoload của app (Ui, Api, Hub,
  Session, Router, I18n, Sfx, Prefs, Agent, Modules, Studio) — `tools/check-boundaries.ts` kiểm.
- `sdk` (`app/runtime/sdk.gd`): `ui` (bộ giao diện), `t()`, `files` (thư mục riêng `Documents/KamiAIO/<Tên>/`),
  `tools.extract_audio()`, `transport` (local / bandlab), `connectors` (gửi lệnh BandLab, mở BandLab), `nav`, `storage`,
  `dock` (0.4.0: `set_line(câu, câu_sau)`, `set_files([{path, name}])` → KamiAIO Dock trong BandLab + thanh nổi; cần
  `"dock": {"lines": true, "files": true}` trong manifest; `path` tương đối trong thư mục module, `name` có đuôi file).
- Lambda GDScript chụp biến cục bộ theo giá trị → giữ trạng thái trong node (biến thành viên) hoặc Dictionary.
- `menu[].route` là route trong module; app tạo route `<id>/<route>`.
- Build: `tools/build.ts` → `dist/KamiAIO/modules/<id>/` + gói `packages/<id>-<ver>.kpkg.json`.
- Bán: đặt `module.<id>.price` trong config host. Host không giao gói nếu chưa mua (402).
- Chủ có thể đổi thứ tự / ẩn menu bằng `menu_order` trong config host; người dùng bật / tắt / gỡ ở trang Modules.

## karaoke
`lyrics.gd` LRC / SRT / lời thô, tìm dòng, chia chữ · `tap.gd` canh giờ bằng tap (thuần) · `song.gd` song.json +
`lyric_clock()` · `library.gd` danh sách / nhập · `editor.gd` 4 thẻ (Lyrics, Timing, Audio & video, Display) ·
`display.gd` màn lời (video nền .ogv, tô màu từng chữ) · `player.gd` thanh phát + chọn nguồn · `popout.gd` cửa sổ ghim
(luôn trên cùng) / cửa sổ thường.
Bài lưu ở `<data_dir>/Karaoke/<tên bài>/`: song.json, lyrics.lrc, lyrics.srt, source.* (video gốc), video.ogv, *.wav, *.mp3.
