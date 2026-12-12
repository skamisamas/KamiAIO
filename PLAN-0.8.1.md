# PLAN 0.8.1 — "Home" (trang web của máy chủ)

## Yêu cầu gốc (chủ)
- `server/site.ts` + `server/site/*`, nhìn giống app (BoldPixels + khung FullAsset), en + vi, dùng được ở 1366 px và 360 px.
- Trang:
  - `/`: giống README: ảnh chụp, danh sách công cụ, các gói, cấu hình máy, hỏi đáp, dòng "không liên kết với BandLab";
    cột bên có nút tải.
  - `/download`: bản cài trong `data/releases` kèm sha256; hướng dẫn SmartScreen; chưa có bản thì "Sắp có bản tải".
  - `/changelog`: dựng từ `CAP-NHAT.txt` (vào gói deploy).
  - `/register` (không có dùng thử trên web), `/login`, `/account`.
- Phiên web: cookie HttpOnly + Secure + SameSite=Lax; token băm trong DB, `sessions.kind = 'web'`; mã CSRF + kiểm Origin;
  đăng xuất xoá phiên; đổi mật khẩu huỷ mọi phiên web; lỗi không lộ tài khoản có tồn tại hay không.
- Header: CSP `default-src 'self'`, `X-Frame-Options: DENY`, `Referrer-Policy`. JS tối thiểu; tắt JS vẫn dùng được.
  Không có link GitHub / mã nguồn.
- Deploy gói kèm `site/` + `CAP-NHAT.txt`. Build bộ cài `--host=https://<tên miền>` vào `data/releases`.
- Unit test + Playwright e2e (`web-*`, 1366 / 360, en + vi). e2e server-node phải phục vụ được các trang mới.
- Hỏi chủ: câu giới thiệu (tagline) + kênh hỗ trợ; có cho đăng ký trên web không (mặc định có).

## Thiết kế
- `server/site.ts` — handler (sau `pages.handle`):
  - GET `/`, `/download`, `/changelog`, `/register`, `/login`, `/account`; POST `/register`, `/login`, `/logout`,
    `/account/password`; GET `/site/<file>` (css, font, ảnh; chỉ tên trong danh sách cho phép, không `..`).
  - HTML dựng phía máy chủ (chuỗi + `esc`), không script, không style inline (CSP `style-src 'self'`).
  - Ngôn ngữ: `?lang=` → cookie `kami_lang` (không HttpOnly cũng được, không bí mật) → Accept-Language → en.
  - Chữ: `server/site/lang/{en,vi}.json` (import JSON để bundle Node có sẵn), unit test kiểm hai file đủ khoá như nhau.
- Phiên web:
  - Migration 2: `sessions.kind TEXT NOT NULL DEFAULT 'app'`.
  - Cookie `kami_web` = token 64 hex; DB lưu sha256. `requireAuth` (API Bearer) từ chối phiên `web` → cookie bị lộ không
    điều khiển được app / mua hàng qua API.
  - CSRF: cookie `kami_csrf` (ngẫu nhiên, HttpOnly, SameSite=Strict) + ô ẩn `csrf` phải trùng (cả form trước khi đăng nhập
    — chống login CSRF). Thêm kiểm `Origin` (hoặc `Referer`) phải cùng gốc với `public_url` / Host khi có header.
  - Đăng nhập dùng chung luật với app: giới hạn tốc độ `auth:<ip>`, IP bị chặn, tài khoản bị khoá, `noteLogin`.
  - Đăng ký dùng chung `registerAllowed` + `allow_register`; không có mã máy → không nhận dùng thử (vào app mới nhận).
  - Lỗi chung: "Sai thông tin đăng nhập", "Không tạo được tài khoản với email / tên này".
  - Đổi mật khẩu trên web → xoá **mọi** phiên web (kể cả phiên hiện tại) → về trang đăng nhập. Đổi trong app cũng xoá phiên web
    (đã xoá mọi phiên khác).
- `/account`: tên, email, ngày tạo, gói (hạn, số ngày còn lại), module đã mua, đổi mật khẩu, đăng xuất. Mua / gia hạn
  làm trong app (mã máy + PIN), trang chỉ hướng dẫn.
- `/download`: liệt kê `KamiAIO-Setup-x.y.z.exe` mới → cũ (cỡ, sha256 có cache theo mtime + cỡ), nút tải bản mới nhất.
- `/changelog`: đọc `CAP-NHAT.txt` (cạnh `server.mjs` khi deploy, gốc repo khi dev), `## x — Tên (ngày)` thành tiêu đề.
- Config mới: `site_tagline` (trống = câu mặc định theo ngôn ngữ), `support_url` đã có (hiện ở chân trang nếu có),
  `site_enabled` (yes; `no` → chỉ còn API như trước).

## Thứ tự
1. Migration + phiên web + CSRF (unit test trước).
2. site.ts + CSS + lang + trang.
3. Deploy gói `site/` + `CAP-NHAT.txt`; e2e server-node thêm kiểm trang.
4. Playwright `tests/e2e/web.ts` (đăng ký → đăng nhập → tài khoản → đổi mật khẩu → đăng xuất, CSRF sai bị chặn, JS tắt),
   ảnh `web-*` 1366 / 360, en + vi.
5. Docs, bump 0.8.1, deploy lên PikaMC khi tên miền chạy.
