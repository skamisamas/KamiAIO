# agent/ — KamiAIO.exe (máy chủ nội bộ)

Chạy: `bun agent/index.ts` (dev) hoặc `KamiAIO.exe`. Nghe `127.0.0.1:<port>` (mặc định 17321), tự mở trình duyệt.
Thư mục người dùng: `Documents/KamiAIO` (có OneDrive thì theo OneDrive; đổi bằng env `KAMI_HOME`).
Thư mục cài: cạnh exe nếu có `app/index.html`, không thì `dist/KamiAIO` (env `KAMI_INSTALL_DIR`).

## An toàn
- Chặn Host khác `127.0.0.1:<port>` / `localhost:<port>` (chống DNS rebinding); Origin phải cùng gốc (WS cho phép thêm `chrome-extension://`).
- Token host chỉ nằm ở `.kami/session.json`; API `/api/auth/*` chuyển tiếp lên host và **bỏ token** khỏi phản hồi.
- File: mỗi module một thư mục `<data_dir>/<Id>/`, chặn `..` và tên lạ.
- Mất mạng quá `offline_grace_sec` → `/api/status.online = false` → UI khoá.

## File
`config.ts` · `build-info.ts` (host mặc định khi build) · `hostlink.ts` (token, heartbeat) · `files.ts` (FileSpace, Range) ·
`modules.ts` (builtin + đã cài, bật/tắt) · `lang.ts` (gộp ngôn ngữ) · `ffmpeg.ts` · `jobs.ts` · `open.ts` · `index.ts`.

## API (UI gọi)
| | Đường dẫn | Ghi chú |
|---|---|---|
| GET | /api/status | `AgentStatus` {version, online, loggedIn, unlocked, user, lang, dataDir, ffmpeg, appConfig} |
| GET/POST | /api/setup | lần đầu: `{ lang, dataDir }` |
| GET | /api/lang · /api/lang/:code | danh sách / từ điển đã gộp (cài → module → người dùng) |
| POST | /api/settings · /api/open-config | đổi ngôn ngữ…; mở config.txt |
| * | /api/auth/(register\|login\|pin\|lock\|logout\|me\|change-password\|change-pin) | chuyển tiếp lên host |
| GET | /api/modules | module được phép + manifest |
| POST | /api/modules/:id/(enable\|disable\|install\|uninstall) | |
| GET/POST | /api/store · /api/store/order · /api/store/order/:code | kho + mua (SePay) |
| * | /api/files/:mod/(list\|read\|write\|mkdir\|delete\|rename\|open\|unique) | `?path=`; read hỗ trợ Range |
| POST | /api/tools/extract-audio | `{ module, input, wav, mp3 }` → `{ job }`; tiến độ qua WS `job` |
| GET | /api/jobs/:id · /api/connectors | |
| WS | /ws | `hello {role: ui|connector, name}`, `transport`, `connectors`, `status`, `job`, `command {target, command, args, id}` → `result {id, ok, error}` về đúng UI đã gửi, `ping` |
| GET | /dl/&lt;vé&gt; | file cho plugin: vé 32 byte, một lần, 10 phút (`tickets.ts`). Agent tự đổi `args.url` = `/api/files/<module>/read?path=…` trong lệnh thành vé |
| GET | /api/extension | `{ path, exists }` thư mục plugin trong bản cài |
| POST | /api/extension/open | mở thư mục plugin |

Static: `/` = `app/` (SPA), `/modules/:id/*` chỉ khi module được phép.

## config.txt
Xem `config.example.txt`: port, host_url (`embedded` = host thử chạy kèm), data_dir, lang, open_browser, browser
(default / chrome / edge / coccoc / đường dẫn), ffmpeg_path, audio_sample_rate, mp3_bitrate.
