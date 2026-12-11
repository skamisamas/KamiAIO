// Gọi pixel-mcp (https://github.com/willibrandon/pixel-mcp, máy chủ MCP điều khiển Aseprite) qua stdio JSON-RPC.
// Cần: binary pixel-mcp (env PIXEL_MCP) + ~/.config/pixel-mcp/config.json trỏ tới aseprite.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

export class PixelMcp {
  private p: ChildProcessWithoutNullStreams;
  private buf = '';
  private id = 0;
  private waiting = new Map<number, { ok: (v: any) => void; bad: (e: Error) => void }>();

  constructor(bin = process.env.PIXEL_MCP ?? '/opt/pixel/pixel-mcp/bin/pixel-mcp') {
    this.p = spawn(bin, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.p.stdout.setEncoding('utf8');
    this.p.stdout.on('data', (d: string) => {
      this.buf += d;
      let i: number;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        const w = msg.id !== undefined ? this.waiting.get(msg.id) : undefined;
        if (!w) continue;
        this.waiting.delete(msg.id);
        if (msg.error) w.bad(new Error(JSON.stringify(msg.error)));
        else w.ok(msg.result);
      }
    });
    this.p.stderr.on('data', (d) => process.env.PIXEL_DEBUG && process.stderr.write(d));
  }

  private rpc(method: string, params: unknown): Promise<any> {
    const id = ++this.id;
    this.p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    return new Promise((ok, bad) => this.waiting.set(id, { ok, bad }));
  }

  async init(): Promise<void> {
    await this.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kamiaio-tools', version: '1' } });
    this.p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  }

  async tools(): Promise<{ name: string; description: string; inputSchema: any }[]> {
    return (await this.rpc('tools/list', {})).tools;
  }

  /** Gọi một công cụ; trả về JSON đã parse (hoặc chữ) từ nội dung đầu tiên. Lỗi công cụ → ném lỗi. */
  async call(name: string, args: Record<string, unknown>): Promise<any> {
    const r = await this.rpc('tools/call', { name, arguments: args });
    const text = (r.content ?? []).map((c: any) => c.text ?? '').join('\n');
    if (r.isError) throw new Error(`${name}: ${text}`);
    if (r.structuredContent) return r.structuredContent;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  close(): void {
    this.p.stdin.end();
    this.p.kill();
  }
}
