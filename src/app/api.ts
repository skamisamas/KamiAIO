// Gọi agent (máy chủ nội bộ). Lỗi trả về ApiFail mang khoá i18n.
import type { AgentStatus } from '../shared/contracts.ts';
import type { Dict } from '../shared/i18n-core.ts';

export class ApiFail extends Error {
  constructor(
    public status: number,
    public code: string,
    public key: string,
    public data: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiFail(0, 'agent_down', 'err.agentDown');
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiFail(res.status, String(data.error ?? 'error'), String(data.message ?? 'err.server'), data);
  return data as T;
}

export const getStatus = () => api<AgentStatus>('GET', '/api/status');
export const getLang = (code: string) => api<Dict>('GET', `/api/lang/${code}`);

/** Tải file lên agent có báo tiến độ (fetch chưa báo được tiến độ upload). */
export function upload(path: string, blob: Blob, onProgress?: (f: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', path);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new ApiFail(xhr.status, 'upload_failed', 'err.uploadFailed')));
    xhr.onerror = () => reject(new ApiFail(0, 'agent_down', 'err.agentDown'));
    xhr.send(blob);
  });
}
