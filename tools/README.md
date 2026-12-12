# tools/

| Lệnh | Việc |
|---|---|
| `bun tools/build.ts` | `dist/KamiAIO`: lang, modules, gói .kpkg.json, giấy phép, config mẫu |
| `bun tools/build.ts --exe` | + `KamiAIO-agent.exe` (bun compile) + `KamiAIO.exe` (Godot export, preset `app/export_presets.cfg`) |
| `bun tools/build.ts --installer [--host=https://…]` | + ffmpeg LGPL (BtbN, cache `dist/.cache`) + NSIS (`installer/kamiaio.nsi`) → `release/KamiAIO-Setup-<ver>.exe` |
| `node tools/pipeline/gate.mjs g0` | typecheck + ranh giới + i18n + docs + unit + Godot + build (`g1` thêm e2e app, toolbox, comfort, live, server Node, admin, BandLab, studio) |
| `bun tools/check-godot.ts` | chạy app headless (không lỗi script) + biên dịch module + test GDScript |
| `bun tools/check-i18n.ts [--unused]` | khoá chữ dùng trong code (.ts, .gd) phải có trong en.json; báo chữ cứng |
| `bun tools/check-boundaries.ts` | luật lớp: TS import và GDScript preload / autoload (module không `res://`) |
| `bun tools/check-docs.ts` | tài liệu bắt buộc |
| `bun tools/bump.ts <x.y.z> "<tên>" "<ghi chú>"…` | nâng bản: package.json, app-version.ts, app Godot (version.gd, project.godot, export preset), CHANGELOG.md, CAP-NHAT.txt (chỉ phiên chính) |
| `bun tools/publish-module.ts <id> <data_dir>` | chép gói module lên host thật |
| `bun tools/deploy-server.ts` | gói máy chủ cho PikaMC / Pterodactyl (Node): `release/kamiaio-server-<ver>.zip` (server.mjs lối vào, kamiaio-core.mjs, packages; không config.txt / data) |
| ký app (`sign.ts`) | `--exe` / `--installer` ký KamiAIO.exe, agent, bộ cài khi có `KAMI_SIGN_PFX` + `KAMI_SIGN_PASS_FILE` (khoá của chủ; cần osslsigncode hoặc signtool). Không có → in `UNSIGNED (lý do)`. Không bao giờ tạo khoá |
| `bun tools/icons/make-icons.ts` | vẽ icon bằng pixel-mcp (xem `tools/icons/README.md`) |
| `python3 tools/icons/snap-logo.py …` | logo GPT → pixel art đúng lưới: `app/assets/ui/brand/` |
| `bun tools/bandlab-sim/sim.ts [dump]` | BandLab Studio giả lập từ bản dump (ngoài repo) — `tools/bandlab-sim/README.md` |

Cần trong máy build: bun 1.4, godot 4.8 + export template Windows, makensis (NSIS 3), unzip, ffmpeg (cho test).
