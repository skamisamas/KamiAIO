// Đăng nhập / đăng ký / nhập PIN / quên PIN.
import { h, button, field, panel, icon, toast, modal, clear } from '../../core/ui.ts';
import { t } from '../../core/i18n.ts';
import { checkEmail, checkPassword, checkPin, checkUsername } from '../../shared/validate.ts';
import { api, ApiFail } from '../../app/api.ts';
import { sfx } from '../../core/sfx.ts';

function shell(children: (Node | null)[]): HTMLElement {
  return h('div', { class: 'center-screen' }, h('div', { class: 'auth-stack' }, authLogo(), panel([h('div', { class: 'auth-box' }, ...children)], 'wood')));
}

export function authLogo(): HTMLElement {
  return h('img', { class: 'auth-logo', attrs: { src: '/assets/ui/brand/logo-wide.png', alt: 'KamiAIO', draggable: 'false' } });
}

function title(key: string, ic: string): HTMLElement {
  return h('div', { class: 'auth-title' }, icon(ic, 3), h('h1', { i18n: key }));
}

function errKey(e: unknown): string {
  return e instanceof ApiFail ? e.key : 'err.server';
}

export function renderAuth(root: HTMLElement, onDone: () => void, mode: 'login' | 'register' = 'login'): void {
  if (mode === 'login') {
    const login = field({ label: 'auth.login', autocomplete: 'username', placeholder: 'auth.loginPh' });
    const pass = field({ label: 'auth.password', type: 'password', autocomplete: 'current-password' });
    const submit = async () => {
      login.setError(null);
      pass.setError(null);
      if (!login.input.value.trim()) return login.setError('auth.err.required');
      if (!pass.input.value) return pass.setError('auth.err.required');
      btn.disabled = true;
      try {
        await api('POST', '/api/auth/login', { login: login.input.value.trim(), password: pass.input.value });
        onDone();
      } catch (e) {
        pass.setError(errKey(e));
      } finally {
        btn.disabled = false;
      }
    };
    pass.input.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
    const btn = button({ label: 'auth.signIn', size: 'lg', onClick: submit });
    root.replaceChildren(
      shell([
        title('auth.welcome', 'user'),
        login.el,
        pass.el,
        btn,
        h('div', { class: 'auth-switch' }, h('span', { i18n: 'auth.noAccount' }), ' ', h('button', { class: 'linkbtn', i18n: 'auth.createAccount', on: { click: () => renderAuth(root, onDone, 'register') } })),
      ]),
    );
    setTimeout(() => login.input.focus(), 50);
    return;
  }

  const email = field({ label: 'auth.email', type: 'email', autocomplete: 'email' });
  const user = field({ label: 'auth.username', autocomplete: 'username', maxLength: 20, placeholder: 'auth.usernamePh' });
  const pass = field({ label: 'auth.password', type: 'password', autocomplete: 'new-password', placeholder: 'auth.passwordPh' });
  const pass2 = field({ label: 'auth.password2', type: 'password', autocomplete: 'new-password' });
  const pin = field({ label: 'auth.pin', type: 'password', inputMode: 'numeric', maxLength: 6, placeholder: 'auth.pinPh' });
  const submit = async () => {
    const checks: [ReturnType<typeof field>, string | null][] = [
      [email, checkEmail(email.input.value)],
      [user, checkUsername(user.input.value)],
      [pass, checkPassword(pass.input.value)],
      [pass2, pass.input.value === pass2.input.value ? null : 'auth.err.passwordMatch'],
      [pin, checkPin(pin.input.value)],
    ];
    let bad = false;
    for (const [f, e] of checks) {
      f.setError(e);
      bad ||= !!e;
    }
    if (bad) return;
    btn.disabled = true;
    try {
      await api('POST', '/api/auth/register', { email: email.input.value.trim(), username: user.input.value, password: pass.input.value, pin: pin.input.value });
      toast('auth.registered', 'ok');
      onDone();
    } catch (e) {
      const k = errKey(e);
      (k === 'auth.err.emailTaken' ? email : k === 'auth.err.usernameTaken' ? user : pin).setError(k);
    } finally {
      btn.disabled = false;
    }
  };
  const btn = button({ label: 'auth.createAccount', size: 'lg', onClick: submit });
  root.replaceChildren(
    shell([
      title('auth.registerTitle', 'user'),
      email.el,
      user.el,
      pass.el,
      pass2.el,
      pin.el,
      h('p', { class: 'small muted', i18n: 'auth.pinHint' }),
      btn,
      h('div', { class: 'auth-switch' }, h('span', { i18n: 'auth.haveAccount' }), ' ', h('button', { class: 'linkbtn', i18n: 'auth.signIn', on: { click: () => renderAuth(root, onDone, 'login') } })),
    ]),
  );
}

