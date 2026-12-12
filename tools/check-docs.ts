// Kiểm tài liệu bắt buộc có mặt và không còn chỗ trống. Chạy: bun tools/check-docs.ts
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { VERSION } from '../src/shared/app-version.ts';

const ROOT = join(import.meta.dir, '..');
const REQUIRED = [
  'CLAUDE.md', 'HANDOFF.md', 'STRUCTURE.md', 'README.md', 'CHANGELOG.md', `PLAN-${VERSION}.md`,
  'server/README.md', 'server/deploy/README.txt', 'agent/README.md', 'src/README.md', 'modules/README.md', 'tools/README.md', 'tests/README.md', 'lang/README.md',
  'docs/README.md', 'app/README.md', 'app/core/README.md', 'app/runtime/README.md', 'app/features/README.md', 'app/shared/README.md',
];
export function checkDocs(): string[] {
  const bad: string[] = [];
  for (const f of REQUIRED) {
    const p = join(ROOT, f);
    if (!existsSync(p)) {
      bad.push(`missing ${f}`);
      continue;
    }
    const s = readFileSync(p, 'utf8');
    if (s.trim().length < 40) bad.push(`${f} is almost empty`);
    if (/-AI Write here-|TODO: write/i.test(s)) bad.push(`${f} still has a placeholder`);
  }
  const claude = existsSync(join(ROOT, 'CLAUDE.md')) ? readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8') : '';
  if (claude && !claude.includes('Trạng thái hiện tại')) bad.push('CLAUDE.md has no "Trạng thái hiện tại" section');
  if (claude && !claude.includes(VERSION)) bad.push(`CLAUDE.md does not mention version ${VERSION}`);
  const handoff = existsSync(join(ROOT, 'HANDOFF.md')) ? readFileSync(join(ROOT, 'HANDOFF.md'), 'utf8') : '';
  if (handoff && !/^## 0\./m.test(handoff)) bad.push('HANDOFF.md has no section "## 0."');
  return bad;
}
if (import.meta.main) {
  const bad = checkDocs();
  console.log(bad.length ? `DOCS FAIL (${bad.length}):\n  ${bad.join('\n  ')}` : 'docs ok');
  process.exit(bad.length ? 1 : 0);
}
