# PLAN 0.5.0 — "Toolbox"

Mục tiêu: thêm bộ công cụ cho người làm nhạc trên BandLab — 6 module mới bán / tặng qua kho (giá do config máy chủ),
và nâng cấp Karaoke (bỏ giọng đơn giản, xuất video MP4, màn hình stream).

## Yêu cầu gốc (tóm tắt)
- **Audio Tools**: đổi định dạng mp3 / wav / flac / ogg; cắt đầu / đuôi (theo giây hoặc tự bỏ khoảng lặng);
  chuẩn hoá −14 LUFS; đo LUFS / True Peak (ebur128) kèm lời nhận xét dễ hiểu.
- **Tempo & Key**: tap tempo; BPM + tông từ file; máy đếm nhịp chạy theo nguồn thời gian (transport).
- **Sample Library**: gắn thẻ, nghe thử, tìm kiếm, Send vào BandLab ở playhead.
- **Lyrics Pad**: đoạn (`# Verse`), đếm âm tiết, hợp âm trên lời (`[C]`), một nút gửi sang Karaoke.
- **Reference A/B**: so bài mình với bài tham chiếu, cân độ to (theo LUFS) rồi bật A/B tức thì.
- **Project Notes**: ghi chú theo từng project BandLab, lưu trên máy.
- **Karaoke**: bỏ giọng đơn giản (ffmpeg trừ kênh giữa — ghi rõ chất lượng có hạn); xuất MP4 karaoke (font BoldPixels);
  màn hình stream (nền xanh để tách nền trong OBS).
- Mỗi module: `lang/en.json` + hướng dẫn + ảnh e2e; lên kho với giá lấy từ config máy chủ.

## Hợp đồng
### Agent
- `POST /api/tools/audio` body `{module, op, input, output?, opts?}` → job (202). Chỉ file trong thư mục module
  (`FileSpace.resolve`). `op` ∈ `convert | trim | loudnorm | measure | vocal-remove | analyze | karaoke-video`.
  Agent tự dựng lệnh ffmpeg từ `agent/audio.ts` (không nhận đối số ffmpeg tuỳ ý). Kết quả job:
  - `measure` → `{lufs, lra, truePeak, advice: [khoá i18n]}`
  - `analyze` → `{bpm, bpmConfidence, key, keyConfidence, duration}` (giải mã PCM qua ffmpeg, DSP `agent/analyze.ts`)
  - `convert | trim | loudnorm | vocal-remove` → `{output, duration}`; `output` có đuôi = định dạng ra.
  - `karaoke-video` → `{output}`; `opts {lyrics {lines, offset_ms}, display, title, artist, background?}`; agent tự viết
    file ASS (`\kf` từng chữ, font BoldPixels chép vào thư mục tạm) — hàm thuần `karaokeAss()`; bộ mã hình chọn theo
    `ffmpeg -encoders` (libx264 → h264_mf → libopenh264 → mpeg4).
- Project BandLab: trang gửi `{type:'project', id, name}` (id từ URL `revId` / `songId` / `/studio/<id>`, tên từ tiêu đề
  trang — hàm thuần `projectFrom(url, title)`); `GET /api/bandlab` thêm `project`; WS `{type:'project', project}`.

### App / SDK
- `sdk.tools.audio(op, o, on_progress) -> {ok, result, error}`; `sdk.tools.measure(input)`, `sdk.tools.analyze(input)`.
- `sdk.ui.pick_files(filters) -> PackedStringArray` (chọn nhiều).
- `sdk.connectors.project() -> {id, name}` (rỗng nếu chưa mở project), `sdk.connectors.on_project(cb)`.
- `sdk.share.send(target, kind, data) -> {ok, error}`: gọi `"@inbox"` (Callable(from, kind, data)) mà module đích trả
  trong `activate`; khoá bắt đầu bằng `@` không đăng ký làm trang. `sdk.share.can_send(target)`.
- Manifest `"builtin": false` → `tools/build.ts` chỉ đóng gói vào `packages/` (lên kho), không cài sẵn.
- Máy chủ: `module.<id>.price` trong `config.txt` (mặc định 0 = miễn phí; chủ tự đặt giá).

### Module mới (`modules/<id>`, mỗi cái `main.gd` + `lang/en.json` + hướng dẫn)
| id | tên | nội dung |
|---|---|---|
| `audio-tools` | Audio Tools | nhập file → đổi định dạng / cắt / chuẩn hoá / đo; file ra ở `Output/`, Send vào BandLab, Dock |
| `tempo-key` | Tempo & Key | tap tempo (thuần, unit test), BPM + tông từ file, máy đếm nhịp theo transport |
| `sample-library` | Sample Library | `Samples/` + `index.json` (thẻ, BPM, tông), tìm, nghe thử, Send ở playhead, Dock |
| `lyrics-pad` | Lyrics Pad | `Pads/*.txt`, đếm âm tiết (thuần, unit test), hợp âm, gửi sang Karaoke |
| `reference-ab` | Reference A/B | 2 bài, đo LUFS, bù độ to, A/B tức thì, phát đồng bộ |
| `project-notes` | Project Notes | ghi chú + việc cần làm theo project BandLab (`Projects/<id>.json`) |

### Karaoke
- Tab Media: "Bỏ giọng (đơn giản)" → `instrumental.wav`, chọn phát bản nhạc nền; ghi rõ chất lượng có hạn.
- "Xuất video MP4" → `Exports/<tên bài>.mp4`.
- Cửa sổ "Stream" (nền xanh lá, chỉ có lời) bên cạnh "Ghim" / "Cửa sổ".
- `@inbox` nhận lời từ Lyrics Pad → tạo bài mới.

## Thứ tự làm
1. Agent: `audio.ts` + `analyze.ts` + `ass.ts` (thuần, unit test), endpoint, project từ trang.
2. SDK: tools.audio, pick_files, project, share; Modules bỏ qua `@`.
3. Build (`builtin: false`), config mẫu máy chủ (giá 0, thứ tự menu).
4. Sáu module + Karaoke nâng cấp + i18n.
5. Unit Godot (tap tempo, âm tiết, hợp âm), e2e `tests/godot/toolbox.gd` (cài cả 7 module, chụp mọi màn mới), docs, bump.
