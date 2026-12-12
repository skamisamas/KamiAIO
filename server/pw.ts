// Băm mật khẩu / PIN bằng scrypt (node:crypto — có cả trên Bun lẫn Node).
// Dạng lưu: $scrypt$<N>$<r>$<p>$<salt base64>$<hash base64>. Hash argon2 cũ (Bun.password, trước 0.7.0) vẫn kiểm được
// khi chạy Bun; `needsRehash` báo để băm lại sang scrypt sau lần đăng nhập đúng.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 32;

function scryptAsync(pw: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((ok, bad) =>
    scrypt(pw, salt, KEYLEN, { N: n, r, p, maxmem: 128 * n * r * 2 }, (err, key) => (err ? bad(err) : ok(key))),
  );
}

export async function hashSecret(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, N, R, P);
  return `$scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifySecret(pw: string, stored: string): Promise<boolean> {
  if (stored.startsWith('$scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 7) return false;
    const [n, r, p] = [Number(parts[2]), Number(parts[3]), Number(parts[4])];
    if (!(n >= 1024 && n <= 1 << 20 && r >= 1 && r <= 32 && p >= 1 && p <= 16)) return false;
    const want = Buffer.from(parts[6]!, 'base64');
    const got = await scryptAsync(pw, Buffer.from(parts[5]!, 'base64'), n, r, p);
    return want.length === got.length && timingSafeEqual(want, got);
  }
  const bun = (globalThis as { Bun?: { password: { verify(a: string, b: string): Promise<boolean> } } }).Bun;
  if (stored.startsWith('$argon2') && bun) return bun.password.verify(pw, stored);
  return false;
}

export function needsRehash(stored: string): boolean {
  return !stored.startsWith(`$scrypt$${N}$${R}$${P}$`);
}
