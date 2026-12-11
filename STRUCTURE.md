# STRUCTURE — cây thư mục

```
KamiAIO/
├─ CLAUDE.md  HANDOFF.md  STRUCTURE.md  PLAN-*.md  CHANGELOG.md  CAP-NHAT.txt  README.md
├─ app/                    app PC = Godot 4.8 (GDScript) → KamiAIO.exe — xem app/README.md
│  ├─ shared/              thuần: validate, version, files (FileSpace)
│  ├─ core/                look (theme FullAsset), ui (bộ giao diện), auto_grid, i18n, sfx, prefs, screen
│  ├─ runtime/             agent (chạy agent ngầm), api, hub (WS + nguồn thời gian), session, router, modules, sdk
│  ├─ features/            setup · auth · shell · store · settings (không preload lẫn nhau)
│  ├─ assets/ui/           ảnh FullAsset, icons/, brand/ (logo, .ico), font/ (BoldPixels), sfx/, cursor/
│  ├─ main.gd main.tscn    khởi động: agent → ngôn ngữ → setup / offline / auth / pin / app
│  └─ project.godot  export_presets.cfg
├─ modules/
│  └─ karaoke/             manifest.json · lang/en.json · main.gd · lyrics · tap · song · library · editor · display · player · popout
├─ agent/                  KamiAIO-agent.exe (Bun): máy chủ nội bộ, file, ffmpeg, WS, cầu nối host
│  └─ bandlab/             mở trình duyệt thật + CDP + script tiêm vào BandLab (logic · page · bundle · bridge)
├─ server/                 host tổng (tài khoản, PIN, kho module, SePay) + config.example.txt
├─ src/shared/             logic TypeScript thuần dùng chung cho agent + server (hợp đồng, config.txt, i18n, version, lời)
├─ lang/                   ngôn ngữ app (en.json)
├─ tools/                  build · bump · check-* · publish-module · pipeline/gate.mjs · installer/ (NSIS) · icons/ · bandlab-sim/
├─ tests/
│  ├─ unit/                bun test (shared, server, agent, bandlab)
│  ├─ godot/               unit.gd (GDScript thuần), load_modules.gd, driver.gd + e2e.gd (lái app thật)
│  └─ e2e/                 run.ts (app Godot dưới xvfb), bandlab.ts (agent + CDP + BandLab giả lập) — ảnh vào out/
├─ docs/                   ux/, archive/
├─ dist/KamiAIO/           (build ra, không commit) = cấu trúc thư mục cài
└─ release/                (build ra, không commit) KamiAIO-Setup-<ver>.exe
```

Thư mục cài (Windows, mặc định `%LOCALAPPDATA%\Programs\KamiAIO`): `KamiAIO.exe`, `KamiAIO-agent.exe`, `modules/`,
`packages/`, `lang/`, `ffmpeg/`, `licenses/`, `config.example.txt`.
Thư mục người dùng: `Documents/KamiAIO/` — `config.txt`, `lang/`, `modules/` (module tải về), `Karaoke/<bài>/`,
`.kami/` (phiên, host thử, `browser/` = profile trình duyệt riêng cho BandLab).
Cài đặt của app Godot: `%APPDATA%\KamiAIO\settings.cfg`.
