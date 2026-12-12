// Build KamiAIO cho Windows vào dist/KamiAIO (= đúng cấu trúc thư mục cài):
//   KamiAIO.exe          app Godot (pck nhúng trong exe)                       [--exe]
//   KamiAIO-agent.exe    agent Bun chạy ngầm (máy chủ nội bộ, ffmpeg, BandLab)  [--exe]
//   modules/<id>/        module dựng sẵn (main.gd + script + manifest + lang)
//   packages/            gói module .kpkg.json (cho host / kho module)
//   lang/                ngôn ngữ app
//   fonts/               BoldPixels (agent dùng cho video karaoke MP4)
//   ffmpeg/              ffmpeg.exe bản LGPL (BtbN) + giấy phép                [--ffmpeg]
//   licenses/            giấy phép Godot, Bun, BoldPixels, ffmpeg
//   config.example.txt, kamiaio.ico, README.txt, CAP-NHAT.txt
// --installer = --exe --ffmpeg + bộ cài NSIS → release/KamiAIO-Setup-<ver>.exe. Ký bằng khoá của chủ nếu có
//   KAMI_SIGN_PFX + KAMI_SIGN_PASS_FILE (xem tools/sign.ts); không có → bản chưa ký, in rõ.
// Chạy: bun tools/build.ts [--exe] [--ffmpeg] [--installer] [--host=https://host.that]
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { ModuleManifest } from '../src/shared/contracts.ts';
import { VERSION } from '../src/shared/app-version.ts';
import { planSigning, signFiles, whichBin } from './sign.ts';

const ROOT = join(import.meta.dir, '..');
/** Danh sách sha256 các bản (HTTPS, repo của chủ). Agent đối chiếu trước khi cài bản tải qua http. */
export const DEFAULT_UPDATE_MANIFEST = 'https://raw.githubusercontent.com/skamisamas/KamiAIO/refs/heads/claude/kamiaio-v0.1.0/release-hashes.json';
export const HASHES_FILE = join(ROOT, 'release-hashes.json');
const OUT = join(ROOT, 'dist', 'KamiAIO');
const RELEASE = join(ROOT, 'release');
const CACHE = join(ROOT, 'dist', '.cache');
const FFMPEG_URL = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-lgpl.zip';
const args = process.argv.slice(2);
const arg = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const flag = (k: string) => args.includes(`--${k}`);

function walkFiles(dir: string, base = dir, out: string[] = []): string[] {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, f.name);
    if (f.isDirectory()) walkFiles(p, base, out);
    else out.push(relative(base, p).split('\\').join('/'));
  }
  return out;
}

function sh(cmd: string[], what: string, cwd = ROOT): void {
  const p = Bun.spawnSync(cmd, { cwd, stdout: 'inherit', stderr: 'inherit' });
  if (p.exitCode !== 0) throw new Error(`${what} failed (${cmd[0]} exit ${p.exitCode})`);
}

/** Module: chép nguồn (không .uid / .import) vào modules/<id> (chỉ module cài sẵn) và đóng gói .kpkg.json (mọi module).
 *  Manifest `"builtin": false` = chỉ bán / tặng qua kho, không có sẵn trong bản cài. */
function buildModules(): void {
  for (const d of ['modules', 'packages']) rmSync(join(OUT, d), { recursive: true, force: true });
  mkdirSync(join(OUT, 'packages'), { recursive: true });
  for (const id of readdirSync(join(ROOT, 'modules'))) {
    const src = join(ROOT, 'modules', id);
    if (!existsSync(join(src, 'manifest.json'))) continue;
    const manifest = JSON.parse(readFileSync(join(src, 'manifest.json'), 'utf8')) as ModuleManifest;
    if (manifest.id !== id) throw new Error(`modules/${id}: manifest id is "${manifest.id}"`);
    if (!existsSync(join(src, manifest.entry))) throw new Error(`modules/${id}: entry ${manifest.entry} missing`);
    const dst = join(OUT, 'modules', id);
    const files: Record<string, string> = {};
    for (const f of walkFiles(src)) {
      if (/\.(uid|import)$/.test(f) || f.endsWith('README.md')) continue;
      const data = readFileSync(join(src, f));
      if (manifest.builtin !== false) {
        mkdirSync(join(dst, f, '..'), { recursive: true });
        writeFileSync(join(dst, f), data);
      }
      files[f] = data.toString('base64');
    }
    writeFileSync(join(OUT, 'packages', `${id}-${manifest.version}.kpkg.json`), JSON.stringify({ manifest, files }));
  }
}

