// Kiểm app Godot: (1) chạy app không giao diện vài trăm khung hình → không được có lỗi script,
// (2) biên dịch mọi script module, (3) test đơn vị GDScript (tests/godot/unit.gd).
// Cần godot 4.8 trong PATH hoặc $GODOT. Chạy: bun tools/check-godot.ts
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const GODOT = process.env.GODOT ?? 'godot';
const BAD = /SCRIPT ERROR|Parse Error|Failed to load script|Compile Error|Invalid call|Invalid access|Nonexistent function/;

function run(args: string[], env: Record<string, string> = {}): { code: number; out: string } {
  const r = Bun.spawnSync([GODOT, '--headless', '--path', join(ROOT, 'app'), ...args], { env: { ...process.env, ...env }, stdout: 'pipe', stderr: 'pipe' });
  return { code: r.exitCode ?? 1, out: `${r.stdout.toString()}\n${r.stderr.toString()}` };
}

export function checkGodot(): string[] {
  const bad: string[] = [];
  run(['--import']);
  const app = run(['--quit-after', '240'], { KAMI_AGENT_URL: 'http://127.0.0.1:9/' });
  for (const l of app.out.split('\n')) if (BAD.test(l)) bad.push(`app: ${l.trim()}`);
  const mods = run(['--script', '../tests/godot/load_modules.gd']);
  if (mods.code !== 0) bad.push(...mods.out.split('\n').filter((l) => l.startsWith('FAIL') || BAD.test(l)).map((l) => `modules: ${l.trim()}`));
  const unit = run(['--script', '../tests/godot/unit.gd']);
  if (unit.code !== 0) bad.push(...unit.out.split('\n').filter((l) => /FAIL|got|want|ERROR/.test(l)).map((l) => `unit: ${l.trim()}`));
  else console.log(unit.out.split('\n').find((l) => l.includes('checks')) ?? '');
  return bad;
}

if (import.meta.main) {
  const bad = checkGodot();
  console.log(bad.length ? `GODOT FAIL (${bad.length}):\n  ${bad.join('\n  ')}` : 'godot ok');
  process.exit(bad.length ? 1 : 0);
}
