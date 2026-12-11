// Kho module: cài / cập nhật / gỡ / bật tắt / mua (SePay VietQR).
import { h, button, card, icon, toast, modal, clear, empty } from '../../core/ui.ts';
import { t } from '../../core/i18n.ts';
import { compareVersions } from '../../shared/version.ts';
import { api, ApiFail } from '../../app/api.ts';
import { register } from '../../app/router.ts';
import { list, loadModules } from '../../app/modules.ts';
import { refresh } from '../../app/session.ts';
import { sfx } from '../../core/sfx.ts';

interface StoreItem {
  id: string;
  version: string;
  name: string;
  description: string;
  icon: string;
  paid: boolean;
  price: number;
  owned: boolean;
  installed: string | null;
  size: number;
}

interface Order {
  code: string;
  amount: number;
  status: string;
  qrUrl: string;
  bank: string;
  accountNumber: string;
  accountName: string;
  content: string;
  expiresAt: number;
}

const money = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

export function registerStore(): void {
  register('store', { kind: 'page', render: renderStore });
}

function renderStore(el: HTMLElement): void {
  const grid = h('div', { class: 'grid' });
  el.append(
    h('div', { class: 'page-head' }, icon('bag', 3), h('h1', { i18n: 'store.title' }), button({ icon: 'sync', variant: 'white', size: 'sm', title: 'store.refresh', onClick: () => void load() })),
    h('p', { class: 'muted', i18n: 'store.intro' }),
    grid,
  );
  const load = async () => {
    clear(grid);
    grid.appendChild(h('p', { i18n: 'common.loading' }));
    let items: StoreItem[];
    try {
      items = (await api<{ modules: StoreItem[] }>('GET', '/api/store')).modules;
    } catch (e) {
      clear(grid);
      grid.appendChild(empty(e instanceof ApiFail ? e.key : 'err.server', 'wifi-off'));
      return;
    }
    clear(grid);
    if (!items.length) grid.appendChild(empty('store.empty', 'bag'));
    const local = list();
    for (const it of items) {
      const lm = local.find((m) => m.manifest.id === it.id);
      const hasUpdate = !!it.installed && compareVersions(it.version, it.installed) > 0;
      const actions: HTMLElement[] = [];
      if (!it.owned) actions.push(button({ label: 'store.buy', labelParams: { price: money(it.price) }, variant: 'red', icon: 'coin', onClick: () => buy(it, load) }));
      else if (!it.installed) actions.push(button({ label: 'store.install', icon: 'download', onClick: () => install(it.id, load) }));
      else {
        if (hasUpdate) actions.push(button({ label: 'store.update', labelParams: { v: it.version }, icon: 'download', onClick: () => install(it.id, load) }));
        if (lm) {
          actions.push(
            button({
              label: lm.enabled ? 'store.disable' : 'store.enable', variant: 'white', size: 'sm',
              onClick: async () => {
                await api('POST', `/api/modules/${it.id}/${lm.enabled ? 'disable' : 'enable'}`, {});
                await loadModules();
                void load();
              },
            }),
          );
          if (lm.source === 'installed')
            actions.push(
              button({
                icon: 'trash', variant: 'white', size: 'sm', title: 'store.uninstall',
                onClick: async () => {
                  await api('POST', `/api/modules/${it.id}/uninstall`, {});
                  await loadModules();
                  void load();
                },
              }),
            );
        }
      }
      grid.appendChild(
        card(
          [icon(it.icon, 2), h('span', { i18n: it.name })],
          [
            h('div', { class: 'tile-desc', i18n: it.description }),
            h('div', { class: 'row small' },
              h('span', { class: 'badge' }, `v${it.version}`),
              it.paid ? h('span', { class: `badge ${it.owned ? 'badge-ok' : 'badge-gold'}`, i18n: it.owned ? 'store.owned' : 'store.paid' }) : h('span', { class: 'badge badge-ok', i18n: 'store.free' }),
              it.installed ? h('span', { class: 'badge', i18n: 'store.installedV', i18nParams: { v: it.installed } }) : null,
            ),
            h('div', { class: 'row' }, ...actions),
          ],
          it.owned ? 'wood' : 'red',
        ),
      );
    }
  };
  void load();
}

async function install(id: string, reload: () => Promise<void>) {
  try {
    await api('POST', `/api/modules/${id}/install`, {});
    toast('store.installed', 'ok');
    await loadModules();
  } catch (e) {
    toast(e instanceof ApiFail ? e.key : 'err.server', 'error');
  }
  await reload();
}

async function buy(it: StoreItem, reload: () => Promise<void>) {
  let order: Order;
  try {
    order = await api<Order>('POST', '/api/store/order', { moduleId: it.id });
  } catch (e) {
    toast(e instanceof ApiFail ? e.key : 'err.server', 'error');
    return;
  }
  const status = h('p', { class: 'small', i18n: 'pay.waiting' });
  let timer: ReturnType<typeof setInterval> | null = null;
  const m = modal({
    title: 'pay.title',
    body: [
      h('p', { i18n: 'pay.intro', i18nParams: { name: t(it.name), price: money(order.amount) } }),
      order.qrUrl ? h('img', { attrs: { src: order.qrUrl, alt: 'VietQR', width: 260, height: 260 }, style: 'align-self:center;background:#fff;border-radius:8px' }) : null,
      h('div', { class: 'col small' },
        h('div', null, h('span', { i18n: 'pay.bank' }), `: ${order.bank}`),
        h('div', null, h('span', { i18n: 'pay.account' }), `: ${order.accountNumber} ${order.accountName}`),
        h('div', null, h('span', { i18n: 'pay.amount' }), `: ${money(order.amount)}`),
        h('div', null, h('span', { i18n: 'pay.content' }), ': ', h('b', { style: 'user-select:text' }, order.content)),
      ),
      h('p', { class: 'small muted', i18n: 'pay.note' }),
      status,
    ],
    actions: [{ label: 'common.close', variant: 'white', onClick: () => m.close() }],
    onClose: () => {
      if (timer) clearInterval(timer);
      void reload();
    },
  });
  timer = setInterval(async () => {
    try {
      const o = await api<Order>('GET', `/api/store/order/${order.code}`);
      if (o.status === 'paid') {
        if (timer) clearInterval(timer);
        status.textContent = t('pay.done');
        sfx('purchase');
        toast('pay.done', 'ok');
        await refresh();
        await install(it.id, async () => undefined);
        m.close();
      } else if (o.status === 'expired') {
        status.textContent = t('pay.expired');
      }
    } catch {
      /* thử lại lần sau */
    }
  }, 4000);
}
