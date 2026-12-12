// Gửi email qua SMTP (không cần gói npm): TLS (465), STARTTLS (587) hoặc không mã hoá (chỉ máy nội bộ), AUTH LOGIN.
// Dùng cho mã xác minh email trước khi nhận dùng thử. Không có smtp_host → tắt (xem server/README.md).
import { connect as netConnect, type Socket } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import type { ServerConfig } from './config.ts';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

const TIMEOUT = 20_000;

/** Lấy địa chỉ trong "Tên <a@b>" (hoặc chính chuỗi). */
export function addrOf(from: string): string {
  return (from.match(/<([^<>\s]+)>/)?.[1] ?? from).trim();
}

function clean(s: string): string {
  return s.replace(/[\r\n]+/g, ' ').trim();
}

function b64(s: string): string {
  return Buffer.from(s, 'utf8').toString('base64');
}

/** Thư văn bản UTF-8 (base64), tiêu đề mã hoá RFC 2047. */
export function buildMessage(from: string, m: Mail, now = new Date()): string {
  const body = b64(m.text).replace(/.{1,76}/g, '$&\r\n');
  return [
    `From: ${clean(from)}`,
    `To: <${clean(m.to)}>`,
    `Subject: =?UTF-8?B?${b64(clean(m.subject))}?=`,
    `Date: ${now.toUTCString()}`,
    `Message-ID: <${now.getTime()}.${Math.random().toString(36).slice(2)}@kamiaio>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
}

class Conn {
  private buf = '';
  private waiters: ((line: string) => void)[] = [];
  private err: Error | null = null;
  constructor(public sock: Socket) {
    this.attach(sock);
  }
  attach(sock: Socket) {
    this.sock = sock;
    sock.setTimeout(TIMEOUT, () => sock.destroy(new Error('smtp timeout')));
    sock.on('data', (d: Buffer) => {
      this.buf += d.toString('utf8');
      this.pump();
    });
    sock.on('error', (e) => {
      this.err = e;
      for (const w of this.waiters.splice(0)) w('');
    });
    sock.on('close', () => {
      this.err ??= new Error('smtp closed');
      for (const w of this.waiters.splice(0)) w('');
    });
  }
  private pump() {
    // một trả lời hoàn chỉnh kết thúc bằng dòng "NNN " (không phải "NNN-")
    for (;;) {
      const lines = this.buf.split('\r\n');
      const idx = lines.findIndex((l, i) => i < lines.length - 1 && /^\d{3} /.test(l));
      if (idx < 0 || !this.waiters.length) return;
      const reply = lines.slice(0, idx + 1).join('\n');
      this.buf = lines.slice(idx + 1).join('\r\n');
      this.waiters.shift()!(reply);
    }
  }
  read(): Promise<string> {
    return new Promise((ok, bad) => {
      if (this.err) return bad(this.err);
      this.waiters.push((r) => (r ? ok(r) : bad(this.err ?? new Error('smtp closed'))));
      this.pump();
    });
  }
  async cmd(line: string | null, expect: number[]): Promise<string> {
    if (line !== null) this.sock.write(line + '\r\n');
    const r = await this.read();
    const code = parseInt(r.slice(0, 3), 10);
    if (!expect.includes(code)) throw new Error(`smtp ${line?.split(' ')[0] ?? 'greeting'}: ${r.split('\n').pop()}`);
    return r;
  }
}

function open(host: string, port: number, tls: boolean): Promise<Socket> {
  return new Promise((ok, bad) => {
    const s = tls ? tlsConnect({ host, port, servername: host }) : netConnect({ host, port });
    const t = setTimeout(() => s.destroy(new Error('smtp connect timeout')), TIMEOUT);
    s.once(tls ? 'secureConnect' : 'connect', () => {
      clearTimeout(t);
      ok(s);
    });
    s.once('error', (e) => {
      clearTimeout(t);
      bad(e);
    });
  });
}

export async function sendMail(smtp: ServerConfig['smtp'], m: Mail): Promise<void> {
  if (!smtp.host) throw new Error('smtp off');
  const from = smtp.from || smtp.user;
  const c = new Conn(await open(smtp.host, smtp.port, smtp.secure === 'tls'));
  try {
    await c.cmd(null, [220]);
    let ehlo = await c.cmd('EHLO kamiaio', [250]);
    if (smtp.secure === 'starttls') {
      if (!/STARTTLS/i.test(ehlo)) throw new Error('smtp: server has no STARTTLS');
      await c.cmd('STARTTLS', [220]);
      const raw = c.sock;
      raw.removeAllListeners('data');
      const secure = await new Promise<Socket>((ok, bad) => {
        const s = tlsConnect({ socket: raw, servername: smtp.host }, () => ok(s));
        s.once('error', bad);
      });
      c.attach(secure);
      ehlo = await c.cmd('EHLO kamiaio', [250]);
    }
    if (smtp.user) {
      await c.cmd('AUTH LOGIN', [334]);
      await c.cmd(b64(smtp.user), [334]);
      await c.cmd(b64(smtp.pass), [235]);
    }
    await c.cmd(`MAIL FROM:<${clean(addrOf(from))}>`, [250]);
    await c.cmd(`RCPT TO:<${clean(m.to)}>`, [250, 251]);
    await c.cmd('DATA', [354]);
    // dòng bắt đầu bằng "." phải nhân đôi (base64 không có, nhưng tiêu đề thì có thể)
    const data = buildMessage(from, m).replace(/\r\n\./g, '\r\n..');
    await c.cmd(data + '\r\n.', [250]);
    c.sock.write('QUIT\r\n');
  } finally {
    c.sock.end();
  }
}
