# Changelog

## 0.8.3 — Auto-update (2026-12-12)
- The app updates itself again while the server uses a plain http address: the installer is checked against a SHA-256 list published over HTTPS, so nobody on the network can swap it.
- BandLab sign-in with Google works (separate sign-in window; switches by itself when Google says "Couldn't sign you in").
## 0.8.2 — Support (2026-12-12)
- New Support page on the website: send a message about payments, your account, a bug or anything else; signed-in users see their messages and our replies there. Works even if your account or network is blocked.
- Settings → Contact support opens that page.
- Fixed: the website could time out (504) behind the owner's nginx; replies now always carry their length, like the old server.
- BandLab sign-in with Google works: Settings → Sign in to BandLab opens a normal browser window (Google refuses sign-in in a remote-controlled browser); close it after signing in and BandLab reopens signed in. KamiAIO switches to that window by itself when Google shows "Couldn't sign you in".
- The owner can build the app for a plain-http server address (`--host=http://…`): only that exact address is trusted; app updates still need https.
- Refunds within 7 days and replies within 48 hours are now written in the terms; privacy says support messages are kept for 1 year.
## 0.8.1 — Home (2026-12-12)
- KamiAIO website on the server: home page with screenshots, tools, plans, system requirements and questions; download page with SHA-256 and a SmartScreen guide; What's new; sign up, log in and My account (plan, bought tools, change password).
- Works without JavaScript, on phones (360 px) and PCs, in English and Vietnamese.
- Safe web sign-in: HttpOnly cookie, form protection against other sites, errors that never reveal whether an account exists; changing the password logs out everywhere.
- Fixed: on the Node server only the first cookie of a reply reached the browser.
## 0.8.0 — Membership (2026-12-12)
- BandLab plan: one plan opens every BandLab tool in the Store. 7-day free trial (once per account and per computer), then prepaid 1 / 3 / 6 months by bank transfer (20.000đ / 51.000đ / 90.000đ by default, price per month and savings shown). Nothing renews or charges by itself; renewing early adds time on top.
- When a plan ends only the tools lock — songs, notes and settings are kept. Reminders 3 days and 1 day before (toast + Settings), a Renew button on Home.
- New "My plan" page and a plan card in Settings; Store shows "In the BandLab plan" badges and Pro / Ultra / KamiApp as "Coming soon".
- Anti-abuse: limits on accounts per IP, suspicious-IP list (or IP block + temporary account lock when the owner turns it on), IP whitelist; admin page can block / unblock IPs, ban / unban, grant or extend plans and reset trials.
- Optional email verification by SMTP before the trial.
- Store shows translated names for modules you have not installed yet; installing a module loads its text right away.
- Fixed: installing a module from the Store could fail ("Buffer.from … Object").
- Privacy & terms rewritten for plans (still a draft for the owner to review).

## 0.7.0 — Live (2026-12-12)
- Server runs on Node 22.5+ for PikaMC / Pterodactyl: start.js, listens on 0.0.0.0:$SERVER_PORT, deploy zip has no config.txt or data/ (bun tools/deploy-server.ts)
- First start writes config.txt with a random admin_key (never printed); trust_proxy for Cloudflare so client IPs cannot be faked
- Automatic SQLite backups (every 6 h, keep 28) and safe restore from the console, CLI or admin page
- Admin page /admin: stats, users, grant / revoke modules, orders, backups, announcement (edits only that config line)
- App self-update: new-version toast on start, Settings → Updates, agent downloads over https and checks SHA-256, installs only after you confirm, then reopens
- KamiAIO only talks to https servers (or this computer); an insecure server address is refused with a clear message
- Signing with the owner's key when KAMI_SIGN_PFX is set; otherwise the build says UNSIGNED
- Privacy & terms (draft) in Settings and at /privacy, /terms (English + Vietnamese)

## 0.6.0 — Comfort (2026-12-12)
- Vietnamese for the app and every module; the first-run setup picks your computer's language.
- First-run tour, Ctrl+K to find any page or command (works without accents), F1 shows every shortcut.
- Drop files on the window (or open KamiAIO with them) and choose which tool opens them.
- Display size 100–200 % (Ctrl+= / Ctrl+-), window position and size remembered, clearer small text.
- Only one KamiAIO runs at a time; close to the tray; optional start with Windows.
- Karaoke: undo / redo (Ctrl+Z / Ctrl+Y) and the last 10 backups of every song.
- Friendlier errors with an Open logs folder button; logs rotate and never contain passwords, PINs or keys.
- Settings: export / import, disk usage and temp-file cleanup.
- Narrow window (1/3 of the screen): no more sideways scrolling.

## 0.5.0 — Toolbox (2026-12-12)
- Six new modules in the Store: Audio Tools, Tempo & Key, Sample Library, Lyrics Pad, Reference A/B, Project Notes (free by default; the price comes from the server).
- Audio Tools: convert mp3 / wav / flac / ogg, trim silence or cut start and end, normalize to −14 LUFS, measure LUFS / True Peak with plain-language advice.
- Tempo & Key: tap tempo, BPM and key of any file, a metronome that clicks in time with BandLab's playhead.
- Sample Library: tags, search, preview, BPM / key detection, Send to BandLab at the playhead; your search shows in the KamiAIO Dock.
- Lyrics Pad: sections, chords above the words, syllables per line, transpose, one-click send to Karaoke.
- Reference A/B: your mix vs a reference, loudness-matched, instant A/B switching.
- Project Notes: notes and to-dos that follow the BandLab project you have open.
- Karaoke: simple vocal removal (limited quality, clearly labelled), MP4 karaoke video export with the pixel font, green-screen Stream window for OBS.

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
