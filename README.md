# KamiAIO

All-in-one helper app for people who make music in the browser (BandLab first).
KamiAIO runs on your computer (`KamiAIO.exe`), opens in Chrome / Edge / Cốc Cốc, and adds tools as modules.

**0.2.0 "Connector"**: the **KamiAIO Connector** browser plugin for BandLab Studio — karaoke follows BandLab's playhead,
play / pause BandLab from KamiAIO, and send a song's audio into your project as a new track.
Install it from Settings → BandLab plugin (`dist/KamiAIO/extension`, "Load unpacked").

**0.1.0 "Foundation"**: account + PIN, module store (free and paid via SePay), language files, and the **Karaoke** module
(LRC / SRT lyrics, tap-to-time, MP4 → WAV/MP3, pinned always-on-top lyrics window with video background).

```
bun install
bun tools/build.ts      # build the web app into dist/KamiAIO
bun agent/index.ts      # start the local app (with a built-in test server) → http://127.0.0.1:17321
```

- Owner settings: `Documents/KamiAIO/config.txt` (app) and `server/config.txt` (host; copy from `server/config.example.txt`).
- Translations: `Documents/KamiAIO/lang/` — see `lang/README.md`.
- Developer docs: `CLAUDE.md`, `HANDOFF.md`, `STRUCTURE.md`.

Credits: UI art from the FullAsset pack. Font **BoldPixels by YukiPixels** (CC BY-SA 4.0).
