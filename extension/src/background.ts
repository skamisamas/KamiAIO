// Service worker của plugin: giữ WebSocket tới KamiAIO (agent trên máy) khi có tab BandLab Studio mở,
// chuyển trạng thái phát từ BandLab lên app và lệnh từ app xuống BandLab.
import type { WsMessage } from '../../src/shared/contracts.ts';
import { CONNECTOR_NAME, DEFAULT_PORT, chunks, isTicketUrl, parsePort, wsUrl } from './logic.ts';
import { PORT_NAME, type FromBackground, type FromPage, type PopupRequest, type PopupStatus } from './messages.ts';

let agentPort = DEFAULT_PORT;
let ws: WebSocket | null = null;
let wsState: PopupStatus['agent'] = 'off';
let lastError: string | undefined;
let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let pingTimer: ReturnType<typeof setInterval> | undefined;
let closeTimer: ReturnType<typeof setTimeout> | undefined;
/** các tab Studio đang mở; tab cuối cùng gửi tin là tab nhận lệnh */
const tabs: chrome.runtime.Port[] = [];

const loaded = chrome.storage.local.get('port').then((v) => {
  agentPort = parsePort(v.port) ?? DEFAULT_PORT;
});

function send(m: WsMessage) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

function connectAgent() {
  clearTimeout(retryTimer);
  if (ws || !tabs.length) return;
  wsState = 'connecting';
  const sock = new WebSocket(wsUrl(agentPort));
  ws = sock;
  sock.onopen = () => {
    retry = 0;
    wsState = 'on';
    lastError = undefined;
    send({ type: 'hello', role: 'connector', name: CONNECTOR_NAME, version: chrome.runtime.getManifest().version });
    clearInterval(pingTimer);
    // hoạt động WebSocket giữ service worker MV3 không bị tắt
    pingTimer = setInterval(() => send({ type: 'ping' }), 20_000);
  };
  sock.onmessage = (e) => {
    let m: WsMessage;
    try {
      m = JSON.parse(String(e.data));
    } catch {
      return;
    }
    if (m.type === 'command' && m.target === CONNECTOR_NAME) void runCommand(m);
  };
  sock.onerror = () => {
    lastError = `KamiAIO is not running on port ${agentPort}`;
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    wsState = 'off';
    clearInterval(pingTimer);
    if (tabs.length) retryTimer = setTimeout(connectAgent, Math.min(10_000, 1000 * 2 ** retry++));
  };
}

function disconnectAgent() {
  clearTimeout(retryTimer);
  clearInterval(pingTimer);
  const s = ws;
  ws = null;
  wsState = 'off';
  s?.close();
}

function reply(id: string | undefined, ok: boolean, error?: string) {
  if (id) send({ type: 'result', id, ok, error });
}

async function runCommand(m: Extract<WsMessage, { type: 'command' }>) {
  const tab = tabs.at(-1);
  if (!tab) return reply(m.id, false, 'BandLab Studio is not open');
  const id = m.id ?? `x${Date.now()}`;
  const args = (m.args && typeof m.args === 'object' ? { ...(m.args as Record<string, unknown>) } : {}) as Record<string, unknown>;
  try {
    if ('url' in args) {
      if (!isTicketUrl(args.url, agentPort)) throw new Error('Bad file link');
      const r = await fetch(args.url);
      if (!r.ok) throw new Error(`Download failed (${r.status})`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      delete args.url;
      tab.postMessage({ type: 'file-begin', id, size: bytes.length } satisfies FromBackground);
      for (const c of chunks(bytes)) tab.postMessage({ type: 'file-chunk', id, offset: c.offset, data: c.data } satisfies FromBackground);
    }
    tab.postMessage({ type: 'command', id, command: m.command, args } satisfies FromBackground);
  } catch (e) {
    reply(m.id, false, e instanceof Error ? e.message : String(e));
  }
}

chrome.runtime.onConnect.addListener((p) => {
  if (p.name !== PORT_NAME) return;
  clearTimeout(closeTimer);
  tabs.push(p);
  p.onMessage.addListener((m: FromPage) => {
    // tab vừa gửi tin lên cuối danh sách
    const i = tabs.indexOf(p);
    if (i >= 0 && i !== tabs.length - 1) tabs.push(...tabs.splice(i, 1));
    if (m.type === 'transport') send({ type: 'transport', state: { source: CONNECTOR_NAME, sentAt: Date.now(), ...m.state } });
    else if (m.type === 'result') reply(m.id, m.ok, m.error);
  });
  p.onDisconnect.addListener(() => {
    const i = tabs.indexOf(p);
    if (i >= 0) tabs.splice(i, 1);
    // không còn tab Studio → ngắt sau 5 s (để tải lại trang không làm nhấp nháy)
    if (!tabs.length) closeTimer = setTimeout(disconnectAgent, 5000);
  });
  void loaded.then(connectAgent);
});

chrome.runtime.onMessage.addListener((req: PopupRequest, _sender, respond) => {
  void loaded.then(async () => {
    if (req.type === 'setPort') {
      const port = parsePort(req.port);
      if (port) {
        agentPort = port;
        await chrome.storage.local.set({ port });
        disconnectAgent();
        retry = 0;
        connectAgent();
      }
    }
    respond({ agent: wsState, port: agentPort, studioTabs: tabs.length, lastError } satisfies PopupStatus);
  });
  return true;
});
