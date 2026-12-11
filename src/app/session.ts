// Trạng thái agent / đăng nhập / mạng, làm mới định kỳ.
import type { AgentStatus } from '../shared/contracts.ts';
import { Emitter } from '../core/events.ts';
import { getStatus } from './api.ts';
import { hub } from './hub.ts';

let status: AgentStatus | null = null;
export const statusChanged = new Emitter<AgentStatus>();

export function current(): AgentStatus {
  if (!status) throw new Error('status not loaded');
  return status;
}

export async function refresh(): Promise<AgentStatus> {
  const prev = status;
  status = await getStatus();
  if (!prev || JSON.stringify(prev) !== JSON.stringify(status)) statusChanged.emit(status);
  return status;
}

export function startPolling(): void {
  hub.online.on(() => void refresh().catch(() => undefined));
  setInterval(() => void refresh().catch(() => undefined), 5000);
}
