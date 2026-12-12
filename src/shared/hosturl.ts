// Máy chủ KamiAIO chỉ được tin qua HTTPS. Ngoại lệ: máy này (127.0.0.1 / localhost / ::1) cho host thử và test.
export function isTrustedHostUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  if (u.protocol === 'https:') return true;
  return u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
}
