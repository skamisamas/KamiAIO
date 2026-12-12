# agent/ — KamiAIO-agent.exe (dịch vụ chạy ngầm)

App Godot (`app/runtime/agent.gd`) tự chạy agent khi mở và tắt nó khi đóng. Không có giao diện web.
- Bản cài: `KamiAIO-agent.exe` cạnh `KamiAIO.exe`. Từ mã nguồn: `bun agent/index.ts` (app tự gọi, thư mục cài = gốc repo).
- App truyền qua biến môi trường: `KAMI_DESKTOP=1`, `KAMI_URL_FILE` (agent ghi địa chỉ `http://127.0.0.1:<port>/` vào đây),
  `KAMI_PARENT_PID` (app tắt → agent tự tắt), `KAMI_INSTALL_DIR` (chạy từ mã nguồn). Đã có agent chạy ở cổng đó → ghi địa
  chỉ của nó rồi thoát.
- Thư mục người dùng: `Documents/KamiAIO` (có OneDrive thì theo OneDrive; đổi bằng env `KAMI_HOME`).
- Thư mục cài: cạnh exe nếu có `lang/en.json`, không thì `dist/KamiAIO` (env `KAMI_INSTALL_DIR`).

## An toàn
- Chỉ nghe 127.0.0.1. Chặn Host khác `127.0.0.1:<port>` / `localhost:<port>` (chống DNS rebinding); Origin lạ bị chặn.
- Token host chỉ nằm ở `.kami/session.json`; API `/api/auth/*` chuyển tiếp lên host và **bỏ token** khỏi phản hồi.
- File: mỗi module một thư mục `<data_dir>/<Tên>/`, chặn `..` và tên lạ (`files.ts`). Lệnh BandLab `importFile` chỉ gửi
  được file trong thư mục của module.
- Mất mạng quá `offline_grace_sec` → `/api/status.online = false` → app khoá.
- 0.7.0: chỉ nói chuyện với host `https://` (hoặc http tới 127.0.0.1 / localhost khi thử, `src/shared/hosturl.ts`). Host
  `http://` lạ → HostLink không gửi gì, `/api/status.hostError = "err.hostInsecure"`, app hiện lý do ở màn offline.

## BandLab (`bandlab/`)
- `selectors.ts` — **mọi** tên BandLab KamiAIO dựa vào (dịch vụ AngularJS, tên trạng thái Studio). BandLab đổi → sửa ở đây.
  Thiếu tên nào: trang báo `ready {studio:false, broken:[…]}` → Dock ẩn, app báo "BandLab đã đổi giao diện".
- `logic.ts` thuần (unit test): tìm trình duyệt (`KAMI_BROWSER` → config `browser` → Chrome / Edge / Cốc Cốc), lệnh mở
  (`browserArgs`, `--app=` khi mở dạng app), đọc `DevToolsActivePort`, kiểm thông điệp từ trang (cả tin Dock), khi nào gửi
  transport, làm sạch dữ liệu Dock (`sanitizeDock`, `dockView` bỏ đường dẫn), kiểm yêu cầu đặt cửa sổ (`parseLayout`),
  chia file thành khúc base64 2 MB.
- `dock.ts` — KamiAIO Dock trong trang Studio: Shadow DOM đóng, dựng bằng `createElement` + `textContent`, không gọi mạng;
  thu gọn / kéo, nhớ vị trí (`localStorage.kamiDock`); bấm Send / "Mở KamiAIO" → `__kamiSend {type:'dock'}`.
- `page.ts` — script tiêm vào BandLab (chỉ khung trên cùng): đọc `EditorState` / `EditorRevision` / `EditorPlayback` của
  Angular, gửi `ready` (2 s / lần) và `transport` qua `__kamiSend`; nhận lệnh qua `__kamiRun`: `importFile` (đếm track trước /
  sau vì BandLab nuốt lỗi), `play`, `pause`, `seek`; `__kamiDock(view)` / `__kamiDockStatus(text)` cho Dock. Chỉ đọc playhead,
  đang phát, bpm, số track.
