// Khung app: thanh trên (thương hiệu, mạng, tài khoản), menu bên (dựng từ manifest module), vùng nội dung.
import type { AgentStatus } from '../../shared/contracts.ts';
import { h, button, icon, card, clear, panel } from '../../core/ui.ts';
import { relabel, t } from '../../core/i18n.ts';
import { Routes, go, parseHash, register } from '../../app/router.ts';
import { list, modulesChanged, type LoadedModule } from '../../app/modules.ts';
import { current, statusChanged } from '../../app/session.ts';
import { api } from '../../app/api.ts';
import { sfx } from '../../core/sfx.ts';

interface MenuItem {
  route: string;
  label: string;
  icon: string;
  order: number;
  section: 'main' | 'tools' | 'settings';
}

/** Mục cố định của app (không thuộc module). */
const CORE_MENU: MenuItem[] = [
  { route: 'home', label: 'menu.home', icon: 'home', order: 0, section: 'main' },
  { route: 'store', label: 'menu.store', icon: 'bag', order: 900, section: 'settings' },
  { route: 'settings', label: 'menu.settings', icon: 'gear', order: 910, section: 'settings' },
];

function menuItems(mods: LoadedModule[], order: Record<string, number>): MenuItem[] {
  const items = [...CORE_MENU];
  for (const m of mods) {
    if (!m.instance) continue;
    const o = order[m.manifest.id];
    if (o !== undefined && o < 0) continue; // chủ ẩn trong config.txt
    for (const e of m.manifest.menu) {
      items.push({ route: `${m.manifest.id}/${e.route ?? 'home'}`, label: e.label, icon: m.manifest.icon, order: o ?? e.order, section: e.section });
    }
  }
  return items.sort((a, b) => a.order - b.order);
}

export function renderShell(root: HTMLElement): () => void {
  const st = current();
  const brand = st.appConfig?.brandName ?? 'KamiAIO';
  const content = h('main', { class: 'content', attrs: { id: 'content' } });
  const side = h('nav', { class: 'sidebar', attrs: { 'aria-label': 'menu' } });
  const netDot = h('span', { class: 'dot' });
  const netLabel = h('span', { i18n: 'shell.online' });
  const userLabel = h('span', null, st.user?.username ?? '');

  const top = h(
    'header',
    { class: 'topbar' },
    h(
      'div',
      { class: 'brand', attrs: { title: brand } },
      h('img', { class: 'brand-mark', attrs: { src: '/assets/ui/brand/k.png', alt: '', draggable: 'false' } }),
      // logo chữ chỉ dùng khi tên thương hiệu vẫn là KamiAIO (chủ đổi brand_name thì hiện chữ thường)
      brand === 'KamiAIO'
        ? h('img', { class: 'brand-wide', attrs: { src: '/assets/ui/brand/logo-wide.png', alt: brand, draggable: 'false' } })
        : h('span', { class: 'brand-name' }, brand),
    ),
    h('div', { class: 'spacer' }),
    h('span', { class: 'pill-status' }, netDot, netLabel),
    h('span', { class: 'pill-status' }, icon('user', 2), userLabel),
    button({
      icon: 'lock', variant: 'white', size: 'sm', title: 'shell.lock',
      onClick: async () => {
        sfx('lock');
        await api('POST', '/api/auth/lock', {});
        setTimeout(() => location.reload(), 250);
      },
    }),
  );
  root.replaceChildren(h('div', { class: 'app' }, top, h('div', { class: 'body' }, side, content)));

  const drawMenu = () => {
    clear(side);
    const items = menuItems(list(), current().appConfig?.menuOrder ?? {});
    const active = parseHash().route;
    let section = '';
    for (const it of items) {
      if (it.section !== section) {
        section = it.section;
        side.appendChild(h('div', { class: 'side-title', i18n: `menu.section.${section}` }));
      }
      const isActive = active === it.route || (it.route !== 'home' && active.startsWith(it.route.split('/')[0] + '/') && it.route.includes('/'));
      side.appendChild(
        h('button', { class: `side-item ${isActive ? 'active' : ''}`, attrs: { 'data-route': it.route }, on: { click: () => { sfx('clicked-in'); go(it.route); }, mouseenter: () => sfx('highlight') } },
          icon(it.icon, 2), h('span', { class: 'side-label', i18n: it.label })),
      );
    }
  };

  let cleanupPage: void | (() => void);
  const renderRoute = () => {
    const { route, params } = parseHash();
    // cửa sổ phụ (vd màn karaoke tách riêng): ẩn thanh trên + menu
    root.querySelector('.app')?.classList.toggle('bare', params.bare === '1');
    if (typeof cleanupPage === 'function') cleanupPage();
    cleanupPage = undefined;
    clear(content);
    content.scrollTop = 0;
    const def = Routes.get(route) ?? Routes.get('home')!;
    try {
      cleanupPage = def.render(content, params);
    } catch (e) {
      console.error(e);
      content.appendChild(h('p', { i18n: 'err.server' }));
    }
    drawMenu();
  };

  const drawNet = (s: AgentStatus) => {
    netDot.classList.toggle('off', !s.online);
    netLabel.dataset.i18n = s.online ? 'shell.online' : 'shell.offline';
    netLabel.textContent = t(netLabel.dataset.i18n);
  };
  drawNet(st);

  register('home', { kind: 'page', render: renderHome });
  window.addEventListener('hashchange', renderRoute);
  const offMods = modulesChanged.on(() => renderRoute());
  const offStatus = statusChanged.on(drawNet);
  renderRoute();
  return () => {
    window.removeEventListener('hashchange', renderRoute);
    offMods();
    offStatus();
    relabel();
  };
}

/** Trang chủ: lời chào, thông báo của chủ, ô cho từng module. */
function renderHome(el: HTMLElement): void {
  const st = current();
  const ann = st.appConfig?.announcement;
  const mods = list();
  const grid = h('div', { class: 'grid' });
  for (const m of mods) {
    const open = m.instance ? () => go(`${m.manifest.id}/${m.manifest.menu[0]?.route ?? 'home'}`) : () => go('store');
    const state = !m.allowed ? 'home.locked' : !m.enabled ? 'home.disabled' : m.error ?? null;
    grid.appendChild(
      card(
        [icon(m.manifest.icon, 2), h('span', { i18n: m.manifest.name })],
        [
          h('div', { class: 'row' }, h('div', { class: 'tile-icon' }, icon(m.manifest.icon, 3)), h('div', { class: 'tile-desc', i18n: m.manifest.description })),
          state ? h('span', { class: 'badge badge-red', i18n: state }) : null,
          button({ label: m.instance ? 'home.open' : 'home.manage', variant: m.instance ? 'wood' : 'white', onClick: open }),
        ],
        m.allowed ? 'wood' : 'red',
      ),
    );
  }
  grid.appendChild(
    card([icon('bag', 2), h('span', { i18n: 'home.moreTitle' })], [
      h('div', { class: 'row' }, h('div', { class: 'tile-icon' }, icon('big-plus', 3)), h('div', { class: 'tile-desc', i18n: 'home.moreDesc' })),
      button({ label: 'menu.store', variant: 'white', onClick: () => go('store') }),
    ]),
  );
  el.append(h('div', { class: 'page-head' }, h('h1', { i18n: 'home.hello', i18nParams: { name: st.user?.username ?? '' } })));
  if (ann) el.append(panel([h('p', null, ann)], 'note', 'announce'));
  el.append(grid);
}
