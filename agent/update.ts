// Tự cập nhật app: hỏi host bản mới nhất, tải bộ cài (HTTPS, máy này, hoặc địa chỉ http chủ ghi cứng lúc build), kiểm sha256
// + cỡ, rồi chỉ chạy bộ cài khi người dùng đã bấm xác nhận trong app. Tải qua http thì sha256 phải khớp danh sách HTTPS
// (`UPDATE_MANIFEST_URL`, file `release-hashes.json` trong repo của chủ) — người đứng giữa đường mạng không tráo được. Bộ cài chạy "/S /RELAUNCH": cài lặng lẽ đè bản cũ rồi mở lại KamiAIO.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { isTrustedHostUrl } from '../src/shared/hosturl.ts';
import { compareVersions, isValidVersion } from '../src/shared/version.ts';

export interface LatestRelease {
  version: string;
  notes: string;
  url: string;
  sha256: string;
  size: number;
}

export const MAX_SETUP_BYTES = 1024 * 1024 * 1024;

/** Kiểm câu trả lời /api/app/latest của host. Sai bất kỳ chỗ nào → null (coi như không có bản mới). */
export function parseLatest(body: unknown, pinned = ''): LatestRelease | null {
  const b = body as Partial<LatestRelease> | null;
  if (!b || typeof b !== 'object' || !isValidVersion(b.version)) return null;
  if (typeof b.url !== 'string' || !isTrustedHostUrl(b.url, pinned)) return null;
  if (typeof b.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(b.sha256)) return null;
  const size = Number(b.size ?? 0);
  if (!Number.isFinite(size) || size < 0 || size > MAX_SETUP_BYTES) return null;
  return { version: b.version as string, notes: typeof b.notes === 'string' ? b.notes.slice(0, 4000) : '', url: b.url, sha256: b.sha256.toLowerCase(), size };
}

/** Địa chỉ tải không mã hoá (http, không phải máy này) → cần đối chiếu danh sách HTTPS. */
export function needsManifest(url: string): boolean {
  return !isTrustedHostUrl(url);
}

/** Đối chiếu sha256 (+ cỡ) của bản với danh sách HTTPS. Tải qua https thì không cần. Lỗi / thiếu → false. */
export async function checkManifest(rel: LatestRelease, manifestUrl: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!needsManifest(rel.url)) return true;
  if (!manifestUrl.startsWith('https://')) return false;
  try {
    const res = await fetcher(manifestUrl, { redirect: 'follow', signal: AbortSignal.timeout(15_000) });
    if (!res.ok || (res.url && !res.url.startsWith('https://'))) return false;
    const m = (await res.json()) as { releases?: Record<string, { sha256?: unknown; size?: unknown }> };
    const e = m?.releases?.[rel.version];
    if (!e || typeof e.sha256 !== 'string' || e.sha256.toLowerCase() !== rel.sha256) return false;
    return e.size === undefined || (Number(e.size) === rel.size && rel.size > 0);
  } catch {
    return false;
  }
}

export function isNewer(latest: string, current: string): boolean {
  return isValidVersion(latest) && compareVersions(latest, current) > 0;
}

export function setupFileName(version: string): string {
  return `KamiAIO-Setup-${version}.exe`;
}

export async function sha256File(file: string): Promise<string> {
  const h = createHash('sha256');
  for await (const ch of createReadStream(file)) h.update(ch as Buffer);
  return h.digest('hex');
}

/** Tải bộ cài vào dir; kiểm sha256 + cỡ trước khi đổi tên thành file thật. Sai → xoá và ném lỗi (khoá i18n). */
export async function downloadRelease(rel: LatestRelease, dir: string, onProgress: (p: number) => void, fetcher: typeof fetch = fetch, pinned = ''): Promise<string> {
  if (!isTrustedHostUrl(rel.url, pinned)) throw new Error('err.updateInsecure');
  mkdirSync(dir, { recursive: true });
  // dọn bản tải dở / bản cũ
  for (const f of readdirSync(dir)) if (f.endsWith('.part') || (f.startsWith('KamiAIO-Setup-') && f !== setupFileName(rel.version))) rmSync(join(dir, f), { force: true });
  const final = join(dir, setupFileName(rel.version));
  if (existsSync(final) && (await sha256File(final)) === rel.sha256) return final;
  const part = `${final}.part`;
  const res = await fetcher(rel.url, { redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error('err.updateDownload');
  if (res.url && !isTrustedHostUrl(res.url, pinned)) throw new Error('err.updateInsecure');
  const total = rel.size || Number(res.headers.get('content-length') ?? 0);
  const h = createHash('sha256');
  const fh = await open(part, 'w');
  let got = 0;
  try {
    for await (const ch of res.body as unknown as AsyncIterable<Uint8Array>) {
      got += ch.length;
      if (got > MAX_SETUP_BYTES || (rel.size && got > rel.size)) throw new Error('err.updateHash');
      h.update(ch);
      await fh.write(ch);
      if (total) onProgress(Math.min(0.99, got / total));
    }
  } catch (e) {
    await fh.close();
    rmSync(part, { force: true });
    throw e instanceof Error && e.message.startsWith('err.') ? e : new Error('err.updateDownload');
  }
  await fh.close();
  if ((rel.size && got !== rel.size) || h.digest('hex') !== rel.sha256) {
    rmSync(part, { force: true });
    throw new Error('err.updateHash');
  }
  renameSync(part, final);
  onProgress(1);
  return final;
}

/** Chạy bộ cài đã tải (kiểm hash lại lần nữa ngay trước khi chạy). Chỉ Windows. */
export async function runInstaller(file: string, sha256: string): Promise<void> {
  if (!existsSync(file) || statSync(file).size === 0) throw new Error('err.updateDownload');
  if ((await sha256File(file)) !== sha256) {
    rmSync(file, { force: true });
    throw new Error('err.updateHash');
  }
  // e2e trên Linux: kiểm hết mọi bước trừ việc chạy bộ cài thật
  if (process.env.KAMI_UPDATE_DRY_RUN === '1') return;
  if (process.platform !== 'win32') throw new Error('err.updateWindowsOnly');
  const child = spawn(file, ['/S', '/RELAUNCH'], { detached: true, stdio: 'ignore', windowsHide: false });
  child.unref();
}
