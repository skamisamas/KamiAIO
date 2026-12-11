// Macro của Bun: đóng page.ts thành một chuỗi JS (IIFE) lúc build exe / lúc chạy dev.
// Dùng: import { pageScript } from './bundle.ts' with { type: 'macro' };
// (Bun.build không gọi được trong macro → chạy CLI `bun build`.)
import { join } from 'node:path';

export function pageScript(): string {
  const r = Bun.spawnSync([process.execPath, 'build', join(import.meta.dir, 'page.ts'), '--target=browser', '--format=iife', '--minify'], { stderr: 'pipe' });
  if (r.exitCode !== 0) throw new Error(`bandlab page bundle failed: ${r.stderr.toString()}`);
  return r.stdout.toString();
}