/** Màn nhập PIN 6 số (bàn phím số + gõ phím). */
export function renderPin(root: HTMLElement, onDone: () => void, username: string): void {
  let pin = '';
  let busy = false;
  const dots = h('div', { class: 'pin-dots' });
  const msg = h('p', { class: 'field-err', style: 'text-align:center;min-height:20px' });
  const drawDots = () => {
    clear(dots);
    for (let i = 0; i < 6; i++) dots.appendChild(h('div', { class: `pin-dot ${i < pin.length ? 'on' : ''}` }, i < pin.length ? '*' : ''));
  };
  const submit = async () => {
    if (busy) return;
    busy = true;
    try {
      await api('POST', '/api/auth/pin', { pin });
      sfx('unlock');
      cleanup();
      onDone();
    } catch (e) {
      sfx('failure');
      pin = '';
      drawDots();
      const data = e instanceof ApiFail ? e.data : {};
      msg.textContent = t(errKey(e), { tries: String(data.triesLeft ?? ''), sec: String(data.retryAfterSec ?? '') });
    } finally {
      busy = false;
    }
  };
  const press = (d: string) => {
    if (busy) return;
    msg.textContent = '';
    sfx(d === 'del' ? 'clicked-out' : 'clicked-in');
    if (d === 'del') pin = pin.slice(0, -1);
    else if (pin.length < 6) pin += d;
    drawDots();
    if (pin.length === 6) void submit();
  };
  const onKey = (e: KeyboardEvent) => {
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') press('del');
  };
  const cleanup = () => document.removeEventListener('keydown', onKey);
  document.addEventListener('keydown', onKey);
  const pad = h('div', { class: 'pinpad' });
  for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'forgot', '0', 'del']) {
    if (k === 'del') pad.appendChild(button({ icon: 'arrow', variant: 'white', title: 'auth.delete', onClick: () => press('del') })).classList.add('flip-icon');
    else if (k === 'forgot') pad.appendChild(button({ icon: 'lock', variant: 'white', title: 'auth.forgotPin', onClick: () => forgotPin() }));
    else pad.appendChild(button({ label: '', variant: 'white', onClick: () => press(k) }));
    if (/^\d$/.test(k)) (pad.lastChild as HTMLElement).appendChild(document.createTextNode(k));
  }
  drawDots();
  root.replaceChildren(
    shell([
      title('auth.pinTitle', 'lock'),
      h('p', { style: 'text-align:center', i18n: 'auth.pinFor', i18nParams: { name: username } }),
      dots,
      msg,
      pad,
      h('div', { class: 'auth-switch' }, h('button', {
        class: 'linkbtn', i18n: 'auth.signOut',
        on: { click: async () => { cleanup(); await api('POST', '/api/auth/logout', {}); location.reload(); } },
      })),
    ]),
  );

  function forgotPin() {
    const pw = field({ label: 'auth.password', type: 'password' });
    const np = field({ label: 'auth.newPin', type: 'password', inputMode: 'numeric', maxLength: 6 });
    const m = modal({
      title: 'auth.forgotPin',
      body: [h('p', { i18n: 'auth.forgotPinHint' }), pw.el, np.el],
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
              pw.setError(errKey(err));
            }
          },
        },
      ],
    });
  }
}
