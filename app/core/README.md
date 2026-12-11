# app/core — giao diện lõi
`look.gd` dựng hai Theme (`cream` chữ sáng, `ink` chữ nâu) từ ảnh FullAsset trong `assets/ui/` (thu nhỏ Lanczos, 9-slice)
và mọi biến thể kiểu (H1, Small, Badge*, Btn<Variant>_<size>, Panel*, Card*, Slot, Hotbar, Toast…).
`ui.gd` (autoload Ui) là bộ dựng giao diện dùng cho cả app và module (qua `sdk.ui`). `i18n.gd` chỉ giữ từ điển — nạp từ
agent do `runtime/session.gd` làm. Core không dùng autoload của runtime.
