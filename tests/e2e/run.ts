// E2E app KamiAIO (Godot): chạy agent thử (host chạy kèm, thư mục tạm) + app Godot từ mã nguồn dưới xvfb,
// kịch bản tests/godot/e2e.gd tự bấm qua các màn và chụp ảnh vào tests/e2e/out/.
// Chạy: bun tests/e2e/run.ts   (cần godot 4.8 trong PATH hoặc $GODOT, và xvfb-run)
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startAgent } from '../../agent/index.ts';
import type { AgentConfig } from '../../agent/config.ts';

const ROOT = join(import.meta.dir, '..', '..');
const OUT = join(import.meta.dir, 'out');
const GODOT = process.env.GODOT ?? 'godot';
const SCRIPT = process.env.KAMI_E2E_SCRIPT ?? join(ROOT, 'tests', 'godot', 'e2e.gd');

export interface RunOptions {
  script?: string;
  prepare?: (home: string) => void;
  /** chạy trên màn hình đang có ($DISPLAY, vd. cả bài test chạy dưới xvfb-run cùng trình duyệt) thay vì xvfb riêng */
  inheritDisplay?: boolean;
  /** việc chạy song song với app (vd. nối Playwright vào trình duyệt agent mở); trả danh sách lỗi */
  during?: (ctx: { home: string; agentUrl: string; done: () => boolean; fixtures: string }) => Promise<string[]>;
  timeoutSec?: number;
  /** cài sẵn mọi module trong modules/ (kể cả module chỉ có trên kho), không chỉ Karaoke */
  allModules?: boolean;
  /** tạo thêm file thử trong thư mục fixtures */
  fixtures?: (dir: string) => void;
  /** biến môi trường thêm cho app (vd. LANG=vi_VN.UTF-8 để thử chọn ngôn ngữ theo máy) */
  env?: Record<string, string>;
  /** host_url của agent (mặc định "embedded" = host thử chạy kèm) */
  hostUrl?: string;
}

export async function runApp(opts: RunOptions = {}): Promise<boolean> {
  mkdirSync(OUT, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), 'kami-e2e-'));
  const home = join(tmp, 'Documents', 'KamiAIO');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.txt'), 'port = 0\n');
  const install = join(tmp, 'install');
  mkdirSync(join(install, 'modules'), { recursive: true });
  cpSync(join(ROOT, 'lang'), join(install, 'lang'), { recursive: true });
  for (const id of opts.allModules ? readdirSync(join(ROOT, 'modules')).filter((d) => existsSync(join(ROOT, 'modules', d, 'manifest.json'))) : ['karaoke']) {
    cpSync(join(ROOT, 'modules', id), join(install, 'modules', id), { recursive: true });
  }
  if (existsSync(join(ROOT, 'dist', 'KamiAIO', 'packages'))) cpSync(join(ROOT, 'dist', 'KamiAIO', 'packages'), join(install, 'packages'), { recursive: true });
  opts.prepare?.(home);
  // tệp thử cho karaoke: lời LRC + video 8 giây (hình thử + tiếng 440 Hz)
  const fixtures = join(tmp, 'fixtures');
  mkdirSync(fixtures, { recursive: true });
  writeFileSync(
    join(fixtures, 'Demo Song.lrc'),
    '[ti:Demo Song]\n[ar:KamiAIO]\n[00:00.50]Sing along with Kami\n[00:02.00]Every word lights up\n[00:03.50]Right on the beat\n[00:05.00]Until the very end\n',
  );
  const ff = Bun.spawnSync(['ffmpeg', '-hide_banner', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '8', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', join(fixtures, 'demo.mp4')]);
  if (ff.exitCode !== 0) console.warn('ffmpeg could not make the test video; karaoke video steps will fail');
  opts.fixtures?.(fixtures);
  const cfg: AgentConfig = {
    homeDir: home, configFile: join(home, 'config.txt'), dataDir: home, installDir: install, port: 0,
    hostUrl: opts.hostUrl ?? 'embedded', lang: 'en', browser: 'default', ffmpegPath: 'ffmpeg', audioSampleRate: 44100, mp3Bitrate: '128k',
  };
  const agent = await startAgent(cfg);
  const result = join(OUT, 'result.txt');
  rmSync(result, { force: true });
  try {
    const limit = String(opts.timeoutSec ?? 220);
    const godot = ['timeout', limit, GODOT, '--path', join(ROOT, 'app'), '--rendering-driver', 'opengl3', '--resolution', '1366x800', '--audio-driver', 'Dummy'];
    const cmd = opts.inheritDisplay && process.env.DISPLAY ? godot : ['xvfb-run', '-a', '-s', '-screen 0 1366x800x24', ...godot];
    const p = Bun.spawn(cmd, {
      env: { ...process.env, KAMI_AGENT_URL: agent.url, KAMI_E2E: opts.script ?? SCRIPT, KAMI_SHOTS: OUT, KAMI_E2E_HOME: home, KAMI_PREFS_FILE: join(home, 'app-settings.cfg'), KAMI_INSTANCE_FILE: join(home, 'instance.txt'), KAMI_E2E_FIXTURES: fixtures, ...(opts.env ?? {}) },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const timer = setTimeout(() => p.kill(), (Number(limit) + 20) * 1000);
    let finished = false;
    const side = opts.during ? opts.during({ home, agentUrl: agent.url, done: () => finished, fixtures }).catch((e) => [String(e)]) : Promise.resolve([] as string[]);
    const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
    clearTimeout(timer);
    await p.exited;
    finished = true;
    const sideProblems = await side;
    const lines = `${out}\n${err}`.split('\n').filter((l) => /^(ok|FAIL)|e2e done|SCRIPT ERROR|ERROR:|at: /.test(l));
    console.log(lines.join('\n'));
    const res = existsSync(result) ? readFileSync(result, 'utf8') : 'no result (app crashed?)';
    const scriptErrors = lines.filter((l) => l.startsWith('SCRIPT ERROR'));
    if (sideProblems.length) console.error(`\ntest side problems:\n- ${sideProblems.join('\n- ')}`);
    if (res !== 'OK' || scriptErrors.length || sideProblems.length) {
      console.error(`\n--- app output (tail) ---\n${`${out}\n${err}`.split('\n').slice(-60).join('\n')}`);
      console.error(`\ne2e FAILED:\n${res}\n${scriptErrors.join('\n')}`);
      return false;
    }
    return true;
  } finally {
    agent.bandlab.killBrowser();
    agent.stop();
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const ok = await runApp();
  console.log(ok ? 'e2e ok' : 'e2e failed');
  process.exit(ok ? 0 : 1);
}
