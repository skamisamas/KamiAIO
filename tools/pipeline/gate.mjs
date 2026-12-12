// Cổng kiểm trước khi commit / bàn giao. Chạy: node tools/pipeline/gate.mjs g0
//   g0 = typecheck + ranh giới lớp + i18n + tài liệu + unit test (Bun) + app Godot (script, module, unit GDScript) + build
//   g1 = g0 + e2e (app Godot dưới xvfb, toolbox 0.5.0, comfort 0.6.0 (en + vi), live 0.7.0 (cập nhật, quyền riêng tư, máy chủ Node, trang admin), membership 0.8.0 (gói, dùng thử, chống lạm dụng, en + vi), trang web 0.8.1 (Playwright, tắt JS, 1366 / 360, en + vi), BandLab giả lập, app + BandLab xếp cửa sổ thật; ảnh vào tests/e2e/out)
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const level = process.argv[2] ?? 'g0';
const steps = [
  ['typecheck', 'bunx', ['tsc', '-p', '.']],
  ['boundaries', 'bun', ['tools/check-boundaries.ts']],
  ['i18n', 'bun', ['tools/check-i18n.ts']],
  ['docs', 'bun', ['tools/check-docs.ts']],
  ['unit tests', 'bun', ['test', 'tests/unit']],
  ['godot', 'bun', ['tools/check-godot.ts']],
  ['build', 'bun', ['tools/build.ts']],
];
const XVFB = ['-a', '-s', '-screen 0 1366x800x24', 'bun'];
if (level === 'g1') {
  steps.push(
    ['e2e app', 'bun', ['tests/e2e/run.ts']],
    ['e2e toolbox', 'bun', ['tests/e2e/toolbox.ts']],
    ['e2e comfort', 'bun', ['tests/e2e/comfort.ts']],
    ['e2e live', 'bun', ['tests/e2e/live.ts']],
    ['e2e server (node)', 'bun', ['tests/e2e/server-node.ts']],
    ['e2e admin', 'bun', ['tests/e2e/admin.ts']],
    ['e2e membership', 'bun', ['tests/e2e/membership.ts']],
    ['e2e web', 'bun', ['tests/e2e/web.ts']],
    ['e2e bandlab', 'xvfb-run', [...XVFB, 'tests/e2e/bandlab.ts']],
    ['e2e studio', 'xvfb-run', [...XVFB, 'tests/e2e/studio.ts']],
  );
}

let failed = 0;
for (const [name, cmd, args] of steps) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' });
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(11)} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (!ok) console.log(((r.stdout ?? '') + (r.stderr ?? '')).trim().split('\n').slice(-25).join('\n'));
}
console.log(failed ? `gate ${level}: ${failed} step(s) failed` : `gate ${level}: all green`);
process.exit(failed ? 1 : 0);
