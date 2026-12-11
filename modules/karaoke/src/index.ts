// Module Karaoke — điểm vào. Chỉ dùng KamiSDK + src/shared.
import type { KamiSDK, ModuleInstance } from '../../../src/shared/sdk-types.ts';
import { DISPLAY_CSS } from './display.ts';
import { renderLibrary } from './library.ts';
import { renderDisplayWindow, renderEditor } from './editor.ts';

const CSS = `
${DISPLAY_CSS}
.kt-preview { height: clamp(180px, 32vh, 340px); margin-bottom: 12px; border-style: solid; border-width: 8px;
  border-image: url('/assets/ui/slot.png') 30 fill / 8px stretch; }
.kt-preview .kd { border-radius: 4px; }
.kt-meta { margin-bottom: 12px; align-items: flex-start; }
.kt-meta .field { flex: 1; min-width: 200px; }
.kt-tabs { margin: 14px 0 10px; }
.kt-body { min-height: 200px; }
.kt-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 22px; }
.kt-lines { display: flex; flex-direction: column; gap: 4px; max-height: 440px; overflow-y: auto; padding-right: 6px; }
.kt-line { display: flex; align-items: center; gap: 6px; }
.kt-line .btn-sm { min-width: 0; padding: 0 4px 3px; font-size: 12px; }
.kt-num { width: 24px; text-align: right; flex: none; }
.kt-time { width: 104px; flex: none; min-height: 36px; padding: 2px 6px 6px; font-size: 14px; }
.kt-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; user-select: text; }
.kt-tapview { display: flex; flex-direction: column; gap: 6px; padding: 10px; border-style: solid; border-width: 10px;
  border-image: url('/assets/ui/panel-gray.png') 60 fill / 10px stretch; color: var(--ink); min-height: 240px; }
.kt-tapline { display: flex; gap: 10px; align-items: baseline; font-size: 18px; opacity: .55; }
.kt-tapline.done { opacity: .8; }
.kt-tapline.now { opacity: 1; font-size: 24px; color: var(--wood-dark); }
.kt-tapline .kt-time { width: 92px; border: 0; padding: 0; min-height: 0; }
.w-done { color: var(--red); }
.w-now { text-decoration: underline; }
.kt-bare { padding: 0 !important; height: 100vh; }
.kt-bare .kd { border-radius: 0; height: 100vh; }
.kp { margin-top: 4px; }
.kp .input.select { color: var(--ink); }
@media (max-width: 900px) { .kt-cols { grid-template-columns: 1fr; } }
`;

export default function activate(sdk: KamiSDK): ModuleInstance {
  if (!document.getElementById('kami-karaoke-css')) {
    const st = document.createElement('style');
    st.id = 'kami-karaoke-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  return {
    routes: {
      home: (el) => renderLibrary(sdk, el),
      song: (el, params) => renderEditor(sdk, el, params),
      display: (el, params) => renderDisplayWindow(sdk, el, params),
      guide: (el) => {
        el.append(
          sdk.ui.h('div', { class: 'page-head' },
            sdk.ui.button({ icon: 'arrow', variant: 'white', size: 'sm', title: 'common.back', onClick: () => sdk.nav.go('home') }),
            sdk.ui.icon('book', 3),
            sdk.ui.h('h1', { i18n: 'karaoke.guide.title' }),
          ),
          sdk.ui.panel([sdk.ui.guide('karaoke.guide.body')], 'note'),
        );
        (el.querySelector('.page-head .btn img') as HTMLImageElement | null)?.style.setProperty('transform', 'scaleX(-1)');
      },
    },
  };
}
