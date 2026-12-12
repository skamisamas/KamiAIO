// E2E "Live" (0.7.0): kịch bản tests/godot/live.gd. Host thử chạy kèm có sẵn bản phát hành giả 9.9.9 trong
// <data_dir>/releases → app báo bản mới khi mở, Cài đặt → Cập nhật tải về (agent kiểm sha256) và "cài" ở chế độ chạy thử
// (KAMI_UPDATE_DRY_RUN=1, không chạy file). Lượt 2 tiếng Việt. Lượt 3: host http:// lạ → app từ chối, báo rõ.
// Chạy: bun tests/e2e/live.ts [--only=en|vi|insecure]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runApp } from './run.ts';

const ROOT = join(import.meta.dir, '..', '..');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
process.env.KAMI_UPDATE_DRY_RUN = '1';

function prepare(home: string) {
  const rel = join(home, '.kami', 'testhost', 'releases');
  mkdirSync(rel, { recursive: true });
  // "bộ cài" giả 300 KB (không phải exe thật; agent không chạy nó vì đang chạy thử)
  writeFileSync(join(rel, 'KamiAIO-Setup-9.9.9.exe'), Buffer.alloc(300 * 1024, 7));
  writeFileSync(join(rel, '9.9.9.txt'), 'Faster karaoke export\nNew Tempo & Key presets\n');
}

const script = join(ROOT, 'tests', 'godot', 'live.gd');
let ok = true;
if (!only || only === 'en') ok = (await runApp({ script, prepare, timeoutSec: 200, env: { KAMI_E2E_UPDATE: '1', LANG: 'en_US.UTF-8' } })) && ok;
if (!only || only === 'vi') ok = (await runApp({ script, prepare, timeoutSec: 200, env: { KAMI_E2E_UPDATE: '1', KAMI_E2E_LANG: 'vi', LANG: 'vi_VN.UTF-8', LC_ALL: 'vi_VN.UTF-8' } })) && ok;
if (!only || only === 'insecure') ok = (await runApp({ script, hostUrl: 'http://example.com', timeoutSec: 90, env: { KAMI_E2E_MODE: 'insecure', LANG: 'en_US.UTF-8' } })) && ok;
console.log(ok ? 'live e2e ok' : 'live e2e failed');
process.exit(ok ? 0 : 1);
