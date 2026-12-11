# KamiAIO

All-in-one desktop app for people who make music on BandLab. KamiAIO is a real Windows app (built with Godot) with a
setup installer. It opens BandLab Studio in its own window of your browser (Chrome, Edge or Cốc Cốc) and connects to it,
so its tools can follow BandLab's playhead and put files straight into your project.

**0.3.0 "Native"**: the whole app is native (no web UI, no browser plugin). Karaoke module: LRC / SRT lyrics, tap-to-time,
karaoke video → WAV / MP3 / silent video background, lyrics that light up word by word, a window pinned on top of BandLab,
Send to BandLab. Account + PIN, module store (free and paid via SePay), language files.

```
bun install
bun tools/build.ts --installer   # → release/KamiAIO-Setup-<version>.exe (needs godot 4.8 + nsis)
godot --path app                 # run the app from source (starts the agent with bun automatically)
```

- Owner settings: `Documents/KamiAIO/config.txt` (app) and `server/config.txt` (host; copy from `server/config.example.txt`).
- Translations: `Documents/KamiAIO/lang/` — see `lang/README.md`.
- Developer docs: `CLAUDE.md`, `HANDOFF.md`, `STRUCTURE.md`, `app/README.md`, `agent/README.md`.

Credits: UI art from the FullAsset pack. Font **BoldPixels by YukiPixels** (CC BY-SA 4.0). Built with the Godot Engine
(MIT) and Bun (MIT). ffmpeg LGPL build by BtbN. Licenses are in the installed `licenses` folder.
