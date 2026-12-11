// Kiểm i18n: mọi khoá chữ dùng trong code phải có trong lang/en.json (app) hoặc modules/<id>/lang/en.json.
// Quét TypeScript (agent, server, shared) và GDScript (app/, modules/). Cũng báo chữ cứng đáng ngờ (.text = "Chữ").
// Chạy: bun tools/check-i18n.ts   (thoát mã 1 nếu thiếu)
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { flatten } from '../src/shared/i18n-core.ts';

const ROOT = join(import.meta.dir, '..');
const NS = ['common', 'err', 'auth', 'setup', 'menu', 'shell', 'home', 'store', 'pay', 'settings', 'offline', 'modules'];

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|gd)$/.test(f) && f !== '.godot') out.push(p);
  }
  return out;
}

export function checkI18n(): { missing: string[]; hardcoded: string[]; unused: string[] } {
  const app = flatten(JSON.parse(readFileSync(join(ROOT, 'lang', 'en.json'), 'utf8')));
  const dicts: Record<string, Record<string, string>> = { app };
  const modulesDir = join(ROOT, 'modules');
  for (const id of readdirSync(modulesDir)) {
    const f = join(modulesDir, id, 'lang', 'en.json');
    if (existsSync(f)) dicts[id] = flatten(JSON.parse(readFileSync(f, 'utf8')));
  }
  const all = Object.assign({}, ...Object.values(dicts)) as Record<string, string>;
  const files = [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'app')).filter((f) => !f.includes('.godot')), ...walk(join(ROOT, 'modules')), ...walk(join(ROOT, 'server')), ...walk(join(ROOT, 'agent'))];
  const namespaces = new Set([...NS, ...Object.keys(dicts).filter((k) => k !== 'app')]);
  const used = new Set<string>();
  const missing: string[] = [];
  const hardcoded: string[] = [];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    const rel = relative(ROOT, file);
    for (const m of src.matchAll(/['"`]([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+)['"`]/g)) {
      const key = m[1]!;
      if (!namespaces.has(key.split('.')[0]!)) continue;
      if (/\.(ts|js|gd|json|png|mp3|wav|ogg|ogv|txt|lrc|srt|html|css|cfg)$/.test(key)) continue;
      // tiền tố động: 'menu.section.' + x, `err.${code}` → bỏ qua
      if (key.endsWith('.')) continue;
      used.add(key);
      if (!(key in all)) missing.push(`${rel}: ${key}`);
    }
    if (rel.endsWith('.gd') && !rel.includes('tests')) {
      for (const m of src.matchAll(/\.(text|tooltip_text)\s*=\s*"([^"]*[A-Za-z]{3,} [A-Za-z]{2,}[^"]*)"/g)) hardcoded.push(`${rel}: ${m[2]}`);
    }
  }
  // khoá động hợp lệ
  for (const s of ['main', 'tools', 'settings']) used.add(`menu.section.${s}`);
  const unused = Object.keys(all).filter((k) => !used.has(k) && !k.includes('.guide.') && !k.endsWith('.help') && !k.endsWith('Help'));
  return { missing: [...new Set(missing)], hardcoded, unused };
}

if (import.meta.main) {
  const r = checkI18n();
  if (r.missing.length) console.log(`MISSING (${r.missing.length}):\n  ` + r.missing.join('\n  '));
  if (r.hardcoded.length) console.log(`HARDCODED (${r.hardcoded.length}):\n  ` + r.hardcoded.join('\n  '));
  if (process.argv.includes('--unused') && r.unused.length) console.log(`UNUSED (${r.unused.length}):\n  ` + r.unused.join('\n  '));
  const bad = r.missing.length + r.hardcoded.length;
  console.log(bad ? `i18n FAIL` : `i18n ok`);
  process.exit(bad ? 1 : 0);
}
