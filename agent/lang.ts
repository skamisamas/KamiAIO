// Ngôn ngữ: gộp lang/ của bản cài + lang/ của từng module + lang/ của người dùng (Documents/KamiAIO/lang).
// Người dùng thêm ngôn ngữ mới bằng cách tạo lang/<mã>.json (hoặc thư mục lang/<mã>/ chứa nhiều file .json).
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flatten, type Dict } from '../src/shared/i18n-core.ts';

const CODE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i;

function readJsonFile(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    console.warn(`[lang] cannot read ${file}: ${(e as Error).message}`);
    return null;
  }
}

/** Đọc lang/<code>.json và lang/<code>/*.json trong một thư mục. */
function readLangFrom(dir: string, code: string, out: Dict): void {
  const file = join(dir, `${code}.json`);
  if (existsSync(file)) Object.assign(out, flatten(readJsonFile(file)));
  const sub = join(dir, code);
  if (existsSync(sub) && statSync(sub).isDirectory()) {
    for (const f of readdirSync(sub).sort()) if (f.endsWith('.json')) Object.assign(out, flatten(readJsonFile(join(sub, f))));
  }
}

export class LangStore {
  constructor(
    private installLangDir: string,
    private userLangDir: string,
    private moduleLangDirs: () => string[],
  ) {}

  list(): { code: string; name: string }[] {
    const codes = new Map<string, string>();
    for (const dir of [this.installLangDir, this.userLangDir, ...this.moduleLangDirs()]) {
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir)) {
        const code = f.replace(/\.json$/, '');
        if (!CODE.test(code) || f.startsWith('_')) continue;
        if (codes.has(code) && codes.get(code) !== code) continue;
        let name = code;
        const p = join(dir, f);
        if (f.endsWith('.json')) {
          const j = readJsonFile(p) as Record<string, unknown> | null;
          if (j && typeof j.$lang === 'string') name = j.$lang;
        }
        codes.set(code, name);
      }
    }
    return [...codes.entries()].map(([code, name]) => ({ code, name })).sort((a, b) => (a.code === 'en' ? -1 : b.code === 'en' ? 1 : a.code.localeCompare(b.code)));
  }

  dict(code: string): Dict {
    if (!CODE.test(code)) return {};
    const out: Dict = {};
    readLangFrom(this.installLangDir, code, out);
    for (const d of this.moduleLangDirs()) readLangFrom(d, code, out);
    readLangFrom(this.userLangDir, code, out);
    return out;
  }

  /** Lần chạy đầu: tạo lang/ cho người dùng, kèm bản tiếng Anh đầy đủ để dịch. */
  prepareUserFolder(): void {
    mkdirSync(this.userLangDir, { recursive: true });
    const ref = this.dict('en');
    const sorted = Object.fromEntries(Object.entries(ref).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(
      join(this.userLangDir, '_reference_en.json'),
      JSON.stringify({ $comment: 'Every English text of KamiAIO. Copy to <code>.json (e.g. vi.json), set "$lang", translate the values. Regenerated on each start.', $lang: 'English', ...sorted }, null, 2),
    );
    const readme = join(this.userLangDir, 'README.txt');
    if (!existsSync(readme)) {
      writeFileSync(
        readme,
        [
          'KamiAIO translations',
          '====================',
          '1. Copy _reference_en.json and rename it to your language code, e.g. vi.json, zh.json, ja.json.',
          '2. Change "$lang" to the language name shown in the app, e.g. "Tiếng Việt".',
          '3. Translate the text on the right side of each line. Keep the keys (left side) and {placeholders} unchanged.',
          '4. Missing lines fall back to English, so you can translate little by little.',
          '5. Big texts (guides) can go in a folder: lang/vi/guides.json — every .json file inside is merged.',
          '6. Restart KamiAIO or press "Reload language" in Settings.',
          '',
        ].join('\n'),
      );
    }
  }
}
