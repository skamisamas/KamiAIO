// Module đã cài trên máy: có sẵn trong bản cài (builtin) hoặc tải từ host (installed).
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import type { ModuleManifest } from '../src/shared/contracts.ts';
import { compareVersions, isValidModuleId, isValidVersion } from '../src/shared/version.ts';

export interface InstalledModule {
  manifest: ModuleManifest;
  source: 'builtin' | 'installed';
  dir: string;
  enabled: boolean;
  /** được phép dùng (miễn phí hoặc đã mua) */
  allowed: boolean;
}

export function validManifest(m: unknown): m is ModuleManifest {
  const x = m as ModuleManifest;
  return (
    !!x && isValidModuleId(x.id) && isValidVersion(x.version) && typeof x.entry === 'string' && /^[\w./-]+\.gd$/.test(x.entry) &&
    !x.entry.includes('..') && Array.isArray(x.menu) && typeof x.name === 'string'
  );
}

function readManifest(dir: string): ModuleManifest | null {
  try {
    const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    return validManifest(m) ? m : null;
  } catch {
    return null;
  }
}

export class ModuleStore {
  constructor(
    private builtinRoot: string,
    private installRoot: string,
    private stateFile: string,
  ) {}

  private disabled(): Set<string> {
    try {
      return new Set((JSON.parse(readFileSync(this.stateFile, 'utf8')) as { disabled: string[] }).disabled ?? []);
    } catch {
      return new Set();
    }
  }

  setEnabled(id: string, enabled: boolean): void {
    const d = this.disabled();
    if (enabled) d.delete(id);
    else d.add(id);
    mkdirSync(dirname(this.stateFile), { recursive: true });
    writeFileSync(this.stateFile, JSON.stringify({ disabled: [...d] }));
  }

  /** Bản mới hơn thắng (bản tải về ghi đè bản có sẵn khi mới hơn). */
  list(owned: string[]): InstalledModule[] {
    const found = new Map<string, InstalledModule>();
    const disabled = this.disabled();
    for (const [root, source] of [[this.builtinRoot, 'builtin'], [this.installRoot, 'installed']] as const) {
      if (!existsSync(root)) continue;
      for (const id of readdirSync(root)) {
        if (!isValidModuleId(id)) continue;
        const dir = join(root, id);
        const manifest = readManifest(dir);
        if (!manifest || manifest.id !== id) continue;
        // KamiApp là ứng dụng ngoài (docs/kamiapp.md), không nạp như module
        if (manifest.kind === 'kamiapp') continue;
        const prev = found.get(id);
        if (prev && compareVersions(manifest.version, prev.manifest.version) <= 0) continue;
        found.set(id, { manifest, source, dir, enabled: !disabled.has(id), allowed: (!manifest.paid && !manifest.plan) || owned.includes(id) });
      }
    }
    return [...found.values()].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
  }

  get(id: string, owned: string[]): InstalledModule | undefined {
    return this.list(owned).find((m) => m.manifest.id === id);
  }

  /** Cài gói {manifest, files(base64)}; ghi vào thư mục tạm rồi đổi tên (không để module dở dang). */
  install(pkg: { manifest: unknown; files: Record<string, string> }): ModuleManifest {
    if (!validManifest(pkg.manifest)) throw new Error('bad manifest');
    const m = pkg.manifest;
    const final = join(this.installRoot, m.id);
    const tmp = `${final}.tmp-${Date.now()}`;
    mkdirSync(tmp, { recursive: true });
    try {
      for (const [rel, b64] of Object.entries(pkg.files ?? {})) {
        const clean = normalize(rel).replace(/^([/\\])+/, '');
        if (clean.startsWith('..') || clean.includes(`..${sep}`) || !/^[\w./ -]+$/.test(rel)) throw new Error(`bad path ${rel}`);
        const out = join(tmp, clean);
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, Buffer.from(b64, 'base64'));
      }
      writeFileSync(join(tmp, 'manifest.json'), JSON.stringify(m, null, 2));
      if (!existsSync(join(tmp, m.entry))) throw new Error('entry missing');
      if (existsSync(final)) rmSync(final, { recursive: true, force: true });
      renameSync(tmp, final);
      return m;
    } catch (e) {
      rmSync(tmp, { recursive: true, force: true });
      throw e;
    }
  }

  uninstall(id: string): boolean {
    if (!isValidModuleId(id)) return false;
    const dir = join(this.installRoot, id);
    if (!existsSync(dir)) return false;
    rmSync(dir, { recursive: true, force: true });
    return true;
  }
}
