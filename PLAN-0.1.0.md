# PLAN 0.1.0 — Nền tảng KamiAIO + module Karaoke

## 1. Yêu cầu gốc của chủ (tóm tắt)
- KamiAIO = app "tất cả trong một" cho người làm nhạc trên web (BandLab trước, web khác sau).
- Có **host tổng** (máy chủ online): tài khoản, kho module, bán tính năng, cập nhật.
- Người dùng tải **.exe** về máy → mở → chạy máy chủ nội bộ → tự mở trình duyệt vào giao diện app.
- **Bắt buộc có mạng** để dùng app.
- Đăng nhập: **email + tên đăng nhập + mật khẩu + mã PIN** bảo mật.
- Thanh toán: **SePay** (chuyển khoản / VietQR).
- Ngôn ngữ: **tiếng Anh là chính**, có thư mục `lang/` để chủ tự dịch thêm (vi, zh, …). Nhiều chữ (hướng dẫn từng module).
- **Menu và tính năng thêm / bớt / cập nhật được** (module có manifest, không viết cứng).
- **config.txt** để chủ tuỳ chỉnh sâu.
- Giao diện menu dùng **FullAsset.rar**; thiếu mới tạo (MagicPixel).
- **Làm app trước, plugin trình duyệt sau.** Trình duyệt: Chrome, Edge, Cốc Cốc.
- Module đầu tiên: **Karaoke**
  - lời LRC / SRT; tự viết lời + canh giờ (tap theo nhạc, pause, sửa tay);
  - MP4 karaoke có sẵn lời → tách WAV + MP3 (ffmpeg) → lưu `Documents/KamiAIO/Karaoke/<bài>/` → (sau: plugin tự đưa lên BandLab, không được thì người dùng mở thư mục và kéo vào);
  - màn hiển thị trong cửa sổ app, **ghim luôn trên cùng**, **kéo mép đổi kích thước**.

## 2. Phạm vi 0.1.0
Làm: host server, agent (.exe), giao diện app + hệ module, module Karaoke (chạy với nguồn thời gian "phát cục bộ"; nguồn "BandLab" có sẵn trong hợp đồng nhưng plugin làm ở 0.2.0).
Không làm ở bản này: extension trình duyệt (0.2.0), các module khác (xem mục 6), ký .exe (cần chứng chỉ của chủ), máy chủ thật (chủ chưa có).

## 3. Hợp đồng chung (không tự đổi — đổi phải cập nhật PLAN + test)

### 3.1 TransportState (`src/shared/contracts.ts`)
```ts
interface TransportState { source: string; playing: boolean; timeSec: number; bpm?: number; sentAt: number }
```
Mọi nguồn thời gian (phát cục bộ, BandLab, web khác) đều phát ra kiểu này. Module không biết nguồn là ai.

### 3.2 ModuleManifest (`modules/<id>/manifest.json`)
```ts
interface ModuleManifest {
  id: string; version: string; name: string /* khoá i18n */; icon: string /* khoá asset */;
  entry: string /* file js trong thư mục module */; minApp: string;
  menu: { section: 'main'|'tools'|'settings'; order: number; label: string /* khoá i18n */ }[];
  needs?: { connectors?: string[]; tools?: ('ffmpeg')[] };
  paid?: boolean; guide?: string /* khoá i18n của hướng dẫn */;
}
```
Module là file ESM: `export default function activate(sdk: KamiSDK): ModuleInstance`.
`ModuleInstance = { routes: Record<string, (el: HTMLElement, params) => void | (() => void)> }`.
Module **chỉ** dùng `sdk` (ui, t, api, transport, files, nav) + `src/shared`. Không import `src/app`, `src/features`, `src/core`.

### 3.3 Giao thức
- Agent (máy người dùng) ↔ UI: HTTP `http://127.0.0.1:<port>/api/*` + WebSocket `/ws` (JSON `{type, ...}`).
- Agent ↔ Host: HTTPS `<host>/api/*`, header `authorization: Bearer <token>`, host trả `x-app-version`, `x-public-url`.
- Dạng request/response ghi ở `server/README.md` và `agent/README.md`.

### 3.4 config.txt
- `server/config.txt` (trên máy chủ, **không commit, không đóng gói**): cổng, URL công khai, khoá SePay, giá module, thương hiệu, menu mặc định, giới hạn.
- `Documents/KamiAIO/config.txt` (trên máy người dùng): cổng agent, URL host, thư mục dữ liệu, ngôn ngữ, đường dẫn ffmpeg.
- Định dạng: `khoa = gia_tri`, dòng `#` là ghi chú. Mẫu: `server/config.example.txt`, `agent/config.example.txt`.

## 4. Việc (nhỏ chắc chắn trước, lớn cuối)
1. Tài liệu + khung dự án.
2. `src/shared`: contracts, LRC/SRT, đồng hồ đồng bộ, kiểm tra hợp lệ, đọc config.txt + test unit.
3. Host server: auth (đăng ký, đăng nhập, PIN, khoá khi sai nhiều), catalog module, tải module có kiểm quyền, SePay (tạo đơn + webhook), health, rate limit + test.
4. Agent: phục vụ UI + module + lang, proxy tới host (giữ token), kiểm online định kỳ, file Karaoke, ffmpeg tách âm, mở thư mục, WS.
5. UI: bộ UI từ FullAsset, i18n từ `lang/`, router, khoá mạng, đăng nhập/PIN, menu dựng từ manifest, quản lý module, cài đặt, giới thiệu (ghi công font).
6. Module Karaoke: thư viện bài, nhập LRC/SRT/MP4, soạn + tap canh giờ, xuất LRC/SRT, màn hiển thị (Document Picture-in-Picture = luôn trên cùng + kéo mép), phát cục bộ.
7. Tools: build, bump, gate, check-i18n, check-boundaries, check-docs; build .exe Windows.
8. Test e2e + chụp màn hình tự xem.

## 5. Ai tạo file nào
Một phiên làm hết bản này. Chỉ phiên chính tăng phiên bản (`tools/bump.ts`).

## 6. Lộ trình module (từ nhu cầu người dùng BandLab)
- 0.2.0 Plugin BandLab: đồng bộ thời gian, tự nhập file vào timeline (`EditorImporter.importFile`).
- Reference Track (A/B bài mẫu chạy khớp playhead).
- Section Export (BandLab không xuất được 1 đoạn → cắt theo vùng loop).
- Album Player (nghe nhiều project theo thứ tự).
- Audio Tools (đổi định dạng, cắt, chuẩn hoá âm lượng, tìm BPM/key).
- Session Notes (ghi chú gắn mốc thời gian).
