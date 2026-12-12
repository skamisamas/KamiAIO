// Log của agent: ghi ra file xoay vòng (agent.log, agent.1.log … agent.<n>.log), luôn che bí mật trước khi ghi.
// Thư mục: KAMI_LOG_DIR (app đặt = user://logs, chung chỗ với log của app Godot) hoặc <home>/logs.
import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SECRET_KEYS = 'token|access_token|refresh_token|api[_-]?key|apikey|secret|password|passwd|pin|newPin|oldPassword|newPassword|authorization|cookie|sepay[_a-z]*|admin[_-]?key|signature';
const KV = new RegExp(`((?:"|')?\\b(?:${SECRET_KEYS})\\b(?:"|')?\\s*[:=]\\s*(?:"|')?)([^"'\\s,;&}]+)`, 'gi');
const BEARER = /\b(Bearer|Basic|Apikey)\s+[A-Za-z0-9._~+/=-]{6,}/gi;
const LONG_DIGITS = /\b\d{9,}\b/g;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;

/** Che token / khoá / mật khẩu / PIN / số dài (tài khoản ngân hàng) trong một dòng log. */
export function redact(text: string): string {
  return text
    .replace(BEARER, '$1 ***')
    .replace(JWT, '***')
    .replace(KV, '$1***')
    .replace(LONG_DIGITS, '***');
}

function fmt(args: unknown[]): string {
  return args
    .map((a) => {
      if (a instanceof Error) return `${a.name}: ${a.message}${a.stack ? `\n${a.stack.split('\n').slice(1, 6).join('\n')}` : ''}`;
      if (typeof a === 'string') return a;
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(' ');
}

export class RotatingLog {
  readonly file: string;
  constructor(
    readonly dir: string,
    readonly opts: { name?: string; maxBytes?: number; files?: number } = {},
  ) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, `${opts.name ?? 'agent'}.log`);
  }

  private rotate() {
    const n = this.opts.files ?? 5;
    const name = this.opts.name ?? 'agent';
    const at = (i: number) => (i === 0 ? this.file : join(this.dir, `${name}.${i}.log`));
    if (existsSync(at(n - 1))) rmSync(at(n - 1), { force: true });
    for (let i = n - 2; i >= 0; i--) if (existsSync(at(i))) renameSync(at(i), at(i + 1));
  }

  write(level: string, ...args: unknown[]) {
    const line = `${new Date().toISOString()} ${level.padEnd(5)} ${redact(fmt(args))}\n`;
    try {
      if (existsSync(this.file) && statSync(this.file).size + line.length > (this.opts.maxBytes ?? 1_000_000)) this.rotate();
      appendFileSync(this.file, line);
    } catch {
      // ổ đầy / không ghi được: bỏ qua, không làm agent chết
    }
  }
}

/** Cho console.log / warn / error của agent ghi thêm vào file (đã che bí mật). */
export function teeConsole(log: RotatingLog) {
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      orig(...args);
      log.write(level === 'log' ? 'info' : level, ...args);
    };
  }
  process.on('uncaughtException', (e) => {
    log.write('fatal', e);
    process.exit(1);
  });
  process.on('unhandledRejection', (e) => log.write('fatal', e));
}