- `bundle.ts` — macro dựng `page.ts` thành IIFE lúc build (gọi `bun build` bằng `Bun.spawnSync`).
- `bridge.ts` — `BandlabBridge`: mở trình duyệt thật với profile riêng `~/.kami/browser` + `--remote-debugging-port=0`
  (cổng chỉ ở 127.0.0.1), nối CDP, gắn vào trang BandLab, tiêm script, connector `bandlab` = có trang Studio báo `ready`
  trong 6 s gần nhất. Mở lại → dùng lại trình duyệt đang chạy và đưa tab lên trước. Cửa sổ: `Browser.getWindowForTarget` +
  `Browser.setWindowBounds` (về `normal` trước khi đặt cỡ). Dock: giữ trạng thái, đẩy vào trang khi đổi / trang mới / 5 s một
  lần; Send từ Dock đọc file trong thư mục module (như `importFile`) và đưa vào ở playhead hiện tại.

## File
`config.ts` · `build-info.ts` (host mặc định khi build) · `hostlink.ts` (token, heartbeat) · `files.ts` (FileSpace) ·
`modules.ts` (builtin + đã cài, bật / tắt) · `lang.ts` (gộp ngôn ngữ) · `ffmpeg.ts` (`runFfmpeg`, `probeDuration`, `decodePcm`, `listEncoders`) · `jobs.ts` · `open.ts` · `index.ts`.
0.5.0: `audio.ts` (dựng lệnh ffmpeg thuần + `loudnessAdvice`) · `analyze.ts` (FFT, BPM, tông — thuần) · `ass.ts` (phụ đề
karaoke ASS cho MP4) · `tooljobs.ts` (`checkAudioRequest` + `runAudio`: chạy từng thao tác, lỗi là khoá i18n `tools.err.*`).

## API (app gọi)
| | Đường dẫn | Ghi chú |
|---|---|---|
| GET | /api/status | {version, online, loggedIn, unlocked, user, lang, dataDir, ffmpeg, appConfig} |
| GET/POST | /api/setup | lần đầu: `{ lang, dataDir }` |
| GET | /api/lang · /api/lang/:code | danh sách / từ điển đã gộp (cài → module → người dùng) |
| POST | /api/settings · /api/open-config | đổi ngôn ngữ; mở thư mục config.txt |
| * | /api/auth/(register\|login\|pin\|lock\|logout\|me\|change-password\|change-pin) | chuyển tiếp lên host |
| GET | /api/modules | module được phép + manifest + `dir` (thư mục để app nạp `main.gd`) |
| POST | /api/modules/:id/(enable\|disable\|install\|uninstall) | |
| GET/POST | /api/store · /api/store/order · /api/store/order/:code | kho + mua (SePay) |
| POST | /api/tools/extract-audio | `{ module, input, outDir, baseName, video? }` → job; kết quả `{wav, mp3, ogv?, duration}` |
| POST | /api/tools/audio | `{ module, op, input, output?, opts? }` → job. `op`: convert (`format` mp3/wav/flac/ogg) · trim (`start`, `end`) · loudnorm (`target` −14) · measure (ebur128 → `{lufs, truePeak, lra, advice[]}`) · analyze (`{bpm, key, …}`) · vocal-remove (triệt kênh giữa, chất lượng hạn chế) · karaoke-video (ASS + font BoldPixels, encoder tự chọn libx264 → h264_mf → libopenh264 → mpeg4). Đường dẫn chỉ trong thư mục module |
| GET | /api/jobs/:id · /api/connectors | |
| GET | /api/bandlab | `{running, connected, browser, broken, project}` (`project` = `{id, name}` project BandLab đang mở, 0.5.0) (`broken` = dịch vụ BandLab không thấy) |
| POST | /api/bandlab/open | `{app?}` (mặc định true: `--app`) mở / đưa lên trước cửa sổ BandLab (lỗi: `err.noBrowser`, `err.browserStart`) |
| GET/POST | /api/bandlab/layout | đọc / đặt cửa sổ BandLab: `{left, top, width, height}` (DIP) hoặc `{state: maximized\|fullscreen\|minimized\|normal}` |
| WS | /ws | `hello {role: ui, name}`, `transport`, `connectors`, `status`, `job`, `command {target, command, args, id}` → `result {id, ok, error}`, `ping`; app → agent `dock {state}`; agent → app `bandlab {broken}`, `focus`, `dockSent {ok, error, name}`, `project {project}` |

0.6.0 (`agent/system.ts`, `agent/log.ts`):

