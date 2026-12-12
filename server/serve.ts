// Mở cổng HTTP cho máy chủ: Bun.serve khi chạy Bun, node:http khi chạy Node (PikaMC). Hai bên đều làm việc với
// Request / Response chuẩn web, nên phần xử lý (index.ts) không cần biết đang chạy trên gì.
import { createServer, type IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';

export type FetchHandler = (req: Request, peerIp: string) => Promise<Response>;
export interface Listening {
  port: number;
  stop(): void;
}

/** Thân yêu cầu tối đa (JSON, webhook). File lớn không đi vào máy chủ qua HTTP. */
export const MAX_BODY = 2 * 1024 * 1024;

export function listen(handler: FetchHandler, port: number, hostname = '0.0.0.0', trace = false): Promise<Listening> {
  const bun = (globalThis as { Bun?: { serve(o: unknown): { port: number; stop(force?: boolean): void } } }).Bun;
  if (bun) {
    const srv = bun.serve({
      port,
      hostname,
      maxRequestBodySize: MAX_BODY,
      fetch(req: Request, server: { requestIP(r: Request): { address: string } | null }) {
        return handler(req, server.requestIP(req)?.address ?? '?');
      },
    });
    return Promise.resolve({ port: srv.port, stop: () => srv.stop(true) });
  }
  return new Promise((ok, bad) => {
    const srv = createServer(async (inc, out) => {
      if (trace) {
        // log_requests: biết chắc máy chủ đã gửi xong trả lời hay kết nối bị cắt trước đó
        const t0 = Date.now();
        out.on('finish', () => console.log(`[host] -> ${out.statusCode} ${inc.url?.split('?')[0]} in ${Date.now() - t0} ms`));
        out.on('close', () => {
          if (!out.writableFinished) console.log(`[host] -> closed before reply ${inc.url?.split('?')[0]} after ${Date.now() - t0} ms`);
        });
      }
      try {
        const req = await toRequest(inc);
        if (!req) {
          out.writeHead(413, { 'content-type': 'application/json' }).end('{"error":"too_large"}');
          return;
        }
        const res = await handler(req, inc.socket.remoteAddress ?? '?');
        const headers: Record<string, string | string[]> = {};
        res.headers.forEach((v, k) => (headers[k] = v));
        // Set-Cookie phải là nhiều header riêng (forEach gộp bằng dấu phẩy → trình duyệt chỉ nhận cái đầu)
        const cookies = res.headers.getSetCookie();
        if (cookies.length) headers['set-cookie'] = cookies;
        // Luôn gửi Content-Length như Express (HVM cũ): không dùng "chunked" — nginx / proxy trước PikaMC không đọc được
        // trả lời chunked (yêu cầu tới, máy chủ trả lời trong vài ms, nginx vẫn chờ tới 504). Chỉ file lớn đã có
        // content-length (bộ cài) mới gửi dạng luồng.
        if (!res.body || req.method === 'HEAD') {
          out.writeHead(res.status, headers);
          out.end();
        } else if (headers['content-length']) {
          out.writeHead(res.status, headers);
          Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream).pipe(out);
        } else {
          const buf = Buffer.from(await res.arrayBuffer());
          headers['content-length'] = String(buf.length);
          out.writeHead(res.status, headers);
          out.end(buf);
        }
      } catch (e) {
        console.error('[host] http error', e);
        if (!out.headersSent) out.writeHead(500, { 'content-type': 'application/json' });
        out.end('{"error":"server_error"}');
      }
    });
    // sau nginx: giữ kết nối lâu hơn proxy (mặc định Node 5 s < nginx 60 s → proxy dùng lại kết nối đã bị đóng)
    srv.keepAliveTimeout = 65_000;
    srv.headersTimeout = 66_000;
    srv.on('error', bad);
    srv.listen(port, hostname, () => {
      const a = srv.address();
      ok({ port: typeof a === 'object' && a ? a.port : port, stop: () => srv.close() });
    });
  });
}

async function toRequest(inc: IncomingMessage): Promise<Request | null> {
  const url = `http://${inc.headers.host ?? 'localhost'}${inc.url ?? '/'}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(inc.headers)) {
    if (v == null) continue;
    for (const x of Array.isArray(v) ? v : [v]) headers.append(k, x);
  }
  const method = inc.method ?? 'GET';
  if (method === 'GET' || method === 'HEAD') return new Request(url, { method, headers });
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const ch of inc) {
    size += (ch as Buffer).length;
    if (size > MAX_BODY) return null;
    chunks.push(ch as Buffer);
  }
  return new Request(url, { method, headers, body: Buffer.concat(chunks) });
}
