// Kho file theo từng module: mỗi module có một thư mục riêng trong data_dir (vd Karaoke/).
// Mọi đường dẫn đều bị kiểm để không thoát ra ngoài thư mục của module.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { safeName } from '../src/shared/validate.ts';

export interface FileEntry {
  name: string;
  path: string;
  dir: boolean;
  size: number;
  mtime: number;
}

/** Tên thư mục hiển thị cho từng module (id → tên đẹp), mặc định viết hoa chữ đầu. */
export function spaceFolderName(moduleId: string): string {
  return moduleId
    .split('-')
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(' ');
}

export class FileSpace {
  readonly root: string;
  constructor(dataDir: string, moduleId: string) {
    this.root = join(dataDir, spaceFolderName(moduleId));
  }

  /** Đường dẫn tương đối (dùng "/") → tuyệt đối an toàn; null nếu không hợp lệ. */
  resolve(rel: string): string | null {
    const parts = rel.split(/[\\/]+/).filter((p) => p && p !== '.');
    if (parts.some((p) => p === '..' || safeName(p, '') !== p)) return null;
    const abs = resolve(this.root, ...parts);
    if (abs !== this.root && !abs.startsWith(this.root + sep)) return null;
    return abs;
  }

  rel(abs: string): string {
    return relative(this.root, abs).split(sep).join('/');
  }

  ensure(): void {
    mkdirSync(this.root, { recursive: true });
  }

  list(rel: string): FileEntry[] | null {
    const abs = this.resolve(rel);
    if (!abs) return null;
    this.ensure();
    if (!existsSync(abs) || !statSync(abs).isDirectory()) return [];
    return readdirSync(abs)
      .filter((n) => !n.startsWith('.'))
      .map((name) => {
        const st = statSync(join(abs, name));
        return { name, path: this.rel(join(abs, name)), dir: st.isDirectory(), size: st.size, mtime: st.mtimeMs };
      })
      .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  }

  mkdir(rel: string): string | null {
    const abs = this.resolve(rel);
    if (!abs) return null;
    mkdirSync(abs, { recursive: true });
    return abs;
  }

  remove(rel: string): boolean {
    const abs = this.resolve(rel);
    if (!abs || abs === this.root || !existsSync(abs)) return false;
    rmSync(abs, { recursive: true, force: true });
    return true;
  }

  rename(from: string, to: string): boolean {
    const a = this.resolve(from);
    const b = this.resolve(to);
    if (!a || !b || a === this.root || !existsSync(a) || existsSync(b)) return false;
    renameSync(a, b);
    return true;
  }

  /** Tên chưa dùng trong thư mục: "Bài hát", "Bài hát (2)"... */
  uniqueName(parentRel: string, base: string): string {
    const clean = safeName(base);
    const parent = this.resolve(parentRel);
    if (!parent) return clean;
    let name = clean;
    for (let i = 2; existsSync(join(parent, name)); i++) name = `${clean} (${i})`;
    return name;
  }
}

/** Trả file có hỗ trợ Range (để tua audio / video). */
export function serveFile(abs: string, req: Request): Response {
  const file = Bun.file(abs);
  const size = file.size;
  const range = req.headers.get('range');
  const type = file.type || 'application/octet-stream';
  if (range) {
    const m = range.match(/^bytes=(\d*)-(\d*)$/);
    if (m) {
      let start = m[1] ? parseInt(m[1], 10) : NaN;
      let end = m[2] ? parseInt(m[2], 10) : size - 1;
      if (Number.isNaN(start)) {
        start = Math.max(0, size - end);
        end = size - 1;
      }
      end = Math.min(end, size - 1);
      if (start > end || start >= size) {
        return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
      }
      return new Response(file.slice(start, end + 1), {
        status: 206,
        headers: {
          'content-type': type,
          'content-range': `bytes ${start}-${end}/${size}`,
          'content-length': String(end - start + 1),
          'accept-ranges': 'bytes',
        },
      });
    }
  }
  return new Response(file, { headers: { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': String(size) } });
}
