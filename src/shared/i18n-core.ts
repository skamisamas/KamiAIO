// Phần thuần của i18n: làm phẳng JSON lồng nhau, điền tham số. Không DOM.

export type Dict = Record<string, string>;

/** {"a":{"b":"x"}} -> {"a.b":"x"}. Mảng chuỗi được nối bằng "\n" (tiện viết hướng dẫn dài). */
export function flatten(obj: unknown, prefix = '', out: Dict = {}): Dict {
  if (typeof obj === 'string') {
    if (prefix) out[prefix] = obj;
    return out;
  }
  if (Array.isArray(obj)) {
    if (obj.every((x) => typeof x === 'string')) out[prefix] = obj.join('\n');
    return out;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (k.startsWith('$')) continue; // $comment, $lang…
      flatten(v, prefix ? `${prefix}.${k}` : k, out);
    }
  }
  return out;
}

/** "Hello {name}" + {name:"Kami"} -> "Hello Kami" */
export function format(str: string, params?: Record<string, string | number>): string {
  if (!params) return str;
  return str.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Tra khoá: ngôn ngữ đang chọn -> tiếng Anh -> chính khoá. */
export function lookup(key: string, dicts: Dict[]): string {
  for (const d of dicts) {
    const v = d[key];
    if (v !== undefined && v !== '') return v;
  }
  return key;
}
