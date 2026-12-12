// Khởi động máy chủ thật từ gói deploy (PikaMC / Pterodactyl, Node). server.mjs gọi boot().
// - Thư mục gốc = nơi đặt server.mjs (/home/container trên Pterodactyl). config.txt và data/ nằm ở đó, deploy không đụng tới.
// - Lần đầu chưa có config.txt: chép từ config.example.txt và sinh admin_key ngẫu nhiên (ghi thẳng vào config.txt).
// - Cổng: biến SERVER_PORT (Pterodactyl) > port trong config.txt. Luôn nghe 0.0.0.0.
// - Lệnh: --backup (sao lưu rồi thoát), --restore <file> (khôi phục rồi thoát), --check (in tình trạng rồi thoát).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { VERSION } from '../src/shared/app-version.ts';
import { cfgStr, parseConfig, setConfigLine } from '../src/shared/configtxt.ts';
import { compareVersions, isValidModuleId, isValidVersion } from '../src/shared/version.ts';
import { adminEnabled, MIN_ADMIN_KEY } from './admin.ts';
import { listBackups, makeBackup, restoreBackup, scheduleBackups } from './backup.ts';
import { joinReleaseParts } from './release.ts';
import { loadServerConfig } from './config.ts';
import { randomToken } from './http.ts';
import { createApp, startServer } from './index.ts';
import { SQL_ENGINE } from './sql.ts';

export interface BootOptions {
  root: string;
  argv: string[];
  env?: Record<string, string | undefined>;
}

/** Tạo config.txt lần đầu. Trả về true nếu vừa tạo. Không bao giờ in khoá ra màn hình. */
export function ensureConfig(root: string): boolean {
  const file = join(root, 'config.txt');
  if (existsSync(file)) {
    // thiếu admin_key (config cũ) → sinh thêm, chỉ thêm đúng một dòng
    const text = readFileSync(file, 'utf8');
    // đọc bằng parseConfig: regex `\s*` sau "=" sẽ vượt xuống dòng sau khi `admin_key =` để trống
    if (cfgStr(parseConfig(text), 'admin_key', '').length < MIN_ADMIN_KEY) {
      writeFileSync(file, setConfigLine(text, 'admin_key', randomToken(24)));
      console.log('[host] admin_key was missing: a new one was written to config.txt (open it in the file manager).');
    }
    return false;
  }
  const example = join(root, 'config.example.txt');
  if (!existsSync(example)) throw new Error('config.example.txt is missing next to server.mjs');
  copyFileSync(example, file);
  let text = readFileSync(file, 'utf8');
  text = setConfigLine(text, 'admin_key', randomToken(24));
  text = setConfigLine(text, 'data_dir', 'data');
  writeFileSync(file, text);
  console.log('[host] first start: created config.txt with a random admin_key. Open config.txt in the file manager,');
  console.log('[host] set public_url (your https:// domain), SePay keys and prices, then restart the server.');
  return true;
}

/** Đăng các gói module đi kèm (packages/*.kpkg.json) nếu máy chủ chưa có bản đó. Trả về danh sách vừa đăng. */
export function publishBundled(root: string, dataDir: string): string[] {
  const dir = join(root, 'packages');
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const m = f.match(/^([a-z][a-z0-9-]{1,31})-(\d+\.\d+\.\d+)\.kpkg\.json$/);
    if (!m || !isValidModuleId(m[1]) || !isValidVersion(m[2])) continue;
    const dst = join(dataDir, 'modules', m[1]!);
    const target = join(dst, `${m[2]}.kpkg.json`);
    if (existsSync(target)) continue;
    mkdirSync(dst, { recursive: true });
    copyFileSync(join(dir, f), target);
    out.push(`${m[1]} ${m[2]}`);
  }
  return out.sort((a, b) => compareVersions(a.split(' ')[1]!, b.split(' ')[1]!));
}

export async function boot(opts: BootOptions): Promise<{ stop(): void; port: number } | null> {
  const env = opts.env ?? process.env;
  ensureConfig(opts.root);
  const overrides: Record<string, string> = {};
  const envPort = env.SERVER_PORT ?? env.PORT;
  if (envPort && /^\d+$/.test(envPort)) overrides.port = envPort;
  const cfg = loadServerConfig(join(opts.root, 'config.txt'), overrides);
  const app = createApp(cfg);
  const arg = (name: string) => {
    const i = opts.argv.indexOf(name);
    return i >= 0 ? (opts.argv[i + 1] ?? '') : null;
  };

  if (opts.argv.includes('--backup')) {
    const b = makeBackup(app);
    console.log(`[host] backup written: data/backups/${b.name} (${b.size} bytes)`);
    app.db.close();
    return null;
  }
  const restore = arg('--restore');
  if (restore !== null) {
    const r = restoreBackup(app, restore.replace(/^.*[\\/]/, ''));
    if (r.ok) console.log(`[host] restored ${restore}. The state before was saved as ${r.before}.`);
    else console.error(`[host] restore failed: ${r.error}. Backups: ${listBackups(app).map((b) => b.name).join(', ') || 'none'}`);
    app.db.close();
    if (!r.ok) process.exitCode = 1;
    return null;
  }
  if (opts.argv.includes('--check')) {
    console.log(JSON.stringify({ version: VERSION, sqlite: SQL_ENGINE, port: cfg.port, publicUrl: cfg.publicUrl, admin: adminEnabled(app), backups: listBackups(app).length }));
    app.db.close();
    return null;
  }

  for (const p of publishBundled(opts.root, cfg.dataDir)) console.log(`[host] published module ${p}`);
  if (!cfg.publicUrl.startsWith('https://')) console.warn('[host] public_url is not https:// — apps only trust a server over HTTPS (set it in config.txt).');
  if (cfg.trustProxy === 'no') console.warn('[host] behind Cloudflare or nginx? set trust_proxy = cloudflare (or yes + trusted_proxies) so limits see real user IPs.');
  if (!adminEnabled(app)) console.warn(`[host] admin page is off (admin_key shorter than ${MIN_ADMIN_KEY} characters).`);

  await joinReleaseParts(app).catch((e) => console.warn('[host] release parts', e));
  const stopBackups = scheduleBackups(app);
  const srv = await startServer(app, cfg.port, '0.0.0.0');
  console.log(`[host] KamiAIO host ${VERSION} listening on 0.0.0.0:${srv.port} (sqlite ${SQL_ENGINE}, public ${cfg.publicUrl})`);

  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    stopBackups();
    srv.stop();
    try {
      app.db.close();
    } catch {
      /* đã đóng */
    }
    console.log('[host] stopped');
  };
  // Pterodactyl dừng bằng lệnh "stop" gõ vào console hoặc tín hiệu
  if (process.stdin && !process.stdin.isTTY) {
    createInterface({ input: process.stdin }).on('line', (l) => {
      const cmd = l.trim().toLowerCase();
      if (cmd === 'stop' || cmd === 'exit') {
        stop();
        process.exit(0);
      } else if (cmd === 'backup') {
        const b = makeBackup(app);
        console.log(`[host] backup written: ${b.name}`);
      } else if (cmd) console.log('[host] commands: stop, backup');
    });
  }
  for (const sig of ['SIGINT', 'SIGTERM'] as const)
    process.once(sig, () => {
      stop();
      process.exit(0);
    });
  return { stop, port: srv.port };
}
