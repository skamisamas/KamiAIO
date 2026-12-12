// E2E "Comfort" (0.6.0): kịch bản tests/godot/comfort.gd (tour, Ctrl+K, phím tắt, thả file, Cài đặt, hoàn tác Karaoke,
// phóng to, cửa sổ 455 px). Trong lúc chạy, mở bản KamiAIO thứ hai kèm một file lời: bản thứ hai phải chuyển file sang bản
// đang chạy rồi tự thoát. Lượt 2 (tiếng Việt): máy đặt LANG=vi → màn cài đặt tự chọn tiếng Việt; ảnh các trang tiếng Việt.
// Chạy: bun tests/e2e/comfort.ts [--only=en|vi]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runApp } from './run.ts';

const ROOT = join(import.meta.dir, '..', '..');
const GODOT = process.env.GODOT ?? 'godot';
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const ff = (args: string[]) => Bun.spawnSync(['ffmpeg', '-v', 'error', '-y', ...args]).exitCode === 0;

function fixtures(dir: string) {
  ff(['-f', 'lavfi', '-i', 'sine=f=220:d=4', '-ar', '44100', join(dir, 'mix.wav')]);
  ff(['-f', 'lavfi', '-i', 'sine=f=440:d=3', '-ar', '44100', join(dir, 'loop.wav')]);
  writeFileSync(join(dir, 'notes.xyz'), 'not audio');
  writeFileSync(join(dir, 'Second Song.lrc'), '[ti:Second Song]\n[00:01.00]Sing along with Kami\n[00:03.00]<00:03.00>Every <00:03.50>word\n');
}

function prepare(home: string) {
  const dir = join(home, 'Karaoke', 'Demo Song');
  mkdirSync(dir, { recursive: true });
  const lines = [
    [0.5, 'Sing along with Kami'],
    [2.5, 'Every word lights up'],
  ].map(([t, text]) => ({ t, text, end: null, words: null }));
  writeFileSync(join(dir, 'song.json'), JSON.stringify({ version: 1, title: 'Demo Song', artist: 'KamiAIO', lyrics: { lines, offset_ms: 0 }, offset_ms: 0, media: {}, created_at: 0, updated_at: 0 }, null, 2));
}

/** Đợi app báo sẵn sàng rồi chạy bản thứ hai với file lời; bản thứ hai phải tự thoát mã 0 trong 20 giây. */
async function secondInstance(ctx: { home: string; done: () => boolean; fixtures: string }): Promise<string[]> {
  const ready = join(ctx.home, 'second-ready.txt');
  while (!existsSync(ready)) {
    if (ctx.done()) return ['app ended before the second-instance step'];
    await Bun.sleep(300);
  }
  const p = Bun.spawn(['timeout', '30', GODOT, '--headless', '--path', join(ROOT, 'app'), '--audio-driver', 'Dummy', '--', join(ctx.fixtures, 'Second Song.lrc')], {
    env: { ...process.env, KAMI_INSTANCE_FILE: join(ctx.home, 'instance.txt'), KAMI_PREFS_FILE: join(ctx.home, 'second-settings.cfg'), KAMI_AGENT_URL: 'http://127.0.0.1:9/' },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const t0 = Date.now();
  const code = await p.exited;
  const problems: string[] = [];
  if (code !== 0) problems.push(`second instance exited with ${code}: ${(await new Response(p.stderr).text()).slice(-400)}`);
  if (Date.now() - t0 > 20000) problems.push('second instance took too long to hand over');
  return problems;
}

let ok = true;
if (only !== 'vi') {
  ok = (await runApp({ script: join(ROOT, 'tests', 'godot', 'comfort.gd'), allModules: true, fixtures, prepare, timeoutSec: 300, env: { KAMI_E2E_TOUR: '1', LANG: 'en_US.UTF-8' }, during: secondInstance })) && ok;
}
if (only !== 'en') {
  ok = (await runApp({ script: join(ROOT, 'tests', 'godot', 'comfort.gd'), allModules: true, fixtures, prepare, timeoutSec: 240, env: { KAMI_E2E_TOUR: '1', KAMI_E2E_LANG: 'vi', LANG: 'vi_VN.UTF-8', LC_ALL: 'vi_VN.UTF-8' } })) && ok;
}
console.log(ok ? 'comfort e2e ok' : 'comfort e2e failed');
process.exit(ok ? 0 : 1);
