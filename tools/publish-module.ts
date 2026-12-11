// Đăng một module lên host thật: chép gói dist/KamiAIO/packages/<id>-<ver>.kpkg.json vào <data_dir>/modules/<id>/<ver>.kpkg.json.
// Chạy trên máy chủ (sau khi build): bun tools/publish-module.ts <id> <data_dir>
// Giá bán đặt trong server/config.txt: module.<id>.price = 49000 (để trống / 0 = miễn phí).
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isValidModuleId } from '../src/shared/version.ts';

const [id, dataDir] = process.argv.slice(2);
if (!id || !isValidModuleId(id) || !dataDir) {
  console.error('usage: bun tools/publish-module.ts <id> <data_dir>');
  process.exit(1);
}
const pkgDir = join(import.meta.dir, '..', 'dist', 'KamiAIO', 'packages');
const files = existsSync(pkgDir) ? readdirSync(pkgDir).filter((f) => f.startsWith(`${id}-`) && f.endsWith('.kpkg.json')) : [];
if (!files.length) {
  console.error(`no package for "${id}" — run bun tools/build.ts first`);
  process.exit(1);
}
for (const f of files) {
  const ver = f.slice(id.length + 1, -'.kpkg.json'.length);
  const dst = join(resolve(dataDir), 'modules', id);
  mkdirSync(dst, { recursive: true });
  copyFileSync(join(pkgDir, f), join(dst, `${ver}.kpkg.json`));
  console.log(`published ${id} ${ver} → ${dst}`);
}