function buildAgent(): void {
  const host = arg('host') ?? 'embedded';
  if (host.startsWith('http://') && !/^http:\/\/(127\.0\.0\.1|localhost)/.test(host))
    console.warn(`WARNING: --host=${host} is plain http — passwords / PIN travel unencrypted; app updates are checked against release-hashes.json (HTTPS) — commit + push it.`);
  // Bun chỉ gắn icon / tên vào exe khi build trên chính Windows; build chéo từ Linux thì exe agent không có icon.
  const winOpts = process.platform === 'win32'
    ? [`--windows-icon=${join(ROOT, 'app', 'assets', 'ui', 'brand', 'kamiaio.ico')}`, '--windows-hide-console', '--windows-title=KamiAIO agent', `--windows-version=${VERSION}.0`]
    : [];
  sh(['bun', 'build', '--compile', '--target=bun-windows-x64', '--minify', ...winOpts, '--define', `process.env.KAMI_DEFAULT_HOST=${JSON.stringify(host)}`, '--define', `process.env.KAMI_UPDATE_MANIFEST=${JSON.stringify(arg('update-manifest') ?? DEFAULT_UPDATE_MANIFEST)}`, join(ROOT, 'agent', 'index.ts'), '--outfile', join(OUT, 'KamiAIO-agent.exe')], 'agent exe');
}

function buildApp(): void {
  const godot = process.env.GODOT ?? 'godot';
  sh([godot, '--headless', '--path', join(ROOT, 'app'), '--import'], 'godot import');
  sh([godot, '--headless', '--path', join(ROOT, 'app'), '--export-release', 'Windows Desktop', join(OUT, 'KamiAIO.exe')], 'godot export');
  if (!existsSync(join(OUT, 'KamiAIO.exe'))) throw new Error('godot export produced no KamiAIO.exe');
}

async function fetchFfmpeg(): Promise<void> {
  mkdirSync(CACHE, { recursive: true });
  const zip = join(CACHE, 'ffmpeg-win64-lgpl.zip');
  const fresh = existsSync(zip) && Date.now() - statSync(zip).mtimeMs < 7 * 86400_000;
  if (!fresh) {
    console.log('downloading ffmpeg (BtbN, win64, LGPL)…');
    const r = await fetch(FFMPEG_URL);
    if (!r.ok) throw new Error(`ffmpeg download failed: ${r.status}`);
    await Bun.write(zip, r);
  }
  const tmp = join(CACHE, 'ffmpeg-x');
  rmSync(tmp, { recursive: true, force: true });
  sh(['unzip', '-q', '-o', zip, '*/bin/ffmpeg.exe', '*/LICENSE.txt', '-d', tmp], 'unzip ffmpeg');
  const top = readdirSync(tmp)[0]!;
  rmSync(join(OUT, 'ffmpeg'), { recursive: true, force: true });
  mkdirSync(join(OUT, 'ffmpeg'), { recursive: true });
  cpSync(join(tmp, top, 'bin', 'ffmpeg.exe'), join(OUT, 'ffmpeg', 'ffmpeg.exe'));
  cpSync(join(tmp, top, 'LICENSE.txt'), join(OUT, 'licenses', 'ffmpeg-LGPL.txt'));
  writeFileSync(
    join(OUT, 'ffmpeg', 'README.txt'),
    `ffmpeg (LGPL build by BtbN, ${FFMPEG_URL}).\r\nSource code: https://github.com/FFmpeg/FFmpeg — build scripts: https://github.com/BtbN/FFmpeg-Builds\r\nLicense: see ..\\licenses\\ffmpeg-LGPL.txt\r\n`,
  );
  rmSync(tmp, { recursive: true, force: true });
}

/** Ghi sha256 + cỡ bộ cài vào release-hashes.json (commit + push cùng bản: app tải qua http chỉ cài khi khớp file này). */
export function recordHash(setup: string, file = HASHES_FILE, version = VERSION): void {
  const data = readFileSync(setup);
  const sha256 = new Bun.CryptoHasher('sha256').update(data).digest('hex');
  let m: { releases: Record<string, { sha256: string; size: number }> } = { releases: {} };
  try {
    m = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    /* chưa có */
  }
  m.releases ??= {};
  m.releases[version] = { sha256, size: data.length };
  // giữ 20 bản mới nhất
  const keep = Object.keys(m.releases).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).slice(0, 20);
  m.releases = Object.fromEntries(keep.map((v) => [v, m.releases[v]!]));
  writeFileSync(file, `${JSON.stringify(m, null, 2)}\n`);
  console.log(`release-hashes.json: ${version} = ${sha256} — commit + push it before players update`);
}

