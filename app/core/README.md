# app/core — giao diện lõi
`look.gd` dựng hai Theme (`cream` chữ sáng, `ink` chữ nâu) từ ảnh FullAsset trong `assets/ui/` (thu nhỏ Lanczos, 9-slice)
và mọi biến thể kiểu (H1, Small, Badge*, Btn<Variant>_<size>, Panel*, Card*, Slot, Hotbar, Toast…).
`ui.gd` (autoload Ui) là bộ dựng giao diện dùng cho cả app và module (qua `sdk.ui`). `i18n.gd` chỉ giữ từ điển — nạp từ
agent do `runtime/session.gd` làm. Core không dùng autoload của runtime.
0.6.0: `Ui.page_head` trả HFlowContainer (tiêu đề giãn, nút xuống dòng khi hẹp); checkbox tự xuống dòng (tối thiểu 160 px);
toast cùng khoá thay nhau, tối đa 4, lỗi `err.*` có nút "Mở thư mục log" (`Ui.on_open_logs`). `I18n.english_of(key)` cho
Ctrl+K tìm cả tiếng Anh. Font khử răng cưa xám (chữ 12–14 px rõ dấu tiếng Việt). `Prefs`: đường dẫn đổi được bằng
`KAMI_PREFS_FILE`, `sections()` / `export_sections` / `import_sections`.
0.7.0: `Ui.toast(key, kind, params, action)` — `action = {label, on_click}` thêm nút `toast_action` (cao 44 px, toast giữ 12 s).
