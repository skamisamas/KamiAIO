// Nâng phiên bản ở 3 chỗ cùng lúc: package.json, src/shared/app-version.ts, CHANGELOG.md (+ CAP-NHAT.txt cho chủ).
// Chỉ phiên chính được chạy. Chạy: bun tools/bump.ts <x.y.z> "<Tên bản>" "<ghi chú 1>" "<ghi chú 2>" ...
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareVersions, isValidVersion } from '../src/shared/version.ts';
import { VERSION } from '../src/shared/app-version.ts';

const ROOT = join(import.meta.dir, '..');
const [ver, name = '', ...notes] = process.argv.slice(2);
if (!ver || !isValidVersion(ver)) {
  console.error('usage: bun tools/bump.ts <x.y.z> "<name>" "<note>"...');
  process.exit(1);
}
if (compareVersions(ver, VERSION) < 0) {
  console.error(`version ${ver} is lower than current ${VERSION}`);
  process.exit(1);
}
const pkgFile = join(ROOT, 'package.json');
const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
pkg.version = ver;
writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
writeFileSync(
  join(ROOT, 'src', 'shared', 'app-version.ts'),
  `// Do tools/bump.ts cập nhật. Không sửa tay.\nexport const VERSION = '${ver}';\nexport const VERSION_NAME = ${JSON.stringify(name)};\n`,
);
const date = new Date().toISOString().slice(0, 10);
const entry = `## ${ver} — ${name} (${date})\n${notes.map((n) => `- ${n}`).join('\n')}\n\n`;
for (const [file, head] of [['CHANGELOG.md', '# Changelog\n\n'], ['CAP-NHAT.txt', 'KamiAIO — những gì mới\r\n\r\n']] as const) {
  const p = join(ROOT, file);
  const old = existsSync(p) ? readFileSync(p, 'utf8').replace(head, '') : '';
  if (old.includes(`## ${ver} `)) continue;
  writeFileSync(p, head + (file.endsWith('.txt') ? entry.replace(/\n/g, '\r\n') : entry) + old);
}
console.log(`bumped to ${ver} "${name}"`);
