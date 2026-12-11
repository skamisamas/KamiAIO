// Mở trình duyệt / thư mục trên máy người dùng.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const WIN_BROWSERS: Record<string, string[]> = {
  chrome: ['Google\\Chrome\\Application\\chrome.exe'],
  edge: ['Microsoft\\Edge\\Application\\msedge.exe'],
  coccoc: ['CocCoc\\Browser\\Application\\browser.exe'],
};

function findWinBrowser(name: string): string | null {
  const roots = [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env['LOCALAPPDATA']].filter(Boolean) as string[];
  for (const rel of WIN_BROWSERS[name] ?? []) for (const r of roots) if (existsSync(join(r, rel))) return join(r, rel);
  return null;
}

function spawnQuiet(cmd: string[]) {
  try {
    Bun.spawn(cmd, { stdout: 'ignore', stderr: 'ignore', stdin: 'ignore' }).unref();
  } catch (e) {
    console.warn('[open] failed', cmd[0], (e as Error).message);
  }
}

export function openUrl(url: string, browser = 'default'): void {
  if (process.platform === 'win32') {
    const b = browser.toLowerCase();
    const exe = b === 'default' ? null : existsSync(browser) ? browser : findWinBrowser(b);
    // --app mở thành cửa sổ riêng gọn như app
    if (exe) return spawnQuiet([exe, `--app=${url}`]);
    return spawnQuiet(['rundll32', 'url.dll,FileProtocolHandler', url]);
  }
  if (process.platform === 'darwin') return spawnQuiet(['open', url]);
  spawnQuiet(['xdg-open', url]);
}

export function openFolder(path: string): void {
  if (process.platform === 'win32') return spawnQuiet(['explorer', path]);
  if (process.platform === 'darwin') return spawnQuiet(['open', path]);
  spawnQuiet(['xdg-open', path]);
}
