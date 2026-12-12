// KamiAIO host — điểm chạy cho PikaMC / Pterodactyl (egg Node.js). Không cần `npm install`.
// Chạy: node start.js            (máy chủ; cổng = SERVER_PORT của Pterodactyl hoặc port trong config.txt)
//       node start.js --backup   (sao lưu DB rồi thoát)
//       node start.js --restore kamiaio-20261212-030000.db
//       node start.js --check
// Cần Node 22.5 trở lên (Node 22 LTS hoặc 24 — chọn ở tab Startup của Pterodactyl).
'use strict';
const { spawn } = require('node:child_process');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 5)) {
  console.error(`[host] Node ${process.versions.node} is too old. Choose Node 22 or 24 in the server's Startup tab.`);
  process.exit(1);
}

// ẩn cảnh báo "SQLite is an experimental feature" (chỉ cảnh báo đó)
const emit = process.emitWarning;
process.emitWarning = (w, ...rest) => (String(w).includes('SQLite') ? undefined : emit.call(process, w, ...rest));

let hasSqlite = true;
try {
  require('node:sqlite');
} catch {
  hasSqlite = false;
}

if (!hasSqlite && !process.execArgv.includes('--experimental-sqlite')) {
  // Node 22.5–22.12: node:sqlite cần cờ → chạy lại chính file này với cờ đó
  const child = spawn(process.execPath, ['--experimental-sqlite', '--no-warnings', __filename, ...process.argv.slice(2)], { stdio: 'inherit' });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
  child.on('exit', (code, sig) => process.exit(code ?? (sig ? 1 : 0)));
} else {
  import(pathToFileURL(path.join(__dirname, 'server.mjs')).href)
    .then((m) => m.boot({ root: __dirname, argv: process.argv.slice(2) }))
    .catch((e) => {
      console.error('[host] failed to start:', e && e.stack ? e.stack : e);
      process.exit(1);
    });
}
