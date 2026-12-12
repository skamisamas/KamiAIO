// Ký file .exe bằng khoá của chủ (Authenticode). Khoá KHÔNG nằm trong repo và không bao giờ được tạo mới ở đây.
// Bật bằng biến môi trường trên máy build:
//   KAMI_SIGN_PFX        đường dẫn file .pfx của chủ
//   KAMI_SIGN_PASS_FILE  file chứa mật khẩu .pfx (khuyên dùng; mật khẩu không hiện trong danh sách tiến trình)
//   KAMI_SIGN_PASS       hoặc mật khẩu trực tiếp (build ghi ra file tạm 0600 rồi xoá)
//   KAMI_SIGN_TIMESTAMP  máy chủ đóng dấu thời gian (mặc định http://timestamp.digicert.com; "none" = bỏ)
// Công cụ: osslsigncode (Linux / macOS) hoặc signtool (Windows SDK). Thiếu khoá / công cụ → bản chưa ký, in rõ ra.
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface SignPlan {
  ok: boolean;
  /** lý do không ký được (để in ra, không chứa bí mật) */
  reason?: string;
  tool?: 'osslsigncode' | 'signtool';
  pfx?: string;
  passFile?: string;
  pass?: string;
  timestamp?: string;
}

export const DEFAULT_TIMESTAMP = 'http://timestamp.digicert.com';

export function planSigning(env: Record<string, string | undefined>, which: (bin: string) => string | null, exists = existsSync): SignPlan {
  const pfx = env.KAMI_SIGN_PFX;
  if (!pfx) return { ok: false, reason: 'KAMI_SIGN_PFX not set (owner signing key)' };
  if (!exists(pfx)) return { ok: false, reason: 'KAMI_SIGN_PFX file not found' };
  if (!env.KAMI_SIGN_PASS_FILE && env.KAMI_SIGN_PASS === undefined) return { ok: false, reason: 'KAMI_SIGN_PASS_FILE / KAMI_SIGN_PASS not set' };
  if (env.KAMI_SIGN_PASS_FILE && !exists(env.KAMI_SIGN_PASS_FILE)) return { ok: false, reason: 'KAMI_SIGN_PASS_FILE not found' };
  const tool = which('osslsigncode') ? 'osslsigncode' : which('signtool') ? 'signtool' : null;
  if (!tool) return { ok: false, reason: 'neither osslsigncode nor signtool found' };
  const ts = env.KAMI_SIGN_TIMESTAMP === 'none' ? undefined : env.KAMI_SIGN_TIMESTAMP || DEFAULT_TIMESTAMP;
  return { ok: true, tool, pfx, passFile: env.KAMI_SIGN_PASS_FILE, pass: env.KAMI_SIGN_PASS_FILE ? undefined : env.KAMI_SIGN_PASS, timestamp: ts };
}

/** Lệnh ký một file (mật khẩu chỉ đi qua file, không qua dòng lệnh với osslsigncode). */
export function signCommand(plan: SignPlan, passFile: string, input: string, output: string, desc = 'KamiAIO'): string[] {
  if (plan.tool === 'osslsigncode') {
    const cmd = ['osslsigncode', 'sign', '-pkcs12', plan.pfx!, '-readpass', passFile, '-n', desc, '-h', 'sha256'];
    if (plan.timestamp) cmd.push('-t', plan.timestamp);
    return [...cmd, '-in', input, '-out', output];
  }
  // signtool không đọc mật khẩu từ file → /p (chỉ dùng trên máy build của chủ)
  const cmd = ['signtool', 'sign', '/fd', 'SHA256', '/f', plan.pfx!, '/d', desc];
  if (plan.timestamp) cmd.push('/tr', plan.timestamp, '/td', 'SHA256');
  return [...cmd, '/p', '<pass>', input];
}

function readPass(plan: SignPlan): string {
  if (plan.passFile) return readFileSync(plan.passFile, 'utf8').replace(/\r?\n$/, '');
  return plan.pass ?? '';
}

/** Ký các file tại chỗ. Trả số file đã ký; ném lỗi nếu công cụ ký báo lỗi (không in mật khẩu). */
export function signFiles(plan: SignPlan, files: string[]): number {
  if (!plan.ok) return 0;
  const tmp = mkdtempSync(join(tmpdir(), 'kami-sign-'));
  try {
    let passFile = plan.passFile;
    if (!passFile) {
      passFile = join(tmp, 'pass');
      writeFileSync(passFile, plan.pass ?? '', { mode: 0o600 });
      chmodSync(passFile, 0o600);
    }
    let n = 0;
    for (const f of files) {
      if (!existsSync(f)) continue;
      const signed = join(tmp, `signed-${n}.exe`);
      let cmd = signCommand(plan, passFile, f, signed);
      if (plan.tool === 'signtool') cmd = cmd.map((a) => (a === '<pass>' ? readPass(plan) : a));
      const r = Bun.spawnSync(cmd, { stdout: 'pipe', stderr: 'pipe' });
      if (r.exitCode !== 0) {
        const pass = readPass(plan);
        const msg = (r.stderr.toString() + r.stdout.toString()).split(pass || '\u0000').join('***').slice(0, 400);
        throw new Error(`signing failed for ${f}: ${msg}`);
      }
      if (plan.tool === 'osslsigncode') copyFileSync(signed, f);
      n++;
    }
    return n;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export function whichBin(bin: string): string | null {
  return Bun.which(bin);
}
