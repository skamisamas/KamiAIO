# PLAN 0.7.0 "Live"

## Yêu cầu gốc (chủ giao)
- Máy chủ chạy trên PikaMC (Pterodactyl, egg **chỉ có Node**): `start.js`, nghe `0.0.0.0:$SERVER_PORT`, dữ liệu trong
  `/home/container`; gói deploy (zip) **không có** `config.txt` và `data/`.
- HTTPS + Cloudflare; app chỉ tin máy chủ qua HTTPS.
- Sao lưu SQLite + khôi phục; trang quản trị bảo vệ bằng admin key.
- App tự cập nhật: kiểm hash, người dùng xác nhận.
- Ký bằng khoá của chủ (không tự tạo khoá; không có thì giao bản chưa ký và nói rõ).
- Trang quyền riêng tư / điều khoản.

## Thiết kế
### Máy chủ chạy được cả Bun lẫn Node
- `server/sql.ts`: lớp `Db` chung (`run`, `get`, `all`, `exec`, `tx`, `close`) trên `bun:sqlite` (Bun) hoặc
  `node:sqlite` `DatabaseSync` (Node ≥ 22.5; Node 22.5–22.12 cần cờ `--experimental-sqlite` → `start.js` tự chạy lại với cờ).
- `server/pw.ts`: băm mật khẩu / PIN bằng scrypt của `node:crypto` (`$scrypt$N$r$p$salt$hash`), so sánh hằng thời gian.
  Hash argon2 cũ (Bun.password) vẫn kiểm được khi chạy Bun và được băm lại sang scrypt khi đăng nhập đúng.
- `http.ts` sha256 bằng `node:crypto`; catalog đọc file bằng `fs`.
- `server/serve.ts`: `listen(handler, port, host)` — Bun.serve, hoặc `node:http` chuyển qua lại `Request` / `Response`.
- IP người dùng: chỉ tin `cf-connecting-ip` / `x-forwarded-for` khi `trust_proxy = cloudflare` / `yes`.

### Gói deploy PikaMC
- `tools/deploy-server.ts` → `release/kamiaio-server-<ver>.zip`: `start.js` (Node, không phụ thuộc gói npm),
  `server.js` (`bun build --target=node` một file), `config.example.txt`, `packages/*.kpkg.json` (module), `README.txt`.
  Tự dừng nếu thấy `config.txt` hay `data/` trong gói.
- `start.js`: đọc `SERVER_PORT` (Pterodactyl) → `port`, nghe `0.0.0.0`, thư mục làm việc `/home/container`
  (= thư mục của start.js). Lần đầu chưa có `config.txt` → chép từ example, sinh `admin_key` ngẫu nhiên ghi thẳng vào
  config.txt (in ra console **một lần** để chủ lưu). Module trong `packages/` tự đăng nếu bản mới hơn bản đã đăng.
- Lệnh: `node start.js --backup`, `node start.js --restore <file>`.

### Sao lưu
- `server/backup.ts`: `VACUUM INTO data/backups/kamiaio-<yyyymmdd-hhmmss>.db` mỗi `backup_hours` (6), giữ `backup_keep` (28);
  sao lưu ngay khi khởi động nếu bản mới nhất cũ hơn `backup_hours`. Khôi phục: sao lưu bản hiện tại trước, đóng DB, chép
  đè, mở lại (kiểm `PRAGMA integrity_check` của file nguồn trước).

### Trang quản trị
- `admin_key` (bí mật, trong config.txt). Trống → `/admin` và `/api/admin/*` (trừ `grant` cũ theo `admin_users`) trả 404.
- `GET /admin` trang HTML tĩnh một file (của chủ, không phải giao diện app) → gọi `/api/admin/*` với header `x-admin-key`.
  Sai khoá: giới hạn 5 lần / 10 phút / IP.
- API: `stats`, `users?q=`, `user/grant`, `user/revoke`, `orders`, `backups`, `backup` (ngay), `restore`, `announcement`
  (sửa đúng một dòng `announcement` trong config.txt bằng `setConfigLine`), `releases`.

### Tự cập nhật app
- Máy chủ: `GET /api/app/latest` → `{version, name, notes, url, sha256, size}` từ `data/releases/KamiAIO-Setup-<ver>.exe`
  (+ `<ver>.txt` ghi chú), hash tính một lần rồi nhớ; hoặc `app_download_url` + `app_sha256` + `app_latest_version` trong
  config. `GET /download/<file>` phục vụ file trong `data/releases/`.
- Agent: `GET /api/update` (so với bản đang chạy), `POST /api/update/download` (job; chỉ HTTPS trừ loopback; tải vào
  `<home>/updates/`, kiểm sha256 + cỡ, sai thì xoá), `POST /api/update/install` (chạy bộ cài `/S` với cờ chạy lại app, rồi
  app thoát) — chỉ sau khi người dùng bấm xác nhận trong app.
- App: Cài đặt → "Cập nhật" (bản hiện tại, Kiểm tra, ghi chú, Tải và cài); lúc mở app có bản mới → toast có nút "Xem".

### HTTPS
- Agent: `host_url` không phải `https://` và không phải loopback / `embedded` → không kết nối, báo `err.hostInsecure`.
- Tài liệu Cloudflare (proxy cam, SSL Full) trong `server/DEPLOY.md`.

### Ký app
- `tools/build.ts`: có `KAMI_SIGN_PFX` + `KAMI_SIGN_PASS` (biến môi trường, không vào repo) và `osslsigncode` → ký
  `KamiAIO.exe`, `KamiAIO-agent.exe`, bộ cài. Không có → báo "chưa ký" rõ ràng.

### Quyền riêng tư / điều khoản
- Trang trong app (Cài đặt → Giới thiệu → "Quyền riêng tư & điều khoản") từ khoá i18n (en + vi), và `GET /privacy`,
  `GET /terms` trên máy chủ. **Bản nháp — chủ cần đọc lại** (nội dung pháp lý).

## Kiểm thử
- Unit: `sql.ts` (cả hai engine khi có), `pw.ts`, backup (tạo / xoay vòng / khôi phục), admin (khoá sai, giới hạn), latest
  release, `setConfigLine`, agent `isTrustedHost`, so phiên bản cập nhật.
- e2e `tests/e2e/server-node.ts`: build gói deploy → giải nén vào thư mục tạm → `node start.js` với `SERVER_PORT` → đăng ký,
  PIN, catalog, tải module, admin (stats, backup, restore), `/api/app/latest`, `/privacy`; kiểm zip không có config.txt / data.
- e2e app: Cài đặt → Cập nhật (host thử có bản mới giả) + trang quyền riêng tư; ảnh `8*`.

## Thứ tự
1. sql.ts / pw.ts / serve.ts, server chạy dưới Node. 2. Gói deploy + start.js. 3. Sao lưu. 4. Quản trị. 5. Cập nhật (máy
chủ → agent → app). 6. HTTPS ở agent. 7. Ký. 8. Quyền riêng tư. 9. Test, ảnh, tài liệu, bump.
