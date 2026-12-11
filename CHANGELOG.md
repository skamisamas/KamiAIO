# Changelog

## 0.4.0 — Studio Link (2026-12-11)
- BandLab opens as its own app window (no tabs or address bar). You can turn this off in Settings.
- Layout menu: BandLab left / right / top next to KamiAIO, BandLab full screen with a small floating bar, or two screens. Shortcuts Ctrl+Alt+1…5 (Ctrl+Alt+0 = free). KamiAIO remembers your layout and arranges the windows when BandLab opens.
- Floating bar (always on top): play / pause BandLab, the karaoke line, Send the song, back to split view.
- KamiAIO Dock inside BandLab Studio: the line being sung and the next one, Send the song's WAV at the playhead, Open KamiAIO. Drag it, fold it, or turn it off in Settings.
- KamiAIO tells you when BandLab changes its page and sync may stop working.
- The app fits narrow windows: icon-only menu, shorter top bar.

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
