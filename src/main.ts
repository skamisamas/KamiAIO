// Khởi động app: cài đặt lần đầu → kiểm mạng → đăng nhập → PIN → khung app.
import { loadLang, t } from './core/i18n.ts';
import { h, button, panel, icon } from './core/ui.ts';
import { getLang } from './app/api.ts';
import { hub } from './app/hub.ts';
import { loadModules } from './app/modules.ts';
import { current, refresh, startPolling, statusChanged } from './app/session.ts';
import { renderSetup } from './features/setup/index.ts';
import { renderAuth, renderPin } from './features/auth/index.ts';
import { renderShell } from './features/shell/index.ts';
import { registerStore } from './features/store/index.ts';
import { registerSettings } from './features/settings/index.ts';
import { api } from './app/api.ts';

const root = document.getElementById('root')!;
type Stage = 'setup' | 'offline' | 'auth' | 'pin' | 'app' | 'agent-down';
let stage: Stage | null = null;
let shellCleanup: (() => void) | null = null;

function offlineScreen(key: string) {
  root.replaceChildren(
    h('div', { class: 'center-screen' },
      panel([h('div', { class: 'auth-box', style: 'text-align:center;align-items:center' },
        icon('wifi-off', 6),
        h('h1', { i18n: 'offline.title' }),
        h('p', { i18n: key }),
        button({ label: 'offline.retry', icon: 'sync', onClick: () => void decide(true) }),
      )], 'wood'),
    ),
  );
}

async function decide(force = false): Promise<void> {
  let st;
  try {
    st = await refresh();
  } catch {
    if (stage !== 'agent-down') {
      stage = 'agent-down';
      shellCleanup?.();
      shellCleanup = null;
      offlineScreen('offline.agentDown');
    }
    return;
  }
  const setup = await api<{ firstRun: boolean }>('GET', '/api/setup');
  const next: Stage = setup.firstRun ? 'setup' : !st.online ? 'offline' : !st.loggedIn ? 'auth' : !st.unlocked ? 'pin' : 'app';
  if (next === stage && !force) return;
  shellCleanup?.();
  shellCleanup = null;
  stage = next;
  document.title = st.appConfig?.brandName ?? 'KamiAIO';
  switch (next) {
    case 'setup':
      return renderSetup(root, () => void decide(true));
    case 'offline':
      return offlineScreen('offline.body');
    case 'auth':
      return renderAuth(root, () => void decide(true));
    case 'pin':
      return renderPin(root, () => void decide(true), st.user?.username ?? '');
    case 'app':
      await loadModules();
      shellCleanup = renderShell(root);
  }
}

async function boot() {
  try {
    const st = await refresh();
    await loadLang(st.lang, getLang);
  } catch {
    await loadLang('en', async () => ({})).catch(() => undefined);
  }
  registerStore();
  registerSettings();
  hub.connect();
  startPolling();
  // mất mạng / bị khoá / đăng xuất ở nơi khác → chuyển màn ngay
  statusChanged.on((s) => {
    const want = !s.online ? 'offline' : !s.loggedIn ? 'auth' : !s.unlocked ? 'pin' : 'app';
    if (stage === 'app' && want !== 'app') void decide();
    if (stage === 'offline' && s.online) void decide();
  });
  await decide(true);
  void current;
  void t;
}

void boot();