| Phương thức | Đường dẫn | Ghi chú |
|---|---|---|
| POST | /api/system/open-logs | mở thư mục log (`KAMI_LOG_DIR` do app đặt = `user://logs`, nếu không thì `<home>/logs`) |
| GET | /api/system/disk | `{total, items, extra, cleanable, cleanableCount, browserBusy}`; bộ nhớ đệm trình duyệt chỉ tính khi BandLab đóng |
| POST | /api/system/cleanup | xoá `tmp/`, `.kami-video-*`, Cache / Code Cache / GPUCache… của profile BandLab |
| GET/POST | /api/system/autostart | `{supported, enabled}`; Windows: HKCU\…\Run, giá trị `KamiAIO` = `"exe" -- --tray` |
| GET/POST | /api/system/export · /api/system/import | chỉ khoá an toàn (`lang`, `browser`, `mp3_bitrate`, `audio_sample_rate`), `kind: kamiaio-settings` |

Log: `RotatingLog` (`agent.log` → `agent.1.log`…), `redact()` che token / mật khẩu / PIN / khoá / Bearer / JWT / dãy ≥ 9 số
trước khi ghi; lỗi chưa bắt cũng vào log.

0.7.0 tự cập nhật (`agent/update.ts`):

| Phương thức | Đường dẫn | Ghi chú |
|---|---|---|
| GET | /api/update | hỏi host `/api/app/latest` → `{current, latest, newer, downloaded, canInstall}` |
| POST | /api/update/download | job: tải bộ cài (chỉ https, ≤ 400 MB) vào `.kami/updates/`, kiểm cỡ + sha256; sai → xoá file |
| POST | /api/update/install | `{version}`: kiểm lại sha256 rồi chạy bộ cài `/S /RELAUNCH` (tách khỏi agent); chỉ Windows. `KAMI_UPDATE_DRY_RUN=1` = chạy thử (e2e) |

0.8.0 gói thuê bao (`agent/device.ts`: mã máy = sha256(MachineGuid hoặc `/etc/machine-id` hoặc số ngẫu nhiên lưu ở
`~/.kami/device` + muối), gửi lên host trong header `x-device-id`):

| Phương thức | Đường dẫn | Ghi chú |
|---|---|---|
| GET | /api/plans · /api/plan | chuyển tiếp `/api/plans`, `/api/plan/me?lang=` |
| POST | /api/plan/order · /api/plan/trial | chuyển tiếp; giá do host quyết |
| * | /api/auth/send-code · verify-email | chuyển tiếp |

`/api/status` thêm `plans`, `owned`, `suspendedUntil`. Module có `"plan"` trong manifest chỉ chạy khi nằm trong `owned` (host
tính). Module `kind: "kamiapp"` không nạp vào app. Gói module tải bằng `call(..., raw=true)` (không đọc như JSON).
Biến test: `KAMI_DEVICE_SEED`, `KAMI_FAKE_NOW_FILE` (đồng hồ host thử), `KAMI_E2E_HOST_FILE`.

## config.txt
Xem `config.example.txt`: port, host_url (`embedded` = host thử chạy kèm), data_dir, lang, browser (default / đường dẫn
exe), ffmpeg_path, audio_sample_rate, mp3_bitrate.

## Đăng nhập BandLab bằng Google
Google chặn đăng nhập trong trình duyệt đang mở cổng điều khiển (CDP). `POST /api/bandlab/login` (Cài đặt → "Đăng nhập BandLab")
đóng trình duyệt, mở cùng hồ sơ `~/.kami/browser` **không** CDP và không dạng app ở trang đăng nhập BandLab; người dùng đóng
cửa sổ đó → agent mở lại BandLab có CDP, đã đăng nhập. Khi Google hiện trang "Couldn't sign you in" agent tự chuyển sang
cửa sổ đó (tối đa 1 lần / phút). Trong lúc cửa sổ đăng nhập mở, `/api/bandlab/open` trả `err.bandlabLoginOpen`.

## Tự cập nhật qua http (0.8.3)
Bộ cài tải từ địa chỉ http ghi cứng lúc build chỉ được cài khi sha256 + cỡ khớp `release-hashes.json` đọc qua HTTPS
(`UPDATE_MANIFEST_URL`, `--update-manifest=` khi build; mặc định raw.githubusercontent.com của repo). `tools/build.ts --installer` ghi file đó.
