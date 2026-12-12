// 0.8.0: mã máy gửi lên máy chủ (header x-device-id) để dùng thử chỉ một lần mỗi máy.
// Không gửi MachineGuid thô: chỉ sha256(MachineGuid + muối cố định của app) — máy chủ không suy ngược ra mã gốc.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const DEVICE_SALT = 'kamiaio-device-v1';

export function deviceHash(raw: string): string {
  return createHash('sha256').update(`${raw.trim().toLowerCase()}|${DEVICE_SALT}`).digest('hex');
}

/** Dòng "MachineGuid    REG_SZ    xxxxxxxx-…" trong kết quả `reg query`. */
export function parseMachineGuid(stdout: string): string | null {
  return stdout.match(/MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]{16,64})/)?.[1] ?? null;
}

function machineRaw(homeDir: string): string {
  if (process.env.KAMI_DEVICE_SEED) return process.env.KAMI_DEVICE_SEED; // e2e: mỗi "máy" một hạt giống
  if (process.platform === 'win32') {
    try {
      const r = Bun.spawnSync(['reg', 'query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'], { stdout: 'pipe', stderr: 'ignore' });
      const g = parseMachineGuid(r.stdout.toString());
      if (g) return g;
    } catch {
      /* không đọc được registry → dùng mã lưu trong thư mục người dùng */
    }
  } else {
    for (const f of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
      try {
        const v = readFileSync(f, 'utf8').trim();
        if (v) return v;
      } catch {
        /* thử file kế */
      }
    }
  }
  const file = join(homeDir, '.kami', 'device');
  try {
    if (existsSync(file)) return readFileSync(file, 'utf8').trim();
    mkdirSync(dirname(file), { recursive: true });
    const v = randomBytes(16).toString('hex');
    writeFileSync(file, v);
    return v;
  } catch {
    return 'unknown';
  }
}

export function deviceId(homeDir: string): string {
  return deviceHash(machineRaw(homeDir));
}
