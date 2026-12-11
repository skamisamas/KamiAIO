// Mở màn karaoke ra cửa sổ riêng:
// - "Ghim trên cùng": Document Picture-in-Picture (Chrome/Edge/Cốc Cốc 116+) → luôn nằm trên mọi cửa sổ, kéo mép đổi cỡ.
// - "Cửa sổ thường": popup trình duyệt, kéo mép đổi cỡ, nhận thời gian qua BroadcastChannel.
import type { KamiSDK } from '../../../src/shared/sdk-types.ts';
import { createDisplay, DISPLAY_CSS, type DisplayHandle } from './display.ts';
import type { Song } from './song.ts';

interface DocPiP {
  requestWindow(o: { width: number; height: number; disallowReturnToOpener?: boolean }): Promise<Window>;
  window: Window | null;
}

export function pipSupported(): boolean {
  return 'documentPictureInPicture' in window;
}

let pipWin: Window | null = null;
let pipDisplay: DisplayHandle | null = null;

/** Mở cửa sổ ghim; trả về DisplayHandle để trang hiện tại cập nhật mỗi khung hình. */
export async function openPinned(song: Song, videoUrl: string | null, size: { w: number; h: number }): Promise<DisplayHandle | null> {
  const dpip = (window as unknown as { documentPictureInPicture?: DocPiP }).documentPictureInPicture;
  if (!dpip) return null;
  if (pipWin && !pipWin.closed) pipWin.close();
  const win = await dpip.requestWindow({ width: size.w, height: size.h });
  pipWin = win;
  const doc = win.document;
  // chép font + CSS sang cửa sổ mới
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules).map((r) => r.cssText).join('\n');
      const st = doc.createElement('style');
      st.textContent = css;
      doc.head.appendChild(st);
    } catch {
      if (sheet.href) {
        const link = doc.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        doc.head.appendChild(link);
      }
    }
  }
  const st = doc.createElement('style');
  st.textContent = `${DISPLAY_CSS}\nhtml,body{margin:0;height:100%;background:#000;overflow:hidden}.kd{border-radius:0}`;
  doc.head.appendChild(st);
  doc.title = song.title || 'Karaoke';
  const d = createDisplay(doc);
  d.setSong(song, videoUrl);
  doc.body.appendChild(d.el);
  pipDisplay = d;
  win.addEventListener('pagehide', () => {
    d.destroy();
    if (pipDisplay === d) pipDisplay = null;
    pipWin = null;
  });
  return d;
}

export function pinnedDisplay(): DisplayHandle | null {
  return pipWin && !pipWin.closed ? pipDisplay : null;
}

export function closePinned(): void {
  pipWin?.close();
}

/** Cửa sổ thường (popup) chạy route display của module. */
export function openWindow(sdk: KamiSDK, folder: string, size: { w: number; h: number }): void {
  const url = sdk.nav.url('display', { song: folder, bare: '1' });
  const w = window.open(url, `kami-karaoke-${folder}`, `popup=yes,width=${size.w},height=${size.h}`);
  if (!w) sdk.ui.toast('karaoke.err.popupBlocked', 'error');
}
