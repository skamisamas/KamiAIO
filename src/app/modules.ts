// Nạp module đã cài: đọc manifest từ agent, import() file entry, gọi activate(sdk), đăng ký route.
import type { ModuleManifest } from '../shared/contracts.ts';
import type { KamiSDK, ModuleActivate, ModuleInstance } from '../shared/sdk-types.ts';
import { compareVersions } from '../shared/version.ts';
import { VERSION } from '../shared/app-version.ts';
import { Emitter } from '../core/events.ts';
import { api } from './api.ts';
import { register } from './router.ts';
import { makeSdk } from './sdk.ts';

export interface ModuleInfo {
  manifest: ModuleManifest;
  source: 'builtin' | 'installed';
  enabled: boolean;
  allowed: boolean;
  base: string;
}

export interface LoadedModule extends ModuleInfo {
  instance: ModuleInstance | null;
  sdk: KamiSDK | null;
  error?: string;
}

let loaded: LoadedModule[] = [];
export const modulesChanged = new Emitter<LoadedModule[]>();

export function list(): LoadedModule[] {
  return loaded;
}

export async function loadModules(): Promise<LoadedModule[]> {
  const infos = await api<ModuleInfo[]>('GET', '/api/modules');
  const out: LoadedModule[] = [];
  for (const info of infos) {
    const lm: LoadedModule = { ...info, instance: null, sdk: null };
    out.push(lm);
    if (!info.enabled || !info.allowed) continue;
    if (compareVersions(VERSION, info.manifest.minApp) < 0) {
      lm.error = 'modules.err.needUpdate';
      continue;
    }
    try {
      const mod = (await import(/* @vite-ignore */ `${info.base}${info.manifest.entry}?v=${info.manifest.version}`)) as { default: ModuleActivate };
      lm.sdk = makeSdk(info.manifest);
      lm.instance = mod.default(lm.sdk);
      for (const [name, render] of Object.entries(lm.instance.routes)) {
        register(`${info.manifest.id}/${name}`, { kind: 'page', render });
      }
    } catch (e) {
      console.error(`[modules] ${info.manifest.id} failed`, e);
      lm.error = 'modules.err.loadFailed';
    }
  }
  loaded = out;
  modulesChanged.emit(out);
  return out;
}
