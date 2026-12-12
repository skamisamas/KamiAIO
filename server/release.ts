// Bản cập nhật app: máy chủ cho biết bản mới nhất + sha256 để agent tải và kiểm trước khi cài.
// Nguồn 1: file <data_dir>/releases/KamiAIO-Setup-<x.y.z>.exe (+ ghi chú <x.y.z>.txt), tải qua /download/<file>.
// Nguồn 2: config app_latest_version + app_download_url + app_sha256 (+ app_size) — file để nơi khác (HTTPS).
import { createHash } from 'node:crypto';
import { appendFileSync, createReadStream, existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { compareVersions, isValidVersion } from '../src/shared/version.ts';
import { fail, json, type App, type Ctx } from './http.ts';

export interface ReleaseInfo {
  version: string;
  notes: string;
  url: string;
  sha256: string;
  size: number;
  file?: string;
}

const SETUP = /^KamiAIO-Setup-(\d+\.\d+\.\d+)\.exe$/;
const hashCache = new Map<string, { key: string; sha256: string }>();

export function releaseDir(app: App): string {
  return join(app.cfg.dataDir, 'releases');
}

/** Bản mới nhất trong thư mục releases (theo tên), chưa tính hash. */
export function newestSetup(names: string[]): { file: string; version: string } | null {
  let best: { file: string; version: string } | null = null;
  for (const n of names) {
    const v = n.match(SETUP)?.[1];
    if (v && isValidVersion(v) && (!best || compareVersions(v, best.version) > 0)) best = { file: n, version: v };
  }
  return best;
}

function hashFile(file: string): Promise<string> {
  return new Promise((ok, bad) => {
    const h = createHash('sha256');
    createReadStream(file)
      .on('data', (d) => h.update(d))
      .on('error', bad)
      .on('end', () => ok(h.digest('hex')));
  });
}

async function cachedHash(file: string): Promise<{ sha256: string; size: number; mtime: number }> {
  const st = statSync(file);
  const key = `${st.size}:${st.mtimeMs}`;
  let hit = hashCache.get(file);
  if (!hit || hit.key !== key) {
    hit = { key, sha256: await hashFile(file) };
    hashCache.set(file, hit);
  }
  return { sha256: hit.sha256, size: st.size, mtime: st.mtimeMs };
}

export interface ReleaseFile {
  file: string;
  version: string;
  size: number;
  mtime: number;
  sha256: string;
}

/** Bộ cài lớn hơn giới hạn tải lên của panel (Cloudflare 100 MB): chủ / công cụ deploy tải lên từng phần
 *  `<bộ cài>.part1…N` + `<bộ cài>.parts.json` `{sha256, size, parts}`; khi đủ phần, máy chủ ghép lại, kiểm sha256 + cỡ rồi
 *  mới đổi tên thành bộ cài (sai thì giữ nguyên các phần, báo log). Chạy lúc khởi động và khi mở /download. */
let joining: Promise<string[]> | null = null;
export function joinReleaseParts(app: App): Promise<string[]> {
  // một lượt ghép tại một thời điểm (nhiều yêu cầu /download cùng lúc không ghép chồng lên nhau)
  joining ??= joinParts(app).finally(() => (joining = null));
  return joining;
}

async function joinParts(app: App): Promise<string[]> {
  const dir = releaseDir(app);
  if (!existsSync(dir)) return [];
  const done: string[] = [];
  for (const n of readdirSync(dir)) {
    const m = n.match(/^(KamiAIO-Setup-\d+\.\d+\.\d+\.exe)\.parts\.json$/);
    if (!m) continue;
    const target = join(dir, m[1]!);
    if (existsSync(target)) continue;
    let man: { sha256?: unknown; size?: unknown; parts?: unknown };
    try {
      man = JSON.parse(readFileSync(join(dir, n), 'utf8'));
    } catch {
      continue;
    }
    const parts = Array.isArray(man.parts) ? man.parts.map(String) : [];
    const okName = (x: string) => x.startsWith(`${m[1]}.part`) && /^[A-Za-z0-9.\-]+$/.test(x);
    if (!parts.length || !parts.every(okName) || typeof man.sha256 !== 'string' || typeof man.size !== 'number') continue;
    if (!parts.every((x) => existsSync(join(dir, x)))) continue;
    const tmp = `${target}.joining`;
    rmSync(tmp, { force: true });
    writeFileSync(tmp, '');
    for (const x of parts) appendFileSync(tmp, readFileSync(join(dir, x)));
    const got = await hashFile(tmp);
    if (got !== man.sha256.toLowerCase() || statSync(tmp).size !== man.size) {
      rmSync(tmp, { force: true });
      console.warn(`[host] release ${m[1]}: parts do not match sha256 / size — upload them again`);
      continue;
    }
    renameSync(tmp, target);
    for (const x of parts) rmSync(join(dir, x), { force: true });
    rmSync(join(dir, n), { force: true });
    console.log(`[host] release ${m[1]} joined from ${parts.length} parts (sha256 ok)`);
    done.push(m[1]!);
  }
  return done;
}

/** Mọi bộ cài trong data/releases, mới → cũ (trang /download). */
export async function listReleases(app: App, max = 6): Promise<ReleaseFile[]> {
  const dir = releaseDir(app);
  if (!existsSync(dir)) return [];
  await joinReleaseParts(app);
  const found: { file: string; version: string }[] = [];
  for (const n of readdirSync(dir)) {
    const v = n.match(SETUP)?.[1];
    if (v && isValidVersion(v)) found.push({ file: n, version: v });
  }
  found.sort((a, b) => compareVersions(b.version, a.version));
  const out: ReleaseFile[] = [];
  for (const f of found.slice(0, max)) out.push({ ...f, ...(await cachedHash(join(dir, f.file))) });
  return out;
}

export async function latestRelease(app: App): Promise<ReleaseInfo | null> {
  const dir = releaseDir(app);
  if (existsSync(dir)) await joinReleaseParts(app);
  const found = existsSync(dir) ? newestSetup(readdirSync(dir)) : null;
  if (found) {
    const file = join(dir, found.file);
    const hit = await cachedHash(file);
    const notesFile = join(dir, `${found.version}.txt`);
    const notes = existsSync(notesFile) ? readFileSync(notesFile, 'utf8').slice(0, 4000).trim() : '';
    return { version: found.version, notes, url: `${app.cfg.publicUrl}/download/${found.file}`, sha256: hit.sha256, size: hit.size, file };
  }
  const c = app.cfg;
  if (isValidVersion(c.appLatestVersion) && c.appDownloadUrl && /^[a-f0-9]{64}$/.test(c.appSha256)) {
    return { version: c.appLatestVersion, notes: '', url: c.appDownloadUrl, sha256: c.appSha256, size: c.appSize };
  }
  return null;
}

export async function handle(c: Ctx, app: App): Promise<Response | null> {
  if (c.method === 'GET' && c.path === '/api/app/latest') {
    const r = await latestRelease(app);
    if (!r) return json({ version: null });
    const { file: _file, ...pub } = r;
    return json(pub, 200, { 'cache-control': 'no-store' });
  }
  const m = c.path.match(/^\/download\/([A-Za-z0-9.\-]+)$/);
  if ((c.method === 'GET' || c.method === 'HEAD') && m) {
    const name = m[1]!;
    if (!SETUP.test(name)) return fail(404, 'not_found');
    const file = join(releaseDir(app), name);
    if (!existsSync(file)) return fail(404, 'not_found');
    const size = statSync(file).size;
    const body = c.method === 'HEAD' ? null : (Readable.toWeb(createReadStream(file)) as unknown as ReadableStream);
    return new Response(body, {
      headers: {
        'content-type': 'application/vnd.microsoft.portable-executable',
        'content-length': String(size),
        'content-disposition': `attachment; filename="${name}"`,
        'cache-control': 'public, max-age=3600',
      },
    });
  }
  return null;
}
