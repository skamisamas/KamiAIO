// Việc "hệ thống" cho trang Cài đặt: chạy cùng Windows, dung lượng, dọn file tạm, xuất / nhập cài đặt.
// Phần dựng lệnh / kiểm dữ liệu là hàm thuần (unit test); phần đụng đĩa nhận thư mục gốc làm tham số.
import { existsSync, lstatSync, readdirSync, rmSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

// ---------- chạy cùng Windows ----------
export const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
export const RUN_NAME = 'KamiAIO';

/** Đối số cho `reg.exe`: bật (add), tắt (delete) hoặc đọc (query). App mở cùng Windows chạy thu nhỏ xuống khay. */
export function autostartArgs(action: 'add' | 'delete' | 'query', exe = ''): string[] {
  if (action === 'add') return ['add', RUN_KEY, '/v', RUN_NAME, '/t', 'REG_SZ', '/d', `"${exe}" -- --tray`, '/f'];
  if (action === 'delete') return ['delete', RUN_KEY, '/v', RUN_NAME, '/f'];
  return ['query', RUN_KEY, '/v', RUN_NAME];
}

/** Kết quả `reg query`: có dòng KamiAIO REG_SZ … thì đang bật. */
export function parseAutostart(stdout: string): boolean {
  return new RegExp(`^\\s*${RUN_NAME}\\s+REG_SZ\\s+\\S`, 'm').test(stdout);
}

// ---------- dung lượng ----------
export interface SizeEntry {
  name: string;
  bytes: number;
  files: number;
}

/** Cỡ một thư mục (đệ quy, không đi theo symlink, dừng ở `limit` mục để không treo khi thư mục quá lớn). */
export function dirSize(dir: string, limit = 200_000): { bytes: number; files: number } {
  let bytes = 0;
  let files = 0;
  let seen = 0;
  const stack = [dir];
  while (stack.length && seen < limit) {
    const d = stack.pop()!;
    let names: string[];
    try {
      names = readdirSync(d);
    } catch {
      continue;
    }
    for (const n of names) {
      seen++;
      const p = join(d, n);
      try {
        const st = lstatSync(p);
        if (st.isSymbolicLink()) continue;
        if (st.isDirectory()) stack.push(p);
        else {
          bytes += st.size;
          files++;
        }
      } catch {
        // file bị khoá / mất giữa chừng
      }
    }
  }
  return { bytes, files };
}

/** Dung lượng từng thư mục con của thư mục dữ liệu (lớn trước) + các mục đặc biệt (log, trình duyệt). */
export function diskUsage(dataDir: string, extra: Record<string, string> = {}): { total: number; items: SizeEntry[]; extra: SizeEntry[] } {
  const items: SizeEntry[] = [];
  let names: string[] = [];
  try {
    names = readdirSync(dataDir);
  } catch {
    // chưa có thư mục
  }
  let total = 0;
  for (const n of names) {
    if (n.startsWith('.') || n === 'logs') continue; // dữ liệu nội bộ tính riêng ở `extra`
    const p = join(dataDir, n);
    let st;
    try {
      st = lstatSync(p);
    } catch {
      continue;
    }
    if (st.isSymbolicLink()) continue;
    const s = st.isDirectory() ? dirSize(p) : { bytes: st.size, files: 1 };
    total += s.bytes;
    items.push({ name: n, ...s });
  }
  items.sort((a, b) => b.bytes - a.bytes);
  const ex: SizeEntry[] = [];
  for (const [name, p] of Object.entries(extra)) if (existsSync(p)) ex.push({ name, ...dirSize(p) });
  return { total, items, extra: ex };
}

// ---------- dọn file tạm ----------
/** Bộ nhớ đệm của trình duyệt BandLab (trong profile riêng) — xoá được, trình duyệt tự tạo lại. */
const BROWSER_CACHES = ['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache', 'GrShaderCache', 'ShaderCache'];

/** Tìm file tạm có thể xoá: thư mục `tmp/` của module, `.kami-video-*` sót lại, `.in-*` dở dang, cache trình duyệt. */
export function cleanupTargets(dataDir: string, browserDir?: string): SizeEntry[] {
  const out: SizeEntry[] = [];
  const add = (p: string) => {
    const s = dirSize(p);
    out.push({ name: p, ...s });
  };
  const walk = (d: string, depth: number) => {
    let names: string[];
    try {
      names = readdirSync(d);
    } catch {
      return;
    }
    for (const n of names) {
      const p = join(d, n);
      let st;
      try {
        st = lstatSync(p);
      } catch {
        continue;
      }
      if (st.isSymbolicLink() || !st.isDirectory()) continue;
      if (depth > 0 && (n === 'tmp' || n.startsWith('.kami-video-'))) add(p);
      else if (depth < 3 && !n.startsWith('.') && n !== 'logs' && n !== 'modules' && n !== 'lang') walk(p, depth + 1);
    }
  };
  walk(dataDir, 0);
  if (browserDir && existsSync(browserDir)) {
    for (const prof of ['', 'Default']) {
      for (const c of BROWSER_CACHES) {
        const p = join(browserDir, prof, c);
        if (existsSync(p)) add(p);
      }
    }
  }
  return out;
}

/** Chỉ xoá đường dẫn nằm trong các thư mục gốc cho phép và đúng mẫu file tạm (không tin danh sách từ ngoài vào). */
export function isCleanupPath(p: string, roots: string[]): boolean {
  const abs = resolve(p);
  const last = abs.split(sep).pop() ?? '';
  const okName = last === 'tmp' || last.startsWith('.kami-video-') || BROWSER_CACHES.includes(last);
  if (!okName) return false;
  return roots.some((r) => {
    const rel = relative(resolve(r), abs);
    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
  });
}

export function cleanup(dataDir: string, browserDir?: string): { removed: number; bytes: number; failed: string[] } {
  const roots = [dataDir, ...(browserDir ? [browserDir] : [])];
  let removed = 0;
  let bytes = 0;
  const failed: string[] = [];
  for (const t of cleanupTargets(dataDir, browserDir)) {
    if (!isCleanupPath(t.name, roots)) continue;
    try {
      rmSync(t.name, { recursive: true, force: true });
      removed++;
      bytes += t.bytes;
    } catch {
      failed.push(relative(dataDir, t.name) || t.name);
    }
  }
  return { removed, bytes, failed };
}

// ---------- xuất / nhập cài đặt ----------
/** Khoá config.txt của agent được xuất / nhập (không có token, host, đường dẫn hay cổng). */
export const PORTABLE_KEYS: Record<string, (v: string) => boolean> = {
  lang: (v) => /^[a-z]{2,3}(-[a-z0-9]+)?$/i.test(v),
  browser: (v) => ['default', 'chrome', 'edge', 'coccoc', 'chromium'].includes(v.toLowerCase()),
  mp3_bitrate: (v) => /^(64|96|128|160|192|224|256|320)k$/.test(v),
  audio_sample_rate: (v) => ['22050', '32000', '44100', '48000', '88200', '96000'].includes(v),
};

export const SETTINGS_KIND = 'kamiaio-settings';

export function exportAgentSettings(values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(PORTABLE_KEYS)) if (typeof values[k] === 'string' && PORTABLE_KEYS[k]!(values[k]!)) out[k] = values[k]!;
  return out;
}

/** Lọc phần agent của file cài đặt người dùng chọn: chỉ khoá cho phép, giá trị hợp lệ. Trả về khoá đã nhận + khoá bị bỏ. */
export function sanitizeImport(raw: unknown): { values: Record<string, string>; skipped: string[] } {
  const values: Record<string, string> = {};
  const skipped: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { values, skipped };
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const check = PORTABLE_KEYS[k];
    const s = typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
    if (check && s && check(s)) values[k] = k === 'lang' || k === 'browser' ? s.toLowerCase() : s;
    else skipped.push(k.slice(0, 40));
  }
  return { values, skipped };
}
