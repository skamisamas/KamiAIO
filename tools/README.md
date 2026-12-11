# tools/

| Lệnh | Việc |
|---|---|
| `bun tools/build.ts [--exe] [--target=bun-windows-x64] [--host=https://…]` | build web + module + gói vào `dist/KamiAIO`; `--exe` thêm KamiAIO.exe |
| `node tools/pipeline/gate.mjs g0` | typecheck + ranh giới + i18n + docs + unit + build (`g1` thêm e2e) |
| `bun tools/check-i18n.ts [--unused]` | khoá chữ dùng trong code phải có trong en.json; báo chữ cứng |
| `bun tools/check-boundaries.ts` | luật import giữa các lớp |
| `bun tools/check-docs.ts` | tài liệu bắt buộc |
| `bun tools/bump.ts <x.y.z> "<tên>" "<ghi chú>"…` | nâng bản ở package.json + app-version.ts + CHANGELOG.md + CAP-NHAT.txt (chỉ phiên chính) |
| `bun tools/publish-module.ts <id> <data_dir>` | chép gói module lên host thật |
| `bun tools/icons/make-icons.ts` · `make-brand.ts` | vẽ icon / dấu K bằng pixel-mcp (xem `tools/icons/README.md`) |
