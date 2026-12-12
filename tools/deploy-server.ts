// Gói máy chủ cho PikaMC / Pterodactyl (egg Node.js) → release/kamiaio-server-<ver>.zip
//   server.mjs (lối vào, MAIN_FILE của egg), kamiaio-core.mjs (bun build --target=node, một file), config.example.txt, packages/*.kpkg.json, README.txt,
//   site/ (css, font, ảnh của trang web — chữ đã nằm trong kamiaio-core.mjs), CAP-NHAT.txt (trang /changelog)
// KHÔNG có config.txt, data/ — tự dừng nếu thấy. Chạy: bun tools/deploy-server.ts
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { VERSION } from '../src/shared/app-version.ts';

const ROOT = join(import.meta.dir, '..');
const STAGE = join(ROOT, 'dist', 'server');
const RELEASE = join(ROOT, 'release');

function sh(cmd: string[], what: string, cwd = ROOT): void {
  const p = Bun.spawnSync(cmd, { cwd, stdout: 'inherit', stderr: 'inherit' });
  if (p.exitCode !== 0) throw new Error(`${what} failed (${cmd[0]} exit ${p.exitCode})`);
}

function walk(dir: string, base = dir, out: string[] = []): string[] {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, f.name);
    if (f.isDirectory()) walk(p, base, out);
    else out.push(relative(base, p).split('\\').join('/'));
  }
  return out;
}

/** Tên file bị cấm trong gói deploy (bí mật / dữ liệu của máy chủ). */
export function forbiddenInDeploy(path: string): boolean {
  return /(^|\/)config\.txt$/i.test(path) || /(^|\/)(data|\.dev-data)(\/|$)/.test(path) || /\.(env|db|db-wal|db-shm|pfx|p12|key|pem)$/i.test(path) || /bandlab-dump/i.test(path);
}

export function deployServer(): string {
  // gói module mới nhất (bun tools/build.ts không cờ: nhanh, không build exe)
  sh(['bun', join(ROOT, 'tools', 'build.ts')], 'module packages');
  rmSync(STAGE, { recursive: true, force: true });
  mkdirSync(join(STAGE, 'packages'), { recursive: true });
  sh(['bun', 'build', join(ROOT, 'server', 'main.ts'), '--target=node', '--format=esm', `--outfile=${join(STAGE, 'kamiaio-core.mjs')}`], 'server bundle');
  cpSync(join(ROOT, 'server', 'deploy', 'server.mjs'), join(STAGE, 'server.mjs'));
  cpSync(join(ROOT, 'server', 'deploy', 'README.txt'), join(STAGE, 'README.txt'));
  cpSync(join(ROOT, 'server', 'config.example.txt'), join(STAGE, 'config.example.txt'));
  cpSync(join(ROOT, 'CAP-NHAT.txt'), join(STAGE, 'CAP-NHAT.txt'));
  // trang web: chỉ file tĩnh (chữ en / vi đã được gói vào kamiaio-core.mjs)
  cpSync(join(ROOT, 'server', 'site'), join(STAGE, 'site'), { recursive: true, filter: (src) => !/[\\/]lang([\\/]|$)/.test(src.slice(join(ROOT, 'server', 'site').length)) });
  const pk = join(ROOT, 'dist', 'KamiAIO', 'packages');
  for (const f of readdirSync(pk)) if (f.endsWith('.kpkg.json')) cpSync(join(pk, f), join(STAGE, 'packages', f));
  for (const f of walk(STAGE)) if (forbiddenInDeploy(f)) throw new Error(`refusing to package ${f}`);
  mkdirSync(RELEASE, { recursive: true });
  const zip = join(RELEASE, `kamiaio-server-${VERSION}.zip`);
  rmSync(zip, { force: true });
  sh(['zip', '-q', '-r', '-X', zip, '.'], 'zip', STAGE);
  // kiểm lại chính file zip
  const list = Bun.spawnSync(['unzip', '-Z1', zip]).stdout.toString().split('\n').filter(Boolean);
  for (const f of list) if (forbiddenInDeploy(f)) throw new Error(`zip contains ${f}`);
  for (const need of ['server.mjs', 'kamiaio-core.mjs', 'CAP-NHAT.txt', 'site/site.css', 'site/img/logo-wide.png']) if (!list.includes(need)) throw new Error(`zip is missing ${need}`);
  console.log(`deploy ok → ${relative(ROOT, zip)} (${Math.round(statSync(zip).size / 1024)} KB, ${list.length} files)`);
  return zip;
}

if (import.meta.main) {
  if (!existsSync(join(ROOT, 'server', 'deploy', 'server.mjs'))) throw new Error('server/deploy/server.mjs missing');
  deployServer();
}
