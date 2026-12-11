// Giả lập BandLab Studio từ bản dump trang web (chủ tự lưu, KHÔNG có trong git) — chỉ để thử plugin tại máy.
//   bun tools/bandlab-sim/sim.ts [thư mục dump]     (mặc định $BANDLAB_DUMP hoặc /opt/bandlab-dump)
// Chromium mở với: --host-resolver-rules="MAP * 127.0.0.1:<cổng>, EXCLUDE localhost" --ignore-certificate-errors
// (chromiumArgs() trả sẵn), cookie sessionKey giả để Studio không đòi đăng nhập.
// Xem tools/bandlab-sim/README.md.
import { existsSync, mkdirSync, openSync, readSync, closeSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const HERE = import.meta.dir;
const CACHE = join(HERE, '.cache');
const TYPES: Record<string, string> = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm', '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg', '.txt': 'text/plain', '.ico': 'image/x-icon', '.webp': 'image/webp', '.gif': 'image/gif',
};

function head(path: string, n: number): string {
  const fd = openSync(path, 'r');
  const b = Buffer.alloc(n);
  readSync(fd, b, 0, n, 0);
  closeSync(fd);
  return b.toString('latin1');
}

function run(cmd: string[]) {
  const r = Bun.spawnSync(cmd, { stdout: 'pipe', stderr: 'pipe' });
  if (r.exitCode !== 0) throw new Error(`failed: ${cmd.join(' ')}\n${r.stderr.toString().slice(-2000)}`);
}

/** DevTools lưu wasm dạng chữ (WAT) → dịch lại thành nhị phân (cần python3 + wat2wasm của wabt). */
function prepareWasm(dump: string): Map<string, string> {
  const out = new Map<string, string>();
  const dir = join(dump, 'www.bandlab.com', 'web-app', 'common', 'workers');
  if (!existsSync(dir)) return out;
  mkdirSync(CACHE, { recursive: true });
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.wasm'))) {
    const src = join(dir, f);
    if (head(src, 4) === '\0asm') continue;
    const bin = join(CACHE, f);
    if (!existsSync(bin)) {
      console.log(`[sim] WAT → wasm: ${f}`);
      const fixed = join(CACHE, f + '.wat');
      run(['python3', join(HERE, 'fixwat.py'), src, fixed]);
      run(['wat2wasm', '--enable-all', fixed, '-o', bin]);
    }
    out.set(`/web-app/common/workers/${f}`, bin);
  }
  return out;
}

function ensureCert(): { cert: string; key: string } {
  const cert = join(CACHE, 'cert.pem');
  const key = join(CACHE, 'key.pem');
  if (!existsSync(cert)) {
    mkdirSync(CACHE, { recursive: true });
    run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '365', '-subj', '/CN=bandlab-sim', '-addext', 'subjectAltName=DNS:*.bandlab.com,DNS:bandlab.com']);
  }
  return { cert, key };
}

export interface Sim {
  port: number;
  /** cờ Chromium để mọi tên miền trỏ về máy giả lập */
  chromiumArgs(): string[];
  misses: string[];
  stop(): void;
}

export function startSim(dump = process.env.BANDLAB_DUMP ?? '/opt/bandlab-dump', port = Number(process.env.SIM_PORT ?? 8443)): Sim {
  if (!existsSync(join(dump, 'www.bandlab.com', 'studio.html'))) throw new Error(`no BandLab dump at ${dump}`);
  const wasm = prepareWasm(dump);
  const { cert, key } = ensureCert();
  const misses: string[] = [];

  const find = (host: string, path: string): string | null => {
    const p = decodeURIComponent(path);
    if (wasm.has(p)) return wasm.get(p)!;
    if (/\/workers\/encoderWorker-[^/]+\.js$/.test(p)) return join(HERE, 'stubs', 'encoderWorker.js');
    const base = join(dump, host);
    const c: string[] = [];
    if (host === 'www.bandlab.com' && (p === '/studio' || p.startsWith('/studio/') || p === '/')) c.push(join(base, 'studio.html'));
    c.push(join(base, p), join(base, p + '.html'), join(base, p, 'index.html'));
    return c.find((f) => f.startsWith(dump) && !f.includes('..') && existsSync(f) && statSync(f).isFile()) ?? null;
  };

  const server = Bun.serve({
    port,
    hostname: '127.0.0.1',
    tls: { cert: Bun.file(cert), key: Bun.file(key) },
    fetch(req) {
      const u = new URL(req.url);
      const host = (req.headers.get('host') ?? u.host).split(':')[0]!;
      const cors = { 'access-control-allow-origin': req.headers.get('origin') ?? '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      const f = find(host, u.pathname);
      if (!f) {
        const api = /\/api\//.test(u.pathname);
        if (misses.length < 500) misses.push(`${req.method} ${host}${u.pathname}`);
        return new Response(api ? '{}' : '', { status: api ? 200 : 404, headers: { ...cors, 'content-type': api ? 'application/json' : 'text/plain' } });
      }
      let ext = extname(f);
      if (ext === '.html' && /\.(js|css|json)\.html$/.test(f)) ext = extname(f.slice(0, -5));
      const type = f.includes('/api/') ? 'application/json' : TYPES[ext] ?? 'application/octet-stream';
      return new Response(Bun.file(f), { headers: { ...cors, 'content-type': type } });
    },
  });
  return {
    port: server.port!,
    misses,
    chromiumArgs: () => [`--host-resolver-rules=MAP * 127.0.0.1:${server.port}, EXCLUDE localhost, EXCLUDE 127.0.0.1`, '--ignore-certificate-errors', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'],
    stop: () => server.stop(true),
  };
}

if (import.meta.main) {
  const sim = startSim(process.argv[2]);
  console.log(`[sim] BandLab giả lập ở https://127.0.0.1:${sim.port}`);
  console.log(`[sim] Chromium: ${sim.chromiumArgs().map((a) => JSON.stringify(a)).join(' ')}`);
}
