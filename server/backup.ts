// Sao lưu / khôi phục SQLite của host. Bản sao = `VACUUM INTO` (file gọn, nhất quán, không khoá lâu) vào
// <data_dir>/backups/kamiaio-<yyyymmdd-hhmmss>.db; giữ `backup_keep` bản mới nhất.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { openDb } from './db.ts';
import type { App } from './http.ts';
import { Db } from './sql.ts';

export interface BackupInfo {
  name: string;
  size: number;
  time: number;
}

const NAME = /^kamiaio-(\d{8})-(\d{6})\.db$/;

export function backupDir(app: App): string {
  return join(app.cfg.dataDir, 'backups');
}

export function backupName(t: number): string {
  const d = new Date(t);
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `kamiaio-${p(d.getUTCFullYear(), 4)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}.db`;
}

/** Thời điểm (ms, UTC) ghi trong tên file; tên sai dạng → null. */
export function backupTime(name: string): number | null {
  const m = name.match(NAME);
  if (!m) return null;
  const [d, t] = [m[1]!, m[2]!];
  return Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +t.slice(0, 2), +t.slice(2, 4), +t.slice(4, 6));
}

/** Tên cần xoá để còn `keep` bản mới nhất. */
export function toPrune(names: string[], keep: number): string[] {
  const valid = names.filter((n) => backupTime(n) !== null).sort().reverse();
  return valid.slice(Math.max(1, keep));
}

export function isDue(lastTime: number | null, now: number, hours: number): boolean {
  return lastTime === null || now - lastTime >= hours * 3600_000;
}

export function listBackups(app: App): BackupInfo[] {
  const dir = backupDir(app);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => backupTime(n) !== null)
    .map((n) => ({ name: n, size: statSync(join(dir, n)).size, time: backupTime(n)! }))
    .sort((a, b) => b.time - a.time);
}

export function makeBackup(app: App): BackupInfo {
  const dir = backupDir(app);
  mkdirSync(dir, { recursive: true });
  let t = app.now();
  while (existsSync(join(dir, backupName(t)))) t += 1000;
  const name = backupName(t);
  const file = join(dir, name);
  app.db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  for (const old of toPrune(readdirSync(dir), app.cfg.backupKeep)) rmSync(join(dir, old), { force: true });
  return { name, size: statSync(file).size, time: t };
}

/** Kiểm file sao lưu mở được, nguyên vẹn và đúng là DB của KamiAIO. */
export function checkBackupFile(file: string): boolean {
  let db: Db | null = null;
  try {
    db = new Db(file);
    const ok = db.get<{ integrity_check: string }>('PRAGMA integrity_check');
    const users = db.get<{ n: number }>(`SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name='users'`);
    return ok?.integrity_check === 'ok' && users?.n === 1;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

/**
 * Khôi phục: kiểm bản sao → sao lưu bản đang chạy (để quay lại được) → đóng DB → chép đè → mở lại.
 * Trả về tên bản sao lưu "trước khi khôi phục".
 */
export function restoreBackup(app: App, name: string): { ok: true; before: string } | { ok: false; error: string } {
  if (backupTime(name) === null) return { ok: false, error: 'bad_name' };
  const src = join(backupDir(app), name);
  if (!existsSync(src)) return { ok: false, error: 'not_found' };
  if (!checkBackupFile(src)) return { ok: false, error: 'corrupt' };
  const target = app.dbFile;
  if (target === ':memory:') return { ok: false, error: 'memory_db' };
  // chép ra trước: bản sao lưu "trước khi khôi phục" có thể xoay vòng mất chính file đang khôi phục
  const staged = `${target}.restore`;
  copyFileSync(src, staged);
  const before = makeBackup(app).name;
  app.db.close();
  for (const ext of ['-wal', '-shm']) rmSync(target + ext, { force: true });
  copyFileSync(staged, target);
  rmSync(staged, { force: true });
  app.db = openDb(target);
  return { ok: true, before };
}

/** Sao lưu theo lịch: ngay khi khởi động nếu bản mới nhất đã cũ, rồi kiểm lại mỗi 10 phút. */
export function scheduleBackups(app: App): () => void {
  const tick = () => {
    try {
      const last = listBackups(app)[0]?.time ?? null;
      if (isDue(last, app.now(), app.cfg.backupHours)) {
        const b = makeBackup(app);
        console.log(`[host] backup ${b.name} (${b.size} bytes)`);
      }
    } catch (e) {
      console.error('[host] backup failed', e);
    }
  };
  tick();
  const id = setInterval(tick, 10 * 60_000);
  return () => clearInterval(id);
}
