// Kết nối tới host tổng: giữ token, heartbeat, trạng thái online, chuyển tiếp các lệnh tài khoản.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AppConfig, PlanGrant, PublicUser } from '../src/shared/contracts.ts';
import { VERSION } from '../src/shared/app-version.ts';
import { isTrustedHostUrl } from '../src/shared/hosturl.ts';
import { DEFAULT_HOST_URL } from './build-info.ts';

export interface HostState {
  online: boolean;
  lastOnlineAt: number;
  user: PublicUser | null;
  unlocked: boolean;
  owned: string[];
  appConfig: AppConfig | null;
  /** 0.8.0: gói đang có (dùng thử / đã mua), kể cả đã hết hạn */
  plans: PlanGrant[];
  /** 0.8.0: tài khoản bị khoá tạm đến lúc này (0 = không) */
  suspendedUntil: number;
}

export interface HostReply {
  status: number;
  body: unknown;
  headers?: Headers;
}

export class HostLink {
  state: HostState = { online: false, lastOnlineAt: 0, user: null, unlocked: false, owned: [], appConfig: null, plans: [], suspendedUntil: 0 };
  private token: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();
  /** host_url không phải https:// (và không phải máy này) → không bao giờ gửi mật khẩu / token tới đó. */
  readonly insecure: boolean;

  constructor(
    public hostUrl: string,
    private sessionFile: string,
    private now: () => number = () => Date.now(),
    /** sha256 mã máy (agent/device.ts) */
    private deviceId = '',
  ) {
    this.insecure = !isTrustedHostUrl(hostUrl, DEFAULT_HOST_URL);
    try {
      if (existsSync(sessionFile)) {
        const s = JSON.parse(readFileSync(sessionFile, 'utf8')) as { token?: string; host?: string };
        if (s.token && /^[a-f0-9]{64}$/.test(s.token) && s.host === hostUrl) this.token = s.token;
      }
    } catch {
      /* phiên hỏng → đăng nhập lại */
    }
  }

  get loggedIn(): boolean {
    return !!this.token;
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }

  private saveToken(token: string | null) {
    this.token = token;
    if (token) {
      mkdirSync(dirname(this.sessionFile), { recursive: true });
      writeFileSync(this.sessionFile, JSON.stringify({ token, host: this.hostUrl }));
    } else if (existsSync(this.sessionFile)) rmSync(this.sessionFile);
  }

  /** Gọi host. Lỗi mạng → status 0. */
  async call(method: string, path: string, body?: unknown, timeoutMs = 10_000, raw = false): Promise<HostReply> {
    if (this.insecure) return { status: 0, body: { error: 'host_insecure', message: 'err.hostInsecure' } };
    const headers: Record<string, string> = { 'x-app-version': VERSION };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (this.deviceId) headers['x-device-id'] = this.deviceId;
    try {
      const res = await fetch(this.hostUrl + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      this.markOnline();
      const ct = res.headers.get('content-type') ?? '';
      // raw: lấy nguyên byte (gói module là JSON nhưng phải kiểm sha256 trên đúng byte nhận được)
      const data = ct.includes('json') && !(raw && res.ok) ? await res.json().catch(() => null) : await res.arrayBuffer();
      // chỉ lỗi "unauthorized" mới là mất phiên (sai PIN / sai mật khẩu cũng trả 401 nhưng mã khác)
      if (res.status === 401 && this.token && (data as { error?: string } | null)?.error === 'unauthorized') {
        // token hết hạn / bị thu hồi
        this.saveToken(null);
        this.state.user = null;
        this.state.unlocked = false;
        this.emit();
      }
      // tài khoản bị khoá tạm: không đăng xuất (hết khoá dùng lại được), nhưng khoá mọi module trả phí ngay
      if (res.status === 403 && (data as { error?: string } | null)?.error === 'suspended') {
        const until = Number((data as { until?: number }).until ?? 0);
        if (this.token && until !== this.state.suspendedUntil) {
          this.state.suspendedUntil = until;
          this.state.owned = [];
          this.emit();
        }
      }
      return { status: res.status, body: data, headers: res.headers };
    } catch {
      this.markOffline();
      return { status: 0, body: { error: 'offline', message: 'err.offline' } };
    }
  }

  private markOnline() {
    const was = this.state.online;
    this.state.online = true;
    this.state.lastOnlineAt = this.now();
    if (!was) this.emit();
  }

  private markOffline() {
    const grace = (this.state.appConfig?.offlineGraceSec ?? 90) * 1000;
    const was = this.state.online;
    // chỉ coi là mất mạng khi quá thời gian cho phép
    if (this.now() - this.state.lastOnlineAt > grace) this.state.online = false;
    if (was !== this.state.online) this.emit();
  }

  /** Áp kết quả đăng nhập / đăng ký từ host. */
  applyAuth(body: { token?: string; user?: PublicUser; unlocked?: boolean; owned?: string[]; plans?: PlanGrant[] }) {
    if (body.token) this.saveToken(body.token);
    if (body.plans) this.state.plans = body.plans;
    if (body.token) this.state.suspendedUntil = 0;
    if (body.user) this.state.user = body.user;
    if (body.unlocked !== undefined) this.state.unlocked = body.unlocked;
    if (body.owned) this.state.owned = body.owned;
    this.emit();
  }

  logoutLocal() {
    this.saveToken(null);
    this.state.user = null;
    this.state.unlocked = false;
    this.state.owned = [];
    this.state.plans = [];
    this.state.suspendedUntil = 0;
    this.emit();
  }

  /** Một lần kiểm: health (khi chưa đăng nhập) hoặc heartbeat (khi đã đăng nhập). */
  async tick(): Promise<void> {
    if (!this.token) {
      const r = await this.call('GET', '/api/app-config', undefined, 8000);
      if (r.status === 200) this.state.appConfig = r.body as AppConfig;
      if (r.status === 0) this.markOffline();
      return;
    }
    const r = await this.call('POST', '/api/heartbeat', {}, 8000);
    if (r.status === 200) {
      const b = r.body as { unlocked: boolean; owned: string[]; appConfig: AppConfig; plans?: PlanGrant[] };
      const plans = b.plans ?? [];
      const changed =
        b.unlocked !== this.state.unlocked || b.owned.join() !== this.state.owned.join() ||
        JSON.stringify(plans) !== JSON.stringify(this.state.plans) || this.state.suspendedUntil !== 0;
      this.state.unlocked = b.unlocked;
      this.state.owned = b.owned;
      this.state.plans = plans;
      this.state.suspendedUntil = 0;
      this.state.appConfig = b.appConfig;
      if (!this.state.user) {
        const me = await this.call('GET', '/api/auth/me');
        if (me.status === 200) this.state.user = (me.body as { user: PublicUser }).user;
      }
      if (changed) this.emit();
    }
  }

  start() {
    const loop = async () => {
      await this.tick();
      const sec = this.state.appConfig?.heartbeatSec ?? 30;
      // mất mạng thì thử lại nhanh hơn
      this.timer = setTimeout(loop, (this.state.online ? sec : 5) * 1000);
    };
    void loop();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
  }
}

export function sessionFilePath(homeDir: string): string {
  return join(homeDir, '.kami', 'session.json');
}
