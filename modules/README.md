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
- 0.5.0: `tools.audio(op, opts, cb)` / `measure()` / `analyze()` (xem `agent/README.md`), `share.send(id, kind, data)` →
  route `"@inbox"` của module nhận (khoá bắt đầu bằng `@` không thành route), `connectors.project()` / `on_project(cb)`,
  `transport.playhead(src)`, `ui.pick_files(filters)`.
- Manifest `"builtin": false` → không chép vào bản cài; chỉ có gói trong kho (người dùng cài từ trang Modules).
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

## Bộ công cụ 0.5.0 (bán trong kho, `builtin:false`)
Mỗi module: `main.gd` (giao diện) + một file logic thuần có unit test trong `tests/godot/unit.gd` + `lang/en.json` (có guide).
- `audio-tools` — `tools.gd` (giờ `m:ss`, tên file ra, kiểm cắt): đo LUFS / True Peak + lời khuyên, chuẩn −14 LUFS, đổi
  định dạng, cắt đầu / đuôi; nghe thử, gửi vào BandLab, file ra lên Dock.
- `tempo-key` — `beat.gd` (tap → BPM trung vị, phách, tông tương đối, tiếng click) + `metronome.gd` (theo transport hoặc tự chạy).
- `sample-library` — `lib.gd` (thẻ, đồng bộ thư mục, tìm): nghe thử, gửi ở playhead BandLab, phân tích BPM / tông. Thư mục tạm `tmp/`.
- `lyrics-pad` — `pad.gd` (âm tiết EN / VI, hợp âm `[C]`, `# Đoạn`, dịch giọng): xem trước, gửi sang Karaoke (`share`).
  File ở `Lyrics Pad/<tên>.txt`.
- `reference-ab` — `ab.gd` (cân độ to, đồng hồ) + `deck.gd` (2 player, phím A / B / S / Tab / Space).
- `project-notes` — `notes.gd`: ghi chú + việc cần làm theo project BandLab (`Projects/<id>.json`), không có project → ghi chú chung.
Karaoke 0.5.0: thẻ Audio & video có tách giọng (`vocal-remove`), xuất MP4 (`Exports/<tên>.mp4`); thẻ Display có màn hát cho
stream (nền màu chroma `stream_color`); nhận `@inbox` kind `lyrics` (tạo bài mới).
## 0.6.0: mở file thả vào
Manifest `"opens": ["wav", "mp3", …]` = đuôi file module mở được. Thả file vào cửa sổ (hoặc mở KamiAIO bằng file) → hộp chọn
module → route `@open(paths: Array)` (tạo `var routes := {…}` rồi `routes["@open"] = …`). Đang có: audio-tools, sample-library,
tempo-key, reference-ab (file 1 → A, 2 → B), karaoke (lời + video vào một bài), lyrics-pad (`Pad.from_timed` bỏ mốc LRC / SRT).
Karaoke: `history.gd` — hoàn tác / làm lại 50 bước (Ctrl+Z / Ctrl+Y khi không gõ chữ), sao lưu `Backups/` khi mở bài và mỗi
5 phút khi sửa, giữ 10 bản; nút "Bản sao lưu" để khôi phục. Mỗi module có `lang/vi.json`.
