// Kiểm ranh giới lớp. Chạy: bun tools/check-boundaries.ts
// TypeScript (import):
//   src/shared      thuần: không import lớp nào khác, không DOM
//   server          → src/shared + server
//   agent           → src/shared + server (host thử chạy kèm) + agent
//   lang/*.json     dữ liệu chữ thuần: lớp nào cũng được đọc (máy chủ lấy văn bản điều khoản từ đây)
// GDScript (app Godot, preload / load / extends "res://…" và tên autoload):
//   app/shared      thuần: không preload lớp khác, không dùng autoload
//   app/core        → shared; chỉ dùng autoload của core (Prefs, I18n, Sfx, Ui)
//   app/runtime     → shared, core
//   app/features/X  → shared, core, runtime (không preload feature khác)
//   app/main.gd     → mọi thứ
//   modules/<id>    chỉ file của chính nó + sdk: không "res://", không tên autoload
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
  if (rel.startsWith('server/')) return 'server';
  if (rel.startsWith('agent/')) return 'agent';
  if (rel.startsWith('tools/')) return 'tools';
  if (rel.startsWith('tests/')) return 'tests';
  if (/^lang\/[a-z]{2}\.json$/.test(rel)) return 'langdata';
  return 'other';
}

function allowed(from: string, to: string): boolean {
  if (from === to || to === 'shared' || to === 'langdata') return true;
  if (from === 'tools' || from === 'tests') return true;
  if (from === 'shared') return false;
  if (from === 'server') return false;
  if (from === 'agent') return to === 'server';
  return true;
}

const CORE_AUTOLOADS = ['Prefs', 'I18n', 'Sfx', 'Ui'];
const RUNTIME_AUTOLOADS = ['Agent', 'Api', 'Hub', 'Session', 'Router', 'Modules', 'Studio', 'Desk'];
const ALL_AUTOLOADS = [...CORE_AUTOLOADS, ...RUNTIME_AUTOLOADS];

function walkGd(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    if (f === '.godot' || f === 'node_modules') continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walkGd(p, out);
    else if (f.endsWith('.gd')) out.push(p);
  }
  return out;
}

function gdLayer(rel: string): string {
  const f = rel.match(/^app\/features\/([^/]+)\//);
  if (f) return `feature:${f[1]}`;
  for (const l of ['shared', 'core', 'runtime']) if (rel.startsWith(`app/${l}/`)) return l;
  if (rel === 'app/main.gd') return 'main';
  const m = rel.match(/^modules\/([^/]+)\//);
  if (m) return `module:${m[1]}`;
  return 'other';
}

function gdAllowed(from: string, to: string): boolean {
  if (from === to || from === 'main' || to === 'shared') return true;
  if (from === 'shared') return false;
  if (from === 'core') return false;
  if (from === 'runtime') return to === 'core';
  if (from.startsWith('feature:')) return to === 'core' || to === 'runtime';
  return false;
}

/** Bỏ chú thích và chuỗi để tìm tên autoload cho đúng. */
function codeOnly(src: string): string {
  return src
    .split('\n')
    .map((l) => l.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/#.*$/, ''))
    .join('\n');
}

export function checkGodot(): string[] {
  const bad: string[] = [];
  for (const file of [...walkGd(join(ROOT, 'app')), ...walkGd(join(ROOT, 'modules'))]) {
    const rel = relative(ROOT, file).split('\\').join('/');
    const from = gdLayer(rel);
    const src = readFileSync(file, 'utf8');
    const code = codeOnly(src);
    const used = (names: string[]) => names.filter((n) => new RegExp(`(?<![\\w.])${n}\\.`).test(code));
    if (from.startsWith('module:')) {
      if (src.includes('res://')) bad.push(`${rel}: module uses res:// (modules may only use sdk and their own files)`);
      for (const n of used(ALL_AUTOLOADS)) bad.push(`${rel}: module uses app autoload ${n} (use sdk instead)`);
      continue;
    }
    for (const m of src.matchAll(/(?:preload|load)\(\s*"res:\/\/([^"]+)"|extends\s+"res:\/\/([^"]+)"/g)) {
      const target = `app/${m[1] ?? m[2]}`;
      const to = gdLayer(target);
      if (to === 'other') continue; // ảnh, âm thanh, font
      if (!gdAllowed(from, to)) bad.push(`${rel} (${from}) → res://${m[1] ?? m[2]} (${to})`);
    }
    if (from === 'shared') for (const n of used(ALL_AUTOLOADS)) bad.push(`${rel}: shared uses autoload ${n}`);
    if (from === 'core') for (const n of used(RUNTIME_AUTOLOADS)) bad.push(`${rel}: core uses runtime autoload ${n}`);
  }
  return bad;
}

export function checkBoundaries(): string[] {
  const bad: string[] = checkGodot();
  for (const file of [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'server')), ...walk(join(ROOT, 'agent'))]) {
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
