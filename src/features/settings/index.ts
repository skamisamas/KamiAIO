// Cài đặt: ngôn ngữ, thư mục, tài khoản (đổi mật khẩu / PIN, đăng xuất), giới thiệu + ghi công.
import { h, button, panel, icon, toast, modal, field, ui } from '../../core/ui.ts';
import { langCode, loadLang, relabel, t } from '../../core/i18n.ts';
import { checkPassword, checkPin } from '../../shared/validate.ts';
import { VERSION, VERSION_NAME } from '../../shared/app-version.ts';
import { api, ApiFail, getLang } from '../../app/api.ts';
import { register, restart } from '../../app/router.ts';
import { current } from '../../app/session.ts';
import { setSfxVolume, sfx, sfxVolume } from '../../core/sfx.ts';
import { hub } from '../../app/hub.ts';

export function registerSettings(): void {
  register('settings', { kind: 'page', render: renderSettings });
}

function section(titleKey: string, ic: string, children: (Node | null)[]): HTMLElement {
  return panel([h('div', { class: 'col' }, h('div', { class: 'row' }, icon(ic, 2), h('h2', { i18n: titleKey })), ...children)], 'wood');
}

function renderSettings(el: HTMLElement): void {
  const st = current();
  const langBox = h('div', { class: 'col' });
  const drawLang = async () => {
    const langs = await api<{ current: string; list: { code: string; name: string }[] }>('GET', '/api/lang');
    langBox.replaceChildren(
      ui.select({
        label: 'settings.language',
        value: langCode(),
        options: langs.list.map((l) => ({ value: l.code, label: `${l.name} (${l.code})`, raw: true })),
        onChange: async (v) => {
          await api('POST', '/api/settings', { lang: v });
          await loadLang(v, getLang);
          relabel();
          toast('settings.saved', 'ok');
        },
      }),
      h('p', { class: 'small', i18n: 'settings.languageHint' }),
      h('div', { class: 'row' },
        button({
          label: 'settings.reloadLang', icon: 'sync', variant: 'white', size: 'sm',
          onClick: async () => {
            await loadLang(langCode(), getLang);
            relabel();
            void drawLang();

  // plugin trình duyệt: trạng thái sống theo hub
  const plugDot = h('span', { class: 'dot off', style: 'flex:none' });
  const plugText = h('span', { class: 'small' });
  const plugPath = h('code', { class: 'small', style: 'user-select:text;word-break:break-all' });
  const drawPlug = () => {
    const on = hub.connectorNames().some((c) => c.toLowerCase().includes('bandlab'));
    plugDot.className = `dot${on ? '' : ' off'}`;
    const key = on ? 'settings.pluginOn' : 'settings.pluginOff';
    plugText.dataset.i18n = key;
    plugText.textContent = t(key);
  };
  const offPlug = hub.sourcesChanged.on(() => (plugDot.isConnected ? drawPlug() : offPlug()));
  drawPlug();
  void api<{ path: string; exists: boolean }>('GET', '/api/extension').then((x) => (plugPath.textContent = x.path));
            toast('settings.reloaded', 'ok');
          },
        }),
        button({ label: 'settings.openFolder', icon: 'folder', variant: 'white', size: 'sm', onClick: () => void api('POST', '/api/open-config', {}) }),
      ),
    );
  };
  void drawLang();

  // plugin trình duyệt: trạng thái sống theo hub
  const plugDot = h('span', { class: 'dot off', style: 'flex:none' });
  const plugText = h('span', { class: 'small' });
  const plugPath = h('code', { class: 'small', style: 'user-select:text;word-break:break-all' });
  const drawPlug = () => {
    const on = hub.connectorNames().some((c) => c.toLowerCase().includes('bandlab'));
    plugDot.className = `dot${on ? '' : ' off'}`;
    const key = on ? 'settings.pluginOn' : 'settings.pluginOff';
    plugText.dataset.i18n = key;
    plugText.textContent = t(key);
  };
  const offPlug = hub.sourcesChanged.on(() => (plugDot.isConnected ? drawPlug() : offPlug()));
  drawPlug();
  void api<{ path: string; exists: boolean }>('GET', '/api/extension').then((x) => (plugPath.textContent = x.path));

  el.append(
    h('div', { class: 'page-head' }, icon('gear', 3), h('h1', { i18n: 'settings.title' })),
    h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fill,minmax(320px,1fr))' },
      section('settings.languageTitle', 'globe', [langBox]),
      section('settings.soundTitle', 'volume', [
        ui.slider({
          label: 'settings.sfxVolume', min: 0, max: 100, step: 5, value: Math.round(sfxVolume() * 100), format: (v) => `${v}%`,
          onInput: (v) => setSfxVolume(v / 100),
        }),
        button({ label: 'settings.testSound', icon: 'volume', variant: 'white', size: 'sm', onClick: () => sfx('success') }),
      ]),
      section('settings.filesTitle', 'folder', [
        h('p', { class: 'small', i18n: 'settings.dataDir' }),
        h('code', { class: 'small', style: 'user-select:text;word-break:break-all' }, st.dataDir),
        h('p', { class: 'small', i18n: 'settings.configHint' }),
        button({ label: 'settings.openFolder', icon: 'folder', variant: 'white', size: 'sm', onClick: () => void api('POST', '/api/open-config', {}) }),
        h('p', { class: 'small' }, h('span', { i18n: 'settings.ffmpeg' }), ': ', h('span', { i18n: st.ffmpeg ? 'common.yes' : 'common.no' })),
      ]),
      section('settings.pluginTitle', 'plug', [
        h('div', { class: 'row', style: 'flex-wrap:nowrap;align-items:center' }, plugDot, plugText),
        ui.guide('settings.pluginGuide'),
        h('p', { class: 'small', i18n: 'settings.pluginFolder' }),
        plugPath,
        button({ label: 'settings.pluginOpen', icon: 'folder', variant: 'white', size: 'sm', onClick: () => void api('POST', '/api/extension/open', {}).catch(() => toast('err.notFound', 'error')) }),
      ]),
      section('settings.accountTitle', 'user', [
        h('p', null, st.user?.username ?? '', ' — ', h('span', { class: 'small muted' }, st.user?.email ?? '')),
        h('div', { class: 'row' },
          button({ label: 'settings.changePassword', variant: 'white', size: 'sm', onClick: changePassword }),
          button({ label: 'settings.changePin', variant: 'white', size: 'sm', onClick: changePin }),
        ),
        h('div', { class: 'row' },
          button({ label: 'shell.lock', icon: 'lock', variant: 'white', size: 'sm', onClick: async () => { await api('POST', '/api/auth/lock', {}); restart(); } }),
          button({ label: 'auth.signOut', icon: 'logout', variant: 'red', size: 'sm', onClick: async () => { await api('POST', '/api/auth/logout', {}); restart(); } }),
        ),
      ]),
      section('settings.aboutTitle', 'star', [
        h('p', null, `KamiAIO ${VERSION} "${VERSION_NAME}"`),
        h('p', { class: 'small' }, h('span', { i18n: 'settings.host' }), `: ${st.hostUrl}`),
        h('p', { class: 'small', i18n: 'settings.credits' }),
        h('p', { class: 'small' }, 'BoldPixels by YukiPixels — CC BY-SA 4.0 — yukipixels.itch.io/boldpixels'),
      ]),
    ),
  );
}

