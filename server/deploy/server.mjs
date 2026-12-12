// KamiAIO host — file chạy cho PikaMC / Pterodactyl (egg Node.js, biến MAIN_FILE = server.mjs). Không cần `npm install`.
// Chạy: node server.mjs            (máy chủ; cổng = SERVER_PORT của Pterodactyl hoặc port trong config.txt)
//       node server.mjs --backup   (sao lưu DB rồi thoát)
//       node server.mjs --restore kamiaio-20261212-030000.db
//       node server.mjs --check
// Cần Node 22.5 trở lên (Node 22 LTS hoặc 24). Mã máy chủ nằm trong kamiaio-core.mjs (một file, bun build).
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 5)) {
  console.error(`[host] Node ${process.versions.node} is too old. Choose Node 22 or 24 in the server's Startup tab.`);
  process.exit(1);
}

// ẩn cảnh báo "SQLite is an experimental feature" (chỉ cảnh báo đó) — đặt trước khi nạp node:sqlite
const emit = process.emitWarning;
process.emitWarning = (w, ...rest) => (String(w).includes('SQLite') ? undefined : emit.call(process, w, ...rest));

let hasSqlite = true;
try {
  await import('node:sqlite');
} catch {
  hasSqlite = false;
}

if (!hasSqlite && !process.execArgv.includes('--experimental-sqlite')) {
  // Node 22.5–22.12: node:sqlite cần cờ → chạy lại chính file này với cờ đó
  const child = spawn(process.execPath, ['--experimental-sqlite', '--no-warnings', fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: 'inherit' });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
  child.on('exit', (code, sig) => process.exit(code ?? (sig ? 1 : 0)));
} else {
  try {
    const m = await import(pathToFileURL(join(here, 'kamiaio-core.mjs')).href);
    await m.boot({ root: here, argv: process.argv.slice(2) });
  } catch (e) {
    console.error('[host] failed to start:', e && e.stack ? e.stack : e);
    process.exit(1);
  }
}
