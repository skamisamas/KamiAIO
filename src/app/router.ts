// Router có kiểu: go (đổi màn), overlay (mở đè), restart (tải lại app). Route khai báo trong bảng Routes.
// Địa chỉ dạng #/<route>?a=b. Route của module: "<moduleId>/<route>".

export type RouteKind = 'page' | 'overlay';
export interface RouteDef {
  kind: RouteKind;
  render: (el: HTMLElement, params: Record<string, string>) => void | (() => void);
  /** khoá i18n tiêu đề tab */
  title?: string;
}

export const Routes = new Map<string, RouteDef>();

export function register(name: string, def: RouteDef): void {
  Routes.set(name, def);
}

export function parseHash(hash = location.hash): { route: string; params: Record<string, string> } {
  const raw = hash.replace(/^#\/?/, '');
  const [path, query] = raw.split('?');
  const params: Record<string, string> = {};
  new URLSearchParams(query ?? '').forEach((v, k) => (params[k] = v));
  return { route: decodeURIComponent(path || 'home'), params };
}

export function hrefOf(route: string, params?: Record<string, string>): string {
  const q = params && Object.keys(params).length ? `?${new URLSearchParams(params)}` : '';
  return `#/${route}${q}`;
}

export function go(route: string, params?: Record<string, string>): void {
  const next = hrefOf(route, params);
  if (location.hash === next) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = next;
}

export function back(): void {
  if (history.length > 1) history.back();
  else go('home');
}

export function restart(): void {
  location.reload();
}
