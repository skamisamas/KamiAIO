// Cửa sổ nhỏ khi bấm icon plugin: trạng thái kết nối + đổi cổng.
import { parsePort } from './logic.ts';
import type { PopupRequest, PopupStatus } from './messages.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const msg = (k: string, sub?: string) => chrome.i18n.getMessage(k, sub) || k;
for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = msg(el.dataset.i18n!);

const port = $<HTMLInputElement>('port');
const err = $<HTMLParagraphElement>('err');
let edited = false;
port.addEventListener('input', () => (edited = true));

function ask(req: PopupRequest): Promise<PopupStatus> {
  return chrome.runtime.sendMessage(req);
}

function show(s: PopupStatus) {
  const idle = s.studioTabs === 0;
  $('agentDot').className = `dot ${s.agent === 'on' ? 'on' : s.agent === 'connecting' ? 'wait' : ''}`;
  $('agentText').textContent = idle ? msg('agentIdle') : msg(s.agent === 'on' ? 'agentOn' : s.agent === 'connecting' ? 'agentConnecting' : 'agentOff');
  $('studioDot').className = `dot ${idle ? '' : 'on'}`;
  $('studioText').textContent = idle ? msg('studioOff') : msg('studioOn', String(s.studioTabs));
  err.hidden = !(s.lastError && s.agent !== 'on' && !idle);
  err.textContent = s.lastError ?? '';
  if (!edited) port.value = String(s.port);
}

async function refresh() {
  show(await ask({ type: 'status' }));
}

$('save').addEventListener('click', async () => {
  const p = parsePort(port.value);
  if (!p) {
    err.hidden = false;
    err.textContent = msg('badPort');
    return;
  }
  edited = false;
  show(await ask({ type: 'setPort', port: p }));
});
$('open').addEventListener('click', () => void chrome.tabs.create({ url: 'https://www.bandlab.com/studio' }));

void refresh();
setInterval(refresh, 1000);
