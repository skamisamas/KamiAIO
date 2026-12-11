// i18n phía giao diện: t(key). Từ điển lấy từ agent (lang/ của app + module + người dùng).
import { format, lookup, type Dict } from '../shared/i18n-core.ts';
import { Emitter } from './events.ts';

let current: Dict = {};
let english: Dict = {};
let code = 'en';
const changed = new Emitter<string>();

export function t(key: string, params?: Record<string, string | number>): string {
  return format(lookup(key, [current, english]), params);
}

export function has(key: string): boolean {
  return key in current || key in english;
}

export function langCode(): string {
  return code;
}

export function onLangChange(fn: () => void): () => void {
  return changed.on(fn);
}

export async function loadLang(lang: string, fetcher: (code: string) => Promise<Dict>): Promise<void> {
  english = await fetcher('en');
  current = lang === 'en' ? english : await fetcher(lang).catch(() => ({}));
  code = lang;
  document.documentElement.lang = lang;
  changed.emit(lang);
}

/** Cập nhật chữ cho mọi phần tử có data-i18n (dùng khi đổi ngôn ngữ không vẽ lại). */
export function relabel(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const params = el.dataset.i18nParams ? (JSON.parse(el.dataset.i18nParams) as Record<string, string>) : undefined;
    el.textContent = t(el.dataset.i18n!, params);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle!);
  });
  root.querySelectorAll<HTMLInputElement>('[data-i18n-ph]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPh!);
  });
}
