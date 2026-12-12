// Kho module: liệt kê, tải gói (chỉ khi có quyền), cấu hình app, heartbeat.
// Gói module nằm ở <data_dir>/modules/<id>/<version>.kpkg.json (tools/publish-module.ts tạo ra).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { AppConfig, CatalogEntry, ModuleManifest } from '../../src/shared/contracts.ts';
import { compareVersions, isValidModuleId, isValidVersion } from '../../src/shared/version.ts';
import { fail, json, sha256Hex, type App, type Ctx } from '../http.ts';
import { requireAuth } from './session.ts';
import { canUse, deviceIdOf, loadAccess, myPlans, usableModules } from './plan.ts';

export interface PackageFile {
  manifest: ModuleManifest;
  /** đường dẫn tương đối -> nội dung base64 */
  files: Record<string, string>;
}

interface Published {
  manifest: ModuleManifest;
  file: string;
  sha256: string;
  size: number;
  /** tên / mô tả đã dịch (từ lang/<mã>.json trong gói) — kho và trang web hiện được cả module chưa cài */
  texts: Record<string, { name: string; description: string }>;
}

/** "a.b.c" trong file lang lồng nhau. */
function pick(obj: unknown, key: string): string | null {
  let cur: unknown = obj;
  for (const k of key.split('.')) {
    if (!cur || typeof cur !== 'object') return null;
    cur = (cur as Record<string, unknown>)[k];
  }
  return typeof cur === 'string' ? cur : null;
}

function textsOf(pkg: PackageFile): Published['texts'] {
  const out: Published['texts'] = {};
  for (const [rel, b64] of Object.entries(pkg.files ?? {})) {
    const m = rel.match(/^lang\/([a-z]{2})\.json$/);
    if (!m) continue;
    try {
      const j = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
      const name = pick(j, pkg.manifest.name);
      if (name) out[m[1]!] = { name, description: pick(j, pkg.manifest.description) ?? '' };
    } catch {
      /* file lang hỏng → dùng khoá gốc */
    }
  }
  return out;
}

/** Tên + mô tả theo ngôn ngữ (không có thì tiếng Anh, không nữa thì khoá i18n gốc). */
export function localText(p: Published, lang: string): { name: string; description: string } {
  return p.texts[lang] ?? p.texts.en ?? { name: p.manifest.name, description: p.manifest.description };
}

const cache = new Map<string, { mtime: number; pub: Published }>();

function readPublished(file: string): Published | null {
  try {
    const st = statSync(file);
    const hit = cache.get(file);
    if (hit && hit.mtime === st.mtimeMs) return hit.pub;
    const raw = readFileSync(file);
    const pkg = JSON.parse(raw.toString('utf8')) as PackageFile;
    if (!isValidModuleId(pkg.manifest?.id) || !isValidVersion(pkg.manifest?.version)) return null;
    const pub = { manifest: pkg.manifest, file, sha256: sha256Hex(raw), size: raw.length, texts: textsOf(pkg) };
    cache.set(file, { mtime: st.mtimeMs, pub });
    return pub;
  } catch {
    return null;
  }
}

/** Bản mới nhất của từng module đã đăng. */
export function listPublished(app: App): Published[] {
  const root = join(app.cfg.dataDir, 'modules');
  if (!existsSync(root)) return [];
  const out: Published[] = [];
  for (const id of readdirSync(root)) {
    if (!isValidModuleId(id)) continue;
    let best: Published | null = null;
    for (const f of readdirSync(join(root, id))) {
      if (!f.endsWith('.kpkg.json')) continue;
      const p = readPublished(join(root, id, f));
      if (p && p.manifest.id === id && (!best || compareVersions(p.manifest.version, best.manifest.version) > 0)) best = p;
    }
    if (best) out.push(best);
  }
  return out;
}

/** Ghi mã máy gần nhất của tài khoản (admin xem / reset dùng thử). */
export function noteDevice(app: App, userId: number, deviceId: string | null): void {
  if (deviceId) app.db.run(`UPDATE users SET device_id=? WHERE id=? AND COALESCE(device_id,'')<>?`, [deviceId, userId, deviceId]);
}

export function appConfig(app: App): AppConfig {
  const c = app.cfg;
  return {
    brandName: c.brandName,
    publicUrl: c.publicUrl,
    // trống mà có trang web → trang /support của máy chủ
    supportUrl: c.supportUrl || (c.siteEnabled ? `${c.publicUrl}/support` : ''),
    menuOrder: c.menuOrder,
    defaultModules: c.defaultModules,
    announcement: c.announcement,
    heartbeatSec: c.heartbeatSec,
    offlineGraceSec: c.offlineGraceSec,
  };
}

export async function handle(c: Ctx, app: App): Promise<Response | null> {
  if (c.method === 'GET' && c.path === '/api/health') {
    return json({ ok: true, version: app.version, time: app.now() });
  }
  if (c.method === 'GET' && c.path === '/api/app-config') {
    return json(appConfig(app));
  }
  if (c.method === 'POST' && c.path === '/api/heartbeat') {
    const a = requireAuth(c, app);
    if (a instanceof Response) return a;
    noteDevice(app, a.user.id, deviceIdOf(c));
    return json({ ok: true, serverTime: app.now(), unlocked: a.unlocked, owned: usableModules(app, a.user.id), plans: myPlans(app, a.user.id), appConfig: appConfig(app) });
  }
  if (c.method === 'GET' && c.path === '/api/catalog') {
    const a = requireAuth(c, app);
    if (a instanceof Response) return a;
    const acc = loadAccess(app, a.user.id);
    const now = app.now();
    const lang = (c.url.searchParams.get('lang') ?? 'en').slice(0, 5);
    const list: CatalogEntry[] = listPublished(app).map((p) => {
      const price = app.cfg.modulePrice(p.manifest.id);
      const lic = acc.licenses.get(p.manifest.id);
      return {
        id: p.manifest.id,
        version: p.manifest.version,
        name: localText(p, lang).name,
        description: localText(p, lang).description,
        icon: p.manifest.icon,
        paid: price > 0,
        price,
        owned: canUse(acc, p.manifest, price, now),
        bought: lic !== undefined && lic === null,
        plan: p.manifest.plan ?? null,
        kind: p.manifest.kind ?? 'module',
        sha256: p.sha256,
        size: p.size,
      };
    });
    return json({ modules: list });
  }
  const m = c.path.match(/^\/api\/modules\/([a-z][a-z0-9-]{1,31})\/package$/);
  if (c.method === 'GET' && m) {
    const a = requireAuth(c, app, true);
    if (a instanceof Response) return a;
    const id = m[1]!;
    const pub = listPublished(app).find((p) => p.manifest.id === id);
    if (!pub) return fail(404, 'not_found', 'err.moduleNotFound');
    if (!canUse(loadAccess(app, a.user.id), pub.manifest, app.cfg.modulePrice(id), app.now())) return fail(402, 'not_owned', 'err.notOwned');
    return new Response(readFileSync(pub.file), {
      headers: { 'content-type': 'application/json', 'x-sha256': pub.sha256, 'cache-control': 'no-store' },
    });
  }
  return null;
}