function buildInstaller(): string {
  mkdirSync(RELEASE, { recursive: true });
  const out = join(RELEASE, `KamiAIO-Setup-${VERSION}.exe`);
  sh(['makensis', '-V2', `-DVERSION=${VERSION}`, `-DSRC=${OUT}`, `-DOUT=${out}`, join(ROOT, 'tools', 'installer', 'kamiaio.nsi')], 'installer');
  return out;
}

export async function build(): Promise<void> {
  const t0 = performance.now();
  const installer = flag('installer');
  const exe = installer || flag('exe');
  mkdirSync(OUT, { recursive: true });
  // dọn phần cũ của bản web (0.1–0.2)
  for (const d of ['app', 'extension', 'KamiAIO']) rmSync(join(OUT, d), { recursive: true, force: true });
  rmSync(join(OUT, 'lang'), { recursive: true, force: true });
  cpSync(join(ROOT, 'lang'), join(OUT, 'lang'), { recursive: true });
  buildModules();
  cpSync(join(ROOT, 'agent', 'config.example.txt'), join(OUT, 'config.example.txt'));
  cpSync(join(ROOT, 'app', 'assets', 'ui', 'brand', 'kamiaio.ico'), join(OUT, 'kamiaio.ico'));
  cpSync(join(ROOT, 'tools', 'installer', 'README.txt'), join(OUT, 'README.txt'));
  if (existsSync(join(ROOT, 'CAP-NHAT.txt'))) cpSync(join(ROOT, 'CAP-NHAT.txt'), join(OUT, 'CAP-NHAT.txt'));
  rmSync(join(OUT, 'licenses'), { recursive: true, force: true });
  cpSync(join(ROOT, 'tools', 'installer', 'licenses'), join(OUT, 'licenses'), { recursive: true });
  cpSync(join(ROOT, 'app', 'assets', 'ui', 'font', 'LICENSE-BoldPixels.txt'), join(OUT, 'licenses', 'BoldPixels.txt'));
  mkdirSync(join(OUT, 'fonts'), { recursive: true });
  cpSync(join(ROOT, 'app', 'assets', 'ui', 'font', 'boldpixels.ttf'), join(OUT, 'fonts', 'boldpixels.ttf'));
  if (installer || flag('ffmpeg')) await fetchFfmpeg();
  else if (!existsSync(join(OUT, 'ffmpeg', 'ffmpeg.exe'))) {
    mkdirSync(join(OUT, 'ffmpeg'), { recursive: true });
    writeFileSync(join(OUT, 'ffmpeg', 'README.txt'), 'Put ffmpeg.exe here (build with --ffmpeg to download the LGPL build).\r\n');
  }
  if (exe) {
    buildAgent();
    buildApp();
  }
  // Gói phát hành không được chứa file cấu hình thật / dữ liệu (chỉ *.example.txt)
  for (const f of walkFiles(OUT)) {
    if (/(^|\/)config\.txt$/i.test(f) || /\.env$/i.test(f) || /(^|\/)(data|\.dev-data)\//.test(f) || /bandlab-dump/i.test(f)) throw new Error(`secret-looking file in build: ${f}`);
  }
  let setup = '';
  let signed = '';
  if (exe) {
    const plan = planSigning(process.env, whichBin);
    if (plan.ok) {
      const n = signFiles(plan, [join(OUT, 'KamiAIO.exe'), join(OUT, 'KamiAIO-agent.exe')]);
      signed = `signed ${n} exe`;
    } else signed = `UNSIGNED (${plan.reason})`;
    if (installer) {
      setup = buildInstaller();
      if (plan.ok) signFiles(plan, [setup]);
      recordHash(setup);
    }
  }
  console.log(`build ok → ${relative(ROOT, OUT)}${setup ? ` + ${relative(ROOT, setup)}` : ''}${signed ? ` — ${signed}` : ''} (${Math.round(performance.now() - t0)} ms)`);
}

if (import.meta.main) await build();
