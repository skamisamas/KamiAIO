// Kiểm ranh giới lớp (import nào được phép). Chạy: bun tools/check-boundaries.ts
//   src/shared      thuần: không import lớp nào khác
//   src/core        → shared
//   src/app         → shared, core
//   src/features/X  → shared, core, app (không import feature khác)
//   src/main.ts     → mọi thứ trong src
//   modules/<id>    → src/shared + file của chính nó (giao tiếp app qua KamiSDK)
//   server          → src/shared + server
//   agent           → src/shared + server (host thử chạy kèm) + agent
//   extension       → src/shared + extension (plugin trình duyệt, không đụng app)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = join(import.meta.dir, '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    if (f === 'node_modules' || f === 'dist') continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.ts$/.test(f)) out.push(p);
  }
  return out;
}

function layerOf(rel: string): string {
  if (rel.startsWith('src/shared/')) return 'shared';
  if (rel.startsWith('src/core/')) return 'core';
  if (rel.startsWith('src/app/')) return 'app';
  const f = rel.match(/^src\/features\/([^/]+)\//);
  if (f) return `feature:${f[1]}`;
  if (rel === 'src/main.ts') return 'main';
  const m = rel.match(/^modules\/([^/]+)\//);
  if (m) return `module:${m[1]}`;
  if (rel.startsWith('server/')) return 'server';
  if (rel.startsWith('agent/')) return 'agent';
  if (rel.startsWith('extension/')) return 'extension';
  if (rel.startsWith('tools/')) return 'tools';
  if (rel.startsWith('tests/')) return 'tests';
  return 'other';
}

function allowed(from: string, to: string): boolean {
  if (from === to || to === 'shared') return true;
  if (from === 'tools' || from === 'tests' || from === 'main') return true;
  if (from === 'shared') return false;
  if (from === 'core') return false;
  if (from === 'app') return to === 'core';
  if (from.startsWith('feature:')) return to === 'core' || to === 'app';
  if (from.startsWith('module:')) return false;
  if (from === 'server') return false;
  if (from === 'agent') return to === 'server';
  if (from === 'extension') return false;
  return true;
}

export function checkBoundaries(): string[] {
  const bad: string[] = [];
  for (const file of [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'modules')), ...walk(join(ROOT, 'server')), ...walk(join(ROOT, 'agent')), ...walk(join(ROOT, 'extension'))]) {
    const rel = relative(ROOT, file).split('\\').join('/');
    const from = layerOf(rel);
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      const spec = m[1] ?? m[2]!;
      if (!spec.startsWith('.')) continue;
      const target = relative(ROOT, resolve(dirname(file), spec)).split('\\').join('/');
      const to = layerOf(target);
      if (!allowed(from, to)) bad.push(`${rel} (${from}) → ${spec} (${to})`);
    }
    if (from === 'shared' && /\b(document|window|localStorage)\./.test(src)) bad.push(`${rel}: shared code touches the DOM`);
  }
  return bad;
}

if (import.meta.main) {
  const bad = checkBoundaries();
  console.log(bad.length ? `BOUNDARY FAIL (${bad.length}):\n  ${bad.join('\n  ')}` : 'boundaries ok');
  process.exit(bad.length ? 1 : 0);
}
