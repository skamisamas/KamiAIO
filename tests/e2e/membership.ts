// E2E "Membership" (0.8.0): kịch bản tests/godot/membership.gd trên host thử có giờ tua được (KAMI_FAKE_NOW_FILE),
// heartbeat 5 giây, SePay thử (khoá webhook giả), admin_key thử. Lượt en + vi. Ảnh: tests/e2e/out/9*.png.
// Chạy: bun tests/e2e/membership.ts [--only=en|vi]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { runApp } from './run.ts';

const ROOT = join(import.meta.dir, '..', '..');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const adminKey = randomBytes(24).toString('hex');

async function pass(lang: 'en' | 'vi'): Promise<boolean> {
  const tmp = join(ROOT, 'tests', 'e2e', 'out', `.membership-${lang}`);
  mkdirSync(tmp, { recursive: true });
  // agent chạy trong tiến trình này: host thử đọc các biến này lúc khởi động
  process.env.KAMI_FAKE_NOW_FILE = join(tmp, 'now.txt');
  process.env.KAMI_E2E_HOST_FILE = join(tmp, 'host.txt');
  writeFileSync(process.env.KAMI_FAKE_NOW_FILE, '0');
  const prepare = (home: string) => {
    mkdirSync(join(home, '.kami'), { recursive: true });
    writeFileSync(
      join(home, '.kami', 'testhost-config.txt'),
      [
        'heartbeat_sec = 5', 'session_days = 365', 'pin_unlock_hours = 720', `admin_key = ${adminKey}`,
        'sepay_webhook_key = e2e-webhook-key', 'sepay_bank = MBBank', 'sepay_account_number = 0000000000', 'sepay_account_name = KAMIAIO TEST',
        'order_prefix = KAMI', '',
      ].join('\n'),
    );
  };
  const env: Record<string, string> = { KAMI_E2E_ADMIN_KEY: adminKey, KAMI_FAKE_NOW_FILE: process.env.KAMI_FAKE_NOW_FILE, KAMI_E2E_HOST_FILE: process.env.KAMI_E2E_HOST_FILE, LANG: 'en_US.UTF-8' };
  if (lang === 'vi') Object.assign(env, { KAMI_E2E_LANG: 'vi', LANG: 'vi_VN.UTF-8', LC_ALL: 'vi_VN.UTF-8' });
  return runApp({ script: join(ROOT, 'tests', 'godot', 'membership.gd'), prepare, timeoutSec: 300, env });
}

let ok = true;
if (!only || only === 'en') ok = (await pass('en')) && ok;
if (!only || only === 'vi') ok = (await pass('vi')) && ok;
console.log(ok ? 'membership e2e ok' : 'membership e2e failed');
process.exit(ok ? 0 : 1);
