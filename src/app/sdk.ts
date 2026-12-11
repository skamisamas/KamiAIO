// Tạo KamiSDK cho từng module (xem src/shared/sdk-types.ts).
import type { JobInfo, ModuleManifest } from '../shared/contracts.ts';
import type { KamiSDK } from '../shared/sdk-types.ts';
import { VERSION } from '../shared/app-version.ts';
import { onLangChange, t } from '../core/i18n.ts';
import { ui } from '../core/ui.ts';
import { api, upload } from './api.ts';
import { hub } from './hub.ts';
import { back, go, hrefOf } from './router.ts';
import { current } from './session.ts';

export function makeSdk(manifest: ModuleManifest): KamiSDK {
  const id = manifest.id;
  const fp = (action: string, path: string, extra: Record<string, string> = {}) =>
    `/api/files/${id}/${action}?${new URLSearchParams({ path, ...extra })}`;
  const store = `kami.mod.${id}.`;

  return {
    appVersion: VERSION,
    manifest,
    t,
    onLang: onLangChange,
    ui,
    api: (method, path, body) => api(method, path, body),
    files: {
      async list(path) {
        return (await api<{ entries: Awaited<ReturnType<KamiSDK['files']['list']>> }>('GET', fp('list', path))).entries;
      },
      url: (path) => fp('read', path),
      async readText(path) {
        const r = await fetch(fp('read', path));
        return r.ok ? r.text() : null;
      },
      async writeText(path, text) {
        await upload(fp('write', path), new Blob([text], { type: 'text/plain;charset=utf-8' }));
      },
      writeBlob: (path, blob, onProgress) => upload(fp('write', path), blob, onProgress),
      async mkdir(path) {
        await api('POST', fp('mkdir', path));
      },
      async remove(path) {
        return (await api<{ ok: boolean }>('POST', fp('delete', path))).ok;
      },
      async rename(from, to) {
        return (await api<{ ok: boolean }>('POST', fp('rename', from, { to }))).ok;
      },
      async unique(parent, name) {
        return (await api<{ name: string }>('GET', fp('unique', parent, { name }))).name;
      },
      async openFolder(path) {
        await api('POST', fp('open', path));
      },
    },
    tools: {
      hasFfmpeg: () => current().ffmpeg,
      extractAudio(o, onProgress) {
        return new Promise<JobInfo>((resolve, reject) => {
          let jobId = '';
          const off = hub.jobs.on((j) => {
            if (j.id !== jobId) return;
            onProgress?.(j.progress);
            if (j.state === 'done') {
              off();
              resolve(j);
            } else if (j.state === 'error') {
              off();
              reject(new Error(j.message ?? 'err.server'));
            }
          });
          api<JobInfo>('POST', '/api/tools/extract-audio', { module: id, ...o })
            .then((j) => {
              jobId = j.id;
              // phòng khi WS lỡ mất tin: hỏi lại định kỳ
              const poll = setInterval(async () => {
                try {
                  const cur = await api<JobInfo>('GET', `/api/jobs/${jobId}`);
                  if (cur.state === 'done' || cur.state === 'error') {
                    clearInterval(poll);
                    hub.jobs.emit(cur);
                  }
                } catch {
                  clearInterval(poll);
                }
              }, 1500);
            })
            .catch((e) => {
              off();
              reject(e);
            });
        });
      },
    },
    transport: {
      subscribe: (cb) => {
        cb(hub.current());
        return hub.transport.on(cb);
      },
      sources: () => hub.sources(),
      onSources: (cb) => hub.sourcesChanged.on(cb),
      selected: () => hub.selected(),
      select: (s) => hub.select(s),
      publishLocal: (s) => hub.publishLocal(s),
      current: () => hub.current(),
    },
    connectors: {
      list: () => hub.connectorNames(),
      send: (target, command, args) => hub.send({ type: 'command', target, command, args }),
    },
    nav: {
      go: (route, params) => go(`${id}/${route}`, params),
      back,
      url: (route, params) => `${location.origin}/${hrefOf(`${id}/${route}`, params)}`,
    },
    storage: {
      get<T>(key: string, def: T): T {
        try {
          const v = localStorage.getItem(store + key);
          return v === null ? def : (JSON.parse(v) as T);
        } catch {
          return def;
        }
      },
      set(key, value) {
        localStorage.setItem(store + key, JSON.stringify(value));
      },
    },
    status: current,
  };
}
