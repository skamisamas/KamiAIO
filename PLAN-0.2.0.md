# PLAN 0.2.0 — Plugin trình duyệt BandLab + logo chính thức

## 1. Yêu cầu gốc của chủ
- "Tiếp tục hoàn thiện app đi! Bạn có thể dùng cái tôi gửi bạn bản bandlab web giả lập bandlab và test thật trên đó."
- Hai logo GPT (K vuông + logo chữ ngang) → dùng trong app.
- Từ 0.1.0: "app trước, plugin sau" → 0.2.0 là plugin. Trình duyệt: Chrome, Edge, Cốc Cốc (đều là Chromium → một extension MV3).

## 2. Phạm vi
Làm:
1. Logo: chuẩn lưới pixel (`tools/icons/snap-logo.py`), thanh trên (PC: logo chữ, điện thoại: dấu K), màn đăng nhập / cài đặt, favicon, `kamiaio.ico`, icon extension.
2. Extension `extension/` "KamiAIO Connector" (MV3):
   - đọc playhead BandLab Studio (`EditorState.crTime`, `isPlaying`, BPM) → `TransportState` (source `bandlab`) → agent → Karaoke chạy theo;
   - lệnh từ app: `importFile` (đưa WAV vào BandLab thành track mới, đặt đúng thời điểm), `play`, `pause`, `seek`;
   - popup: trạng thái kết nối, đổi cổng (khi chủ đổi `port` trong config.txt).
3. Agent: vé tải file một lần (`/dl/<vé>`) cho extension, chuyển kết quả lệnh về UI, `ping`.
4. App: mục "BandLab plugin" trong Cài đặt (trạng thái + cách cài + mở thư mục extension); Karaoke báo kết quả "Gửi sang BandLab".
5. Giả lập BandLab để thử (`tools/bandlab-sim/`), e2e `tests/e2e/bandlab.ts` (chỉ chạy khi có bản dump, dump KHÔNG vào git).

Không làm: đưa extension lên Chrome Web Store (cần tài khoản của chủ), máy chủ thật, ký app.

## 3. Hợp đồng (thêm, không đổi cái cũ)
```ts
// WsMessage thêm:
| { type: 'command'; target: string; command: string; args?: unknown; id?: string }   // id để nhận kết quả
| { type: 'result'; id: string; ok: boolean; error?: string; data?: unknown }          // connector → agent → UI gửi lệnh
| { type: 'ping' }                                                                       // giữ service worker sống
```
- Lệnh `importFile` args: `{ url, name, time }` — `url` là `/api/files/<module>/read?path=…`; agent đổi thành vé `http://127.0.0.1:<cổng>/dl/<vé>` (32 byte ngẫu nhiên, dùng 1 lần, hết hạn 10 phút) trước khi chuyển cho connector. Extension không đọc được file nào khác.
- `play` / `pause` / `seek {timeSec}`.
- KamiSDK: `connectors.send()` giờ trả `Promise<{ ok: boolean; error?: string }>` (gọi như cũ vẫn chạy).

## 4. Đường đi dữ liệu
```
BandLab tab ── page.js (world MAIN, đọc angular injector)
   │ window.postMessage
content.js (isolated) ── chrome.runtime Port ── background.js (service worker)
                                                   │ WebSocket ws://127.0.0.1:<port>/ws  (hello role=connector name=bandlab)
                                                 agent ── UI (Karaoke)
```
File: background `fetch(vé)` → chia khúc base64 1 MB qua Port → content ghép → `postMessage` (ArrayBuffer) → page → `EditorImporter.importFile({file, name, time})`.

Quy tắc gửi transport (thuần, `extension/src/logic.ts`, có unit test): gửi khi đổi play/pause, khi tua (lệch > 0.3 s so với dự đoán), mỗi 1 s khi đang phát, mỗi 3 s khi dừng.

## 5. Thứ tự làm
1. Giả lập BandLab chạy được (xong: máy chủ HTTPS cục bộ + dịch lại wasm + worker mã hoá thay thế).
2. Logo.
3. Hợp đồng + agent (vé, result, ping) + unit test.
4. Extension + build (`dist/KamiAIO/extension/`) + ranh giới.
5. App: Cài đặt / Karaoke + i18n.
6. e2e trên BandLab giả lập + ảnh, gate g0, tài liệu, bump 0.2.0, push.
