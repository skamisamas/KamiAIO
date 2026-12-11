# Changelog

## 0.3.0 — Native (2026-12-11)
- KamiAIO is now a real Windows app (Godot): no more web pages or browser plugin.
- BandLab opens in your own Chrome / Edge / Cốc Cốc with a separate KamiAIO profile; KamiAIO connects to it directly.
- Karaoke rebuilt: word-by-word colour, Theora video background, pinned always-on-top window, tap timing, Send to BandLab.
- Setup installer (KamiAIO-Setup.exe) with Desktop + Start menu shortcuts; uninstall keeps your Documents/KamiAIO files.
- Includes ffmpeg (LGPL) for audio / video conversion.

## 0.2.0 — Connector (2026-12-11)
- BandLab plugin (Chrome / Edge / Cốc Cốc): karaoke follows BandLab Studio's playhead, play / pause from KamiAIO, and Send to BandLab puts the song's WAV into your project as a new track.
- Plugin popup shows the connection and lets you set the KamiAIO port.
- Settings: BandLab plugin status, install steps and a button to open the plugin folder.
- Official KamiAIO logo in the top bar, sign-in and setup screens, favicon and app icon.

## 0.1.0 — Foundation (2026-12-11)
- Host server: accounts (email / username / password + 6-digit PIN), module catalog and packages, SePay payments (HMAC or API key webhook).
- Local app (KamiAIO.exe): serves the UI, per-module file folders, ffmpeg audio extraction, WebSocket hub for time sources, built-in test host.
- App UI from FullAsset with sounds: first-run setup, sign in / register / PIN, home, module store, settings.
- Language files (English) with a folder for your own translations.
- Karaoke module: LRC / SRT / TXT lyrics, tap timing (line or word), MP4 → WAV + MP3, video background, pinned always-on-top window.
