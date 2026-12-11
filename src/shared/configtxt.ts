// Đọc / sửa file config.txt dạng "khoa = gia_tri". Dòng bắt đầu bằng # là ghi chú.
// Sửa cấu hình thì chỉ thay đúng dòng cần (giữ ghi chú và thứ tự).

export type ConfigMap = Map<string, string>;

export function parseConfig(text: string): ConfigMap {
  const map: ConfigMap = new Map();
  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim().toLowerCase();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    map.set(key, val);
  }
  return map;
}

export function cfgStr(m: ConfigMap, key: string, def: string): string {
  const v = m.get(key);
  return v === undefined || v === '' ? def : v;
}

export function cfgInt(m: ConfigMap, key: string, def: number, min = -Infinity, max = Infinity): number {
  const v = m.get(key);
  if (v === undefined || v === '') return def;
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

export function cfgBool(m: ConfigMap, key: string, def: boolean): boolean {
  const v = m.get(key)?.toLowerCase();
  if (v === undefined || v === '') return def;
  return ['1', 'true', 'yes', 'on'].includes(v);
}

/** "a, b ,c" -> ["a","b","c"] */
export function cfgList(m: ConfigMap, key: string, def: string[]): string[] {
  const v = m.get(key);
  if (v === undefined || v.trim() === '') return def;
  return v.split(',').map((s) => s.trim()).filter(Boolean);
}

/** "karaoke:10, notes:-1" -> {karaoke:10, notes:-1} */
export function cfgOrderMap(m: ConfigMap, key: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of cfgList(m, key, [])) {
    const [id, n] = item.split(':').map((s) => s.trim());
    const num = parseInt(n ?? '', 10);
    if (id && Number.isFinite(num)) out[id] = num;
  }
  return out;
}

/** Thay giá trị một khoá, chỉ đổi đúng dòng đó; chưa có thì thêm cuối file. */
export function setConfigLine(text: string, key: string, value: string): string {
  const lines = text.split(/\r?\n/);
  const k = key.toLowerCase();
  let found = false;
  const out = lines.map((raw) => {
    const t = raw.trim();
    if (found || !t || t.startsWith('#')) return raw;
    const eq = t.indexOf('=');
    if (eq > 0 && t.slice(0, eq).trim().toLowerCase() === k) {
      found = true;
      return `${key} = ${value}`;
    }
    return raw;
  });
  if (!found) {
    if (out.length && out[out.length - 1] === '') out.splice(out.length - 1, 0, `${key} = ${value}`);
    else out.push(`${key} = ${value}`);
  }
  return out.join('\n');
}
