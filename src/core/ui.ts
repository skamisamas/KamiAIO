// Bộ UI dựng từ FullAsset (nút gỗ, khung, thẻ, icon pixel). Mọi chữ đi qua i18n.
import type { ButtonOpts, Child, ElProps, FieldOpts, UiKit } from '../shared/sdk-types.ts';
import { t } from './i18n.ts';
import { sfx } from './sfx.ts';

export function h(tag: string, props?: ElProps | null, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  if (props) {
    if (props.class) el.className = props.class;
    if (typeof props.style === 'string') el.setAttribute('style', props.style);
    else if (props.style) Object.assign(el.style, props.style);
    if (props.i18n) {
      el.dataset.i18n = props.i18n;
      if (props.i18nParams) el.dataset.i18nParams = JSON.stringify(props.i18nParams);
      el.textContent = t(props.i18n, props.i18nParams);
    }
    if (props.attrs) {
      for (const [k, v] of Object.entries(props.attrs)) {
        if (v === false || v === null || v === undefined) continue;
        el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    if (props.on) for (const [k, fn] of Object.entries(props.on)) el.addEventListener(k, fn as EventListener);
  }
  append(el, children);
  props?.ref?.(el);
  return el;
}

export function append(el: HTMLElement, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}

export function clear(el: HTMLElement): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export function icon(name: string, scale = 2): HTMLElement {
  const big = name.startsWith('big-');
  const img = h('img', {
    class: `ico ${big ? 'ico-big' : 'ico-px'}`,
    attrs: { src: `/assets/ui/icons/${name}.png`, alt: '', draggable: 'false' },
  }) as HTMLImageElement;
  if (!big) {
    img.style.setProperty('--s', String(scale));
    img.addEventListener('load', () => {
      img.style.width = `${img.naturalWidth * scale}px`;
      img.style.height = `${img.naturalHeight * scale}px`;
    });
  } else {
    img.style.width = img.style.height = `${scale * 12}px`;
  }
  return img;
}

export function button(o: ButtonOpts): HTMLButtonElement {
  const b = h('button', {
    class: `btn btn-${o.variant ?? 'wood'} btn-${o.size ?? 'md'}${o.label ? '' : ' btn-icon'}`,
    attrs: { type: 'button', disabled: o.disabled ?? false },
    on: o.onClick
      ? {
          click: (e) => {
            sfx(o.variant === 'red' ? 'confirm' : 'button-pressed');
            o.onClick!(e);
          },
        }
      : undefined,
  }) as HTMLButtonElement;
  if (o.icon) b.appendChild(icon(o.icon, o.size === 'sm' ? 2 : o.size === 'lg' ? 3 : 2));
  if (o.label) b.appendChild(h('span', { i18n: o.label, i18nParams: o.labelParams }));
  if (o.title) {
    b.dataset.i18nTitle = o.title;
    b.title = t(o.title);
    b.setAttribute('aria-label', t(o.title));
  }
  return b;
}

export function panel(children: Child[], variant: 'wood' | 'gray' | 'blue' | 'note' = 'wood', cls = ''): HTMLElement {
  return h('div', { class: `panel panel-${variant} ${cls}` }, ...children);
}

export function card(title: Child, body: Child[], variant: 'wood' | 'red' = 'wood', cls = ''): HTMLElement {
  return h('div', { class: `card card-${variant} ${cls}` }, h('div', { class: 'card-head' }, title), h('div', { class: 'card-body' }, ...body));
}

export function field(o: FieldOpts): { el: HTMLElement; input: HTMLInputElement; setError(key: string | null): void } {
  const input = h('input', {
    class: 'input',
    attrs: { type: o.type ?? 'text', autocomplete: o.autocomplete ?? 'off', maxlength: o.maxLength, inputmode: o.inputMode, spellcheck: 'false' },
  }) as HTMLInputElement;
  input.value = o.value ?? '';
  if (o.placeholder) {
    input.dataset.i18nPh = o.placeholder;
    input.placeholder = t(o.placeholder);
  }
  if (o.onInput) input.addEventListener('input', () => o.onInput!(input.value));
  if (o.onEnter) input.addEventListener('keydown', (e) => e.key === 'Enter' && o.onEnter!());
  const err = h('div', { class: 'field-err' });
  const el = h('label', { class: 'field' }, o.label ? h('span', { class: 'field-label', i18n: o.label }) : null, input, err);
  return {
    el,
    input,
    setError(key) {
      err.textContent = key ? t(key) : '';
      el.classList.toggle('has-err', !!key);
    },
  };
}

function textarea(o: { label?: string; value?: string; rows?: number; placeholder?: string; onInput?: (v: string) => void }) {
  const input = h('textarea', { class: 'input textarea', attrs: { rows: o.rows ?? 8, spellcheck: 'false' } }) as HTMLTextAreaElement;
  input.value = o.value ?? '';
  if (o.placeholder) {
    input.dataset.i18nPh = o.placeholder;
    input.placeholder = t(o.placeholder);
  }
  if (o.onInput) input.addEventListener('input', () => o.onInput!(input.value));
  return { el: h('label', { class: 'field' }, o.label ? h('span', { class: 'field-label', i18n: o.label }) : null, input), input };
}

function select(o: { label?: string; value: string; options: { value: string; label: string; raw?: boolean }[]; onChange: (v: string) => void }) {
  const s = h('select', { class: 'input select', on: { change: () => o.onChange(s.value) } }) as HTMLSelectElement;
  for (const op of o.options) {
    const opt = op.raw ? h('option', { attrs: { value: op.value } }, op.label) : h('option', { attrs: { value: op.value }, i18n: op.label });
    s.appendChild(opt);
  }
  s.value = o.value;
  return h('label', { class: 'field' }, o.label ? h('span', { class: 'field-label', i18n: o.label }) : null, s);
}

function checkbox(o: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  let v = o.checked;
  const box = h('span', { class: `check ${v ? 'on' : ''}` });
  const el = h(
    'button',
    {
      class: 'checkbox',
      attrs: { type: 'button', role: 'checkbox', 'aria-checked': String(v) },
      on: {
        click: () => {
          v = !v;
          sfx(v ? 'clicked-in' : 'clicked-out');
          box.classList.toggle('on', v);
          el.setAttribute('aria-checked', String(v));
          o.onChange(v);
        },
      },
    },
    box,
    h('span', { i18n: o.label }),
  );
  return el;
}

function slider(o: { label?: string; min: number; max: number; step?: number; value: number; format?: (v: number) => string; onInput: (v: number) => void }) {
  const out = h('span', { class: 'slider-val' }, o.format ? o.format(o.value) : String(o.value));
  const input = h('input', { class: 'slider', attrs: { type: 'range', min: o.min, max: o.max, step: o.step ?? 1 } }) as HTMLInputElement;
  input.value = String(o.value);
  input.addEventListener('input', () => {
    const v = Number(input.value);
    out.textContent = o.format ? o.format(v) : String(v);
    o.onInput(v);
  });
  return h('label', { class: 'field field-slider' }, o.label ? h('span', { class: 'field-label', i18n: o.label }) : null, h('div', { class: 'slider-row' }, input, out));
}

function progress(value: number) {
  const fill = h('div', { class: 'progress-fill' });
  const el = h('div', { class: 'progress' }, fill);
  const set = (v: number) => {
    fill.style.width = `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
  };
  set(value);
  return { el, set };
}

let toastBox: HTMLElement | null = null;
export function toast(key: string, kind: 'info' | 'ok' | 'error' = 'info', params?: Record<string, string | number>): void {
  if (!toastBox) {
    toastBox = h('div', { class: 'toasts', attrs: { 'aria-live': 'polite' } });
    document.body.appendChild(toastBox);
  }
  sfx(kind === 'error' ? 'warning' : kind === 'ok' ? 'success' : 'dialogue-blip');
  const el = h('div', { class: `toast toast-${kind}` }, icon(kind === 'error' ? 'cross' : kind === 'ok' ? 'tick' : 'star', 2), h('span', null, t(key, params)));
  toastBox.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3600);
  setTimeout(() => el.remove(), 4000);
}

export function modal(o: { title: string; body: Child[]; actions?: ButtonOpts[]; onClose?: () => void; wide?: boolean }) {
  const close = () => {
    sfx('menu-close');
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    o.onClose?.();
  };
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
  const acts = (o.actions ?? []).map((a) => button({ ...a, onClick: (e) => (a.onClick ? a.onClick(e) : close()) }));
  const box = h(
    'div',
    { class: `modal panel panel-wood ${o.wide ? 'modal-wide' : ''}`, attrs: { role: 'dialog', 'aria-modal': 'true' } },
    h('div', { class: 'modal-head' }, h('h2', { i18n: o.title }), button({ icon: 'cross', variant: 'ghost', size: 'sm', title: 'common.close', onClick: close })),
    h('div', { class: 'modal-body' }, ...o.body),
    acts.length ? h('div', { class: 'modal-actions' }, ...acts) : null,
  );
  const overlay = h('div', { class: 'overlay', on: { mousedown: (e) => e.target === overlay && close() } }, box);
  document.body.appendChild(overlay);
  sfx('menu-open');
  document.addEventListener('keydown', onKey);
  setTimeout(() => (box.querySelector('input,button.btn-wood,button') as HTMLElement | null)?.focus(), 30);
  return { close, el: box };
}

export function confirm(titleKey: string, bodyKey: string, params?: Record<string, string | number>): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title: titleKey,
      body: [h('p', { i18n: bodyKey, i18nParams: params })],
      actions: [
        { label: 'common.cancel', variant: 'white', onClick: () => m.close() },
        {
          label: 'common.ok',
          variant: 'red',
          onClick: () => {
            done = true;
            m.close();
          },
        },
      ],
      onClose: () => resolve(done),
    });
  });
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = h('input', { attrs: { type: 'file', accept }, style: 'display:none' }) as HTMLInputElement;
    input.addEventListener('change', () => {
      resolve(input.files?.[0] ?? null);
      input.remove();
    });
    input.addEventListener('cancel', () => {
      resolve(null);
      input.remove();
    });
    document.body.appendChild(input);
    input.click();
  });
}

/** Hiện văn bản hướng dẫn: dòng "# " = tiêu đề, "- " = gạch đầu dòng, dòng trống = đoạn mới. */
export function guide(key: string): HTMLElement {
  const box = h('div', { class: 'guide' });
  const render = () => {
    clear(box);
    let list: HTMLElement | null = null;
    for (const line of t(key).split('\n')) {
      if (line.startsWith('# ')) {
        list = null;
        box.appendChild(h('h3', null, line.slice(2)));
      } else if (line.startsWith('- ')) {
        if (!list) box.appendChild((list = h('ul')));
        list.appendChild(h('li', null, line.slice(2)));
      } else if (line.trim()) {
        list = null;
        box.appendChild(h('p', null, line));
      } else list = null;
    }
  };
  render();
  box.dataset.guide = key;
  return box;
}

export function empty(key: string, ic = 'note'): HTMLElement {
  return h('div', { class: 'empty' }, icon(ic, 5), h('p', { i18n: key }));
}

export const ui: UiKit = { h, icon, button, panel, card, field, textarea, select, checkbox, slider, progress, toast, modal, confirm, pickFile, guide, empty, sfx };
