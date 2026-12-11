// Cầu nối (isolated world): trang BandLab ⇄ service worker của plugin.
import { Assembler } from './logic.ts';
import { CONTENT, PAGE, PORT_NAME, type FromBackground, type FromPage, type ToPage } from './messages.ts';

let port: chrome.runtime.Port | null = null;
const files = new Map<string, Assembler>();

function connect(): chrome.runtime.Port {
  const p = chrome.runtime.connect({ name: PORT_NAME });
  p.onMessage.addListener(onBackground);
  p.onDisconnect.addListener(() => {
    if (port === p) port = null;
    files.clear();
  });
  return p;
}

function toPage(m: ToPage, transfer: Transferable[] = []) {
  window.postMessage(m, location.origin, transfer);
}

function onBackground(m: FromBackground) {
  if (m.type === 'file-begin') {
    files.set(m.id, new Assembler(m.size));
  } else if (m.type === 'file-chunk') {
    files.get(m.id)?.add(m.offset, m.data);
  } else if (m.type === 'command') {
    const a = files.get(m.id);
    files.delete(m.id);
    if (a && !a.done()) return port?.postMessage({ source: PAGE, type: 'result', id: m.id, ok: false, error: 'File transfer incomplete' } satisfies FromPage);
    const buf = a ? (a.bytes.buffer as ArrayBuffer) : undefined;
    toPage({ source: CONTENT, type: 'command', id: m.id, command: m.command, args: m.args, file: buf }, buf ? [buf] : []);
  }
}

window.addEventListener('message', (e) => {
  const m = e.data as FromPage;
  if (e.source !== window || m?.source !== PAGE) return;
  try {
    (port ??= connect()).postMessage(m);
  } catch {
    // service worker vừa khởi động lại → nối lại một lần
    port = connect();
    port.postMessage(m);
  }
});
