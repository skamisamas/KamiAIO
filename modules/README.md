# modules/ — tính năng thêm / bớt được

Mỗi module là một thư mục:
```
modules/<id>/
  manifest.json      { id, version, name, description, icon, entry, minApp, menu[], needs?, paid?, guide? }
  lang/en.json       chữ của module (khoá bắt đầu bằng "<id>.")
  src/index.ts       export default function activate(sdk: KamiSDK): { routes: { <tên>: (el, params) => cleanup? } }
```
- Chỉ import `src/shared/*` và file của chính module. Mọi thứ khác qua `sdk` (ui, files, tools.extractAudio, transport, connectors, nav, storage, t).
- `menu[].route` là route trong module; app tạo `#/<id>/<route>`.
- Build: `tools/build.ts` → `dist/KamiAIO/app/modules/<id>/` + gói `packages/<id>-<ver>.kpkg.json`.
- Bán: đặt `module.<id>.price` trong config host. Host không giao gói nếu chưa mua (402).
- Chủ có thể đổi thứ tự / ẩn menu bằng `menu_order` trong config host; người dùng bật / tắt / gỡ ở trang Modules.

## karaoke (0.1.0)
`song.ts` dữ liệu bài + `lyricClock()` · `library.ts` danh sách / nhập · `editor.ts` 4 tab (Lyrics, Timing, Audio & video, Display) ·
`display.ts` màn lời (video nền, tô chữ theo từ) · `player.ts` thanh phát + chọn nguồn · `popout.ts` cửa sổ ghim (Document PiP) / popup.
Bài lưu ở `<data_dir>/Karaoke/<tên bài>/`: song.json, lyrics.lrc, lyrics.srt, video.*, *.wav, *.mp3.
