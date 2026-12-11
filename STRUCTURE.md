# STRUCTURE — cây thư mục

```
KamiAIO/
├─ CLAUDE.md  HANDOFF.md  STRUCTURE.md  PLAN-0.1.0.md  CHANGELOG.md  README.md
├─ src/                    giao diện app (chạy trong trình duyệt)
│  ├─ shared/              logic thuần dùng chung (hợp đồng, lời LRC/SRT, tap, đồng hồ, kiểm dữ liệu, config.txt, i18n-core, SDK types)
│  ├─ core/                ui kit 9-slice, i18n, âm thanh, theme.css
│  ├─ app/                 api, hub WebSocket, router, phiên, nạp module, SDK cho module
│  ├─ features/            setup · auth · shell · store · settings (không import lẫn nhau)
│  ├─ main.ts              khởi động: ngôn ngữ → hub → chọn màn hình
│  └─ index.html
├─ modules/
│  └─ karaoke/             manifest.json · lang/en.json · src/ (index, library, editor, display, player, popout, song)
├─ agent/                  máy chủ nội bộ = KamiAIO.exe (UI, file, ffmpeg, WS, cầu nối host)
├─ server/                 host tổng (tài khoản, PIN, kho module, SePay) + config.example.txt
├─ lang/                   ngôn ngữ app (en.json)
├─ assets/ui/              ảnh FullAsset (đã đổi tên), icons/, brand/ (dấu K, .ico), font/, sfx/
├─ tools/                  build · bump · check-i18n · check-boundaries · check-docs · publish-module · pipeline/gate.mjs · icons/
├─ tests/
│  ├─ unit/                bun test (shared, server, agent)
│  └─ e2e/                 run.ts (Playwright, chụp ảnh vào out/)
├─ docs/                   ux/, archive/
└─ dist/KamiAIO/           (build ra, không commit) app/ lang/ packages/ ffmpeg/ config.example.txt KamiAIO.exe
```

Thư mục người dùng (Windows): `Documents/KamiAIO/` — `config.txt`, `lang/`, `modules/` (module tải về), `Karaoke/<bài>/`, `.kami/` (phiên, host thử).
