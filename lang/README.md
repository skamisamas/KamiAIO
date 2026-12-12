# lang/ — ngôn ngữ

- `en.json` là chuẩn (tiếng Anh), `vi.json` là tiếng Việt (0.6.0). Module có `modules/<id>/lang/en.json` + `vi.json` riêng.
- Lần chạy đầu, màn cài đặt chọn sẵn ngôn ngữ của máy nếu có bản dịch.
- Người dùng / chủ tự dịch: mở `Documents/KamiAIO/lang/` (Settings → Language → Open folder). App tự tạo `_reference_en.json` (toàn bộ khoá đã gộp) và `README.txt` ở đó.
  1. Chép `_reference_en.json` thành `vi.json` (hoặc `zh.json`…).
  2. Đổi `"$lang"` thành tên hiển thị (ví dụ `"Tiếng Việt"`), dịch phần giá trị, **giữ nguyên khoá và `{tham số}`**.
  3. Settings → Reload languages.
- Khoá thiếu tự lấy tiếng Anh. Giá trị là mảng chuỗi = nhiều dòng; dòng bắt đầu `# ` là tiêu đề, `- ` là gạch đầu dòng.
- Thêm khoá mới trong code thì phải thêm vào en.json (`bun tools/check-i18n.ts` sẽ báo).
