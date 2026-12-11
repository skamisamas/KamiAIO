// Việc chạy nền (tách âm bằng ffmpeg...). Báo tiến độ qua WebSocket.
import type { JobInfo } from '../src/shared/contracts.ts';

export class Jobs {
  private jobs = new Map<string, JobInfo>();
  private seq = 0;
  constructor(private notify: (job: JobInfo) => void) {}

  create(kind: string): JobInfo {
    const job: JobInfo = { id: `j${Date.now().toString(36)}${(++this.seq).toString(36)}`, kind, state: 'queued', progress: 0 };
    this.jobs.set(job.id, job);
    this.notify(job);
    // dọn việc cũ
    if (this.jobs.size > 200) for (const k of [...this.jobs.keys()].slice(0, 100)) this.jobs.delete(k);
    return job;
  }

  update(id: string, patch: Partial<JobInfo>): void {
    const j = this.jobs.get(id);
    if (!j) return;
    Object.assign(j, patch);
    this.notify(j);
  }

  get(id: string): JobInfo | undefined {
    return this.jobs.get(id);
  }
}
