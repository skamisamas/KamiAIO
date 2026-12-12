// Máy chủ KamiAIO chỉ được tin qua HTTPS. Ngoại lệ: máy này (127.0.0.1 / localhost / ::1) cho host thử và test.
/** `pinned`: địa chỉ chủ ghi cứng vào bản build (`--host=`). Chủ chọn dùng http (chưa có https) thì chỉ đúng địa chỉ đó
 *  được tin; mọi http khác vẫn bị từ chối. Không dùng `pinned` cho tải bản cập nhật (luôn cần https). */
export function isTrustedHostUrl(url: string, pinned = ''): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  if (u.protocol === 'https:') return true;
  if (pinned && u.protocol === 'http:') {
    try {
      const p = new URL(pinned);
      if (p.protocol === 'http:' && !p.username && !p.password && p.origin === u.origin) return true;
    } catch {
      /* pinned hỏng → không tin */
    }
  }
  return u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
}