function changePassword() {
  const old = field({ label: 'settings.oldPassword', type: 'password' });
  const np = field({ label: 'settings.newPassword', type: 'password', placeholder: 'auth.passwordPh' });
  const m = modal({
    title: 'settings.changePassword',
    body: [old.el, np.el],
    actions: [
      { label: 'common.cancel', variant: 'white', onClick: () => m.close() },
      {
        label: 'common.save',
        onClick: async () => {
          const e = checkPassword(np.input.value);
          np.setError(e);
          if (e) return;
          try {
            await api('POST', '/api/auth/change-password', { oldPassword: old.input.value, newPassword: np.input.value });
            m.close();
            toast('settings.saved', 'ok');
          } catch (err) {
            old.setError(err instanceof ApiFail ? err.key : 'err.server');
          }
        },
      },
    ],
  });
}

function changePin() {
  const pw = field({ label: 'auth.password', type: 'password' });
  const np = field({ label: 'auth.newPin', type: 'password', inputMode: 'numeric', maxLength: 6 });
  const m = modal({
    title: 'settings.changePin',
    body: [pw.el, np.el, h('p', { class: 'small', i18n: 'auth.pinHint' })],
    actions: [
      { label: 'common.cancel', variant: 'white', onClick: () => m.close() },
      {
        label: 'common.save',
        onClick: async () => {
          const e = checkPin(np.input.value);
          np.setError(e);
          if (e) return;
          try {
            await api('POST', '/api/auth/change-pin', { password: pw.input.value, newPin: np.input.value });
            m.close();
            toast('auth.pinChanged', 'ok');
          } catch (err) {
            pw.setError(err instanceof ApiFail ? err.key : 'err.server');
          }
        },
      },
    ],
  });
}
