KamiAIO host — deploy package for PikaMC / Pterodactyl (Node.js egg)
=====================================================================

Files
  server.mjs          entry point (Startup tab: MAIN_FILE / "JS file" = server.mjs)
  kamiaio-core.mjs    the server code (one file, no npm install)
  server.mjs          the whole server in one file (no npm install needed)
  config.example.txt  every setting with comments
  packages/           module packages, published automatically on start
  README.txt          this file

NOT in this package (on purpose): config.txt and data/. They live only on your server.
Uploading a new version = replace server.mjs, kamiaio-core.mjs, config.example.txt, packages/ and README.txt.
Never delete config.txt or the data/ folder.

First start
  1. Upload and unzip into /home/container. Choose Node 22 or 24 in the Startup tab.
  2. Start the server once. It creates config.txt (with a random admin_key) and data/.
  3. Open config.txt in the File Manager:
       public_url   = https://your-domain   (the address apps connect to; must be https)
       trust_proxy  = cloudflare            (when the domain goes through Cloudflare)
       sepay_* , module.<id>.price, admin_users, announcement ...
  4. Restart. The console prints the port (Pterodactyl's SERVER_PORT) and warnings if something is missing.

HTTPS with Cloudflare
  - Point the domain (A record) to the node's IP, proxied (orange cloud).
  - Cloudflare -> SSL/TLS: "Flexible" if the port only speaks http, or use an Origin Rule to send traffic
    to the allocated port. Apps refuse a server that is not https.
  - Set trust_proxy = cloudflare in config.txt.

Admin page
  https://your-domain/admin  -> type the admin_key from config.txt. Stats, users (grant / revoke modules),
  orders, backups (backup now / restore), announcement. 5 wrong keys = blocked for 10 minutes.

Backups
  Automatic every backup_hours (default 6), keeps backup_keep (default 28) in data/backups/.
  Console commands while running: "backup", "stop".
  Restore (server stopped): node server.mjs --restore kamiaio-YYYYMMDD-HHMMSS.db
  The current database is backed up first, so a restore can be undone.

App updates
  Upload KamiAIO-Setup-<version>.exe to data/releases/ (optional notes in data/releases/<version>.txt).
  Apps see it at /api/app/latest, download from /download/<file>, check the SHA-256 and ask the user before installing.

Privacy / terms pages: /privacy and /terms (English and Vietnamese, ?lang=vi). Draft text: read it before selling.
