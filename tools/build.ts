// Build KamiAIO vào dist/KamiAIO:
//   app/            giao diện (main.js, theme.css, index.html, assets/ui, modules/<id> dựng sẵn)
//   lang/           ngôn ngữ app (en.json…)
//   packages/       gói module .kpkg.json (để host thử chạy kèm phát hành)
//   extension/      plugin trình duyệt (Chrome / Edge / Cốc Cốc: "Load unpacked" thư mục này)
//   config.example.txt, ffmpeg/ (đặt ffmpeg.exe vào đây khi phát hành)
//   KamiAIO.exe     (chỉ khi có cờ --exe; mặc định chỉ build phần web)
// Chạy: bun tools/build.ts [--exe] [--target=bun-windows-x64] [--host=https://host.that]
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { ModuleManifest } from '../src/shared/contracts.ts';
import { VERSION } from '../src/shared/app-version.ts';

const ROOT = join(import.meta.dir, '..');
const OUT = join(ROOT, 'dist', 'KamiAIO');
const APP = join(OUT, 'app');
const args = process.argv.slice(2);
const arg = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);

async function bundle(entry: string, outdir: string, naming: string, format: 'esm' | 'iife' = 'esm'): Promise<void> {
  const r = await Bun.build({ entrypoints: [entry], outdir, naming, target: 'browser', format, minify: true, sourcemap: 'none' });
  if (!r.success) {
    for (const l of r.logs) console.error(l);
    throw new Error(`build failed: ${relative(ROOT, entry)}`);
  }
}

function walkFiles(dir: string, base = dir, out: string[] = []): string[] {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, f.name);
    if (f.isDirectory()) walkFiles(p, base, out);
    else out.push(relative(base, p).split('\\').join('/'));
  }
  return out;
}

export async function build(): Promise<void> {
  const t0 = performance.now();
  rmSync(join(OUT, 'app'), { recursive: true, force: true });
  rmSync(join(OUT, 'packages'), { recursive: true, force: true });
  rmSync(join(OUT, 'lang'), { recursive: true, force: true });
  rmSync(join(OUT, 'extension'), { recursive: true, force: true });
  mkdirSync(APP, { recursive: true });

  // 1. app
  await bundle(join(ROOT, 'src', 'main.ts'), APP, 'main.js');
  const html = readFileSync(join(ROOT, 'src', 'index.html'), 'utf8').replaceAll('{{VERSION}}', VERSION);
  writeFileSync(join(APP, 'index.html'), html.replace(/(\/main\.js|\/theme\.css)/g, `$1?v=${VERSION}`));
  cpSync(join(ROOT, 'src', 'core', 'theme.css'), join(APP, 'theme.css'));
  cpSync(join(ROOT, 'assets', 'ui'), join(APP, 'assets', 'ui'), { recursive: true });
  cpSync(join(ROOT, 'lang'), join(OUT, 'lang'), { recursive: true });

  // 2. module dựng sẵn + gói .kpkg.json
  mkdirSync(join(OUT, 'packages'), { recursive: true });
  for (const id of readdirSync(join(ROOT, 'modules'))) {
    const src = join(ROOT, 'modules', id);
    if (!existsSync(join(src, 'manifest.json'))) continue;
    const manifest = JSON.parse(readFileSync(join(src, 'manifest.json'), 'utf8')) as ModuleManifest;
    if (manifest.id !== id) throw new Error(`modules/${id}: manifest id is "${manifest.id}"`);
    const dst = join(APP, 'modules', id);
    mkdirSync(dst, { recursive: true });
    await bundle(join(src, 'src', 'index.ts'), dst, manifest.entry);
    cpSync(join(src, 'manifest.json'), join(dst, 'manifest.json'));
    if (existsSync(join(src, 'lang'))) cpSync(join(src, 'lang'), join(dst, 'lang'), { recursive: true });
    if (existsSync(join(src, 'assets'))) cpSync(join(src, 'assets'), join(dst, 'assets'), { recursive: true });
    const files: Record<string, string> = {};
    for (const f of walkFiles(dst)) files[f] = readFileSync(join(dst, f)).toString('base64');
    writeFileSync(join(OUT, 'packages', `${id}-${manifest.version}.kpkg.json`), JSON.stringify({ manifest, files }));
  }

  // 2b. plugin trình duyệt (script thường, không ESM: content script không nạp được module)
  const EXT = join(OUT, 'extension');
  const extSrc = join(ROOT, 'extension');
  for (const f of ['background', 'content', 'page', 'popup']) await bundle(join(extSrc, 'src', `${f}.ts`), EXT, `${f}.js`, 'iife');
  const extManifest = JSON.parse(readFileSync(join(extSrc, 'manifest.json'), 'utf8')) as { version: string };
  extManifest.version = VERSION;
  writeFileSync(join(EXT, 'manifest.json'), JSON.stringify(extManifest, null, 2));
  for (const f of ['popup.html', 'popup.css', '_locales', 'icons']) cpSync(join(extSrc, f), join(EXT, f), { recursive: true });
  cpSync(join(ROOT, 'assets', 'ui', 'brand', 'logo-wide.png'), join(EXT, 'icons', 'logo-wide.png'));
  mkdirSync(join(EXT, 'font'), { recursive: true });
  for (const f of ['boldpixels.woff2', 'LICENSE-BoldPixels.txt']) cpSync(join(ROOT, 'assets', 'ui', 'font', f), join(EXT, 'font', f));

  // 3. cấu hình mẫu + chỗ đặt ffmpeg + giấy phép font
  cpSync(join(ROOT, 'agent', 'config.example.txt'), join(OUT, 'config.example.txt'));
  mkdirSync(join(OUT, 'ffmpeg'), { recursive: true });
  writeFileSync(
    join(OUT, 'ffmpeg', 'README.txt'),
    'Put ffmpeg.exe here (https://ffmpeg.org/download.html, Windows builds).\r\nKamiAIO uses it to take the sound out of karaoke videos.\r\n',
  );

  // 4. exe (tuỳ chọn)
  if (args.includes('--exe')) {
    const target = arg('target') ?? 'bun-windows-x64';
    const host = arg('host') ?? 'embedded';
    const exe = join(OUT, target.includes('windows') ? 'KamiAIO.exe' : 'KamiAIO');
    // Bun chỉ cho gắn icon / tên / phiên bản vào exe khi build trên chính Windows.
    const winOpts = target.includes('windows') && process.platform === 'win32'
      ? [`--windows-icon=${join(ROOT, 'assets', 'ui', 'brand', 'kamiaio.ico')}`, '--windows-title=KamiAIO', `--windows-version=${VERSION}.0`, '--windows-description=KamiAIO']
      : [];
    const p = Bun.spawnSync(
      ['bun', 'build', '--compile', `--target=${target}`, '--minify', ...winOpts, `--define`, `process.env.KAMI_DEFAULT_HOST=${JSON.stringify(host)}`, join(ROOT, 'agent', 'index.ts'), '--outfile', exe],
      { stdout: 'inherit', stderr: 'inherit' },
    );
    if (p.exitCode !== 0) throw new Error('exe build failed');
  }

  // Gói phát hành không được chứa file cấu hình thật (chỉ *.example.txt)
  for (const f of walkFiles(OUT)) {
    if (/(^|\/)config\.txt$/i.test(f) || /\.env$/i.test(f)) throw new Error(`secret-looking file in build: ${f}`);
  }
  console.log(`build ok → ${relative(ROOT, OUT)} (${Math.round(performance.now() - t0)} ms)`);
}

if (import.meta.main) await build();
