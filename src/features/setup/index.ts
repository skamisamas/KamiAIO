// Lần chạy đầu: chọn ngôn ngữ + thư mục lưu file (mặc định Documents/KamiAIO).
import { h, button, field, panel, icon } from '../../core/ui.ts';
import { loadLang } from '../../core/i18n.ts';
import { ui } from '../../core/ui.ts';
import { api, getLang } from '../../app/api.ts';

interface SetupInfo {
  firstRun: boolean;
  homeDir: string;
  dataDir: string;
  lang: string;
}

export async function renderSetup(root: HTMLElement, onDone: () => void): Promise<void> {
  const info = await api<SetupInfo>('GET', '/api/setup');
  const langs = await api<{ current: string; list: { code: string; name: string }[] }>('GET', '/api/lang');
  let lang = info.lang;
  const folder = field({ label: 'setup.folder', value: info.dataDir });
  const draw = () => {
    root.replaceChildren(
      h(
        'div',
        { class: 'center-screen' },
        h('div', { class: 'auth-stack' },
        h('img', { class: 'auth-logo', attrs: { src: '/assets/ui/brand/logo-wide.png', alt: 'KamiAIO', draggable: 'false' } }),
        panel(
          [
            h('div', { class: 'auth-box' },
              h('div', { class: 'auth-title' }, icon('star', 3), h('h1', { i18n: 'setup.title' })),
              h('p', { i18n: 'setup.intro' }),
              ui.select({
                label: 'setup.language',
                value: lang,
                options: langs.list.map((l) => ({ value: l.code, label: l.name, raw: true })),
                onChange: async (v) => {
                  lang = v;
                  await loadLang(v, getLang);
                  const keep = folder.input.value;
                  draw();
                  folder.input.value = keep;
                },
              }),
              folder.el,
              h('p', { class: 'small muted', i18n: 'setup.folderHint' }),
              button({
                label: 'setup.start',
                size: 'lg',
                icon: 'play',
                onClick: async () => {
                  try {
                    await api('POST', '/api/setup', { lang, dataDir: folder.input.value });
                    onDone();
                  } catch {
                    folder.setError('setup.err.folder');
                  }
                },
              }),
            ),
          ],
          'wood',
        ),
        ),
      ),
    );
  };
  draw();
}
