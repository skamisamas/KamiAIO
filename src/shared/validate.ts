// Kiểm hợp lệ dữ liệu người dùng. Dùng cả ở client (báo lỗi sớm) và server (quyết định cuối).
// Trả về null nếu hợp lệ, hoặc khoá i18n của lỗi.

export function checkEmail(email: unknown): string | null {
  if (typeof email !== 'string') return 'auth.err.email';
  const e = email.trim();
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return 'auth.err.email';
  return null;
}

export function checkUsername(u: unknown): string | null {
  if (typeof u !== 'string') return 'auth.err.username';
  if (!/^[A-Za-z0-9_.]{3,20}$/.test(u)) return 'auth.err.username';
  if (/^[._]|[._]$/.test(u)) return 'auth.err.username';
  return null;
}

export function checkPassword(p: unknown): string | null {
  if (typeof p !== 'string') return 'auth.err.password';
  if (p.length < 8 || p.length > 128) return 'auth.err.password';
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return 'auth.err.password';
  return null;
}

/** PIN 6 số, không phải 6 số giống nhau, không phải dãy liên tiếp. */
export function checkPin(pin: unknown): string | null {
  if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) return 'auth.err.pin';
  if (/^(\d)\1{5}$/.test(pin)) return 'auth.err.pinWeak';
  const d = pin.split('').map(Number);
  let up = true;
  let down = true;
  for (let i = 1; i < d.length; i++) {
    if (d[i] !== (d[i - 1]! + 1) % 10) up = false;
    if (d[i] !== (d[i - 1]! + 9) % 10) down = false;
  }
  if (up || down) return 'auth.err.pinWeak';
  return null;
}

export function normalizeEmail(e: string): string {
  return e.trim().toLowerCase();
}

/** Tên file / thư mục an toàn (bỏ ký tự cấm Windows, không cho ..). */
export function safeName(name: string, fallback = 'untitled'): string {
  const s = name
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80);
  if (!s || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) return fallback;
  return s;
}
