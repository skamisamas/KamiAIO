// E2E "Toolbox" (0.5.0): app Godot với cả 7 module cài sẵn, file âm thanh thử tạo bằng ffmpeg; kịch bản
// tests/godot/toolbox.gd bấm qua Audio Tools, Tempo & Key, Sample Library, Lyrics Pad, Project Notes, Reference A/B
// và phần mới của Karaoke (bỏ giọng, xuất MP4, màn stream), chụp ảnh tests/e2e/out/3*.png, 4*.png.
// Chạy: bun tests/e2e/toolbox.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runApp } from './run.ts';

const ROOT = join(import.meta.dir, '..', '..');
const ff = (args: string[]) => Bun.spawnSync(['ffmpeg', '-v', 'error', '-y', ...args]).exitCode === 0;

function fixtures(dir: string) {
  // bản mix: tiếng gõ 120 BPM + nốt A, nhỏ (~ -24 LUFS), stereo
  ff(['-f', 'lavfi', '-i', 'sine=f=220:d=10,volume=0.08', '-f', 'lavfi', '-i', "aevalsrc='if(lt(mod(t,0.5),0.03),sin(2*PI*1500*t),0)*0.6':d=10", '-filter_complex', '[0][1]amix=inputs=2,aformat=channel_layouts=stereo', '-ar', '44100', join(dir, 'mix.wav')]);
  // tham chiếu: to hơn (~ -12 LUFS)
  ff(['-f', 'lavfi', '-i', 'sine=f=330:d=10,volume=0.6', '-ac', '2', '-b:a', '128k', join(dir, 'ref.mp3')]);
  // loop trống 120 BPM 8 giây, 1 giây lặng ở đầu (cho cắt khoảng lặng)
  ff(['-f', 'lavfi', '-i', "aevalsrc='if(gt(t,1)*lt(mod(t-1,0.5),0.04),sin(2*PI*90*t)*exp(-30*mod(t-1,0.5)),0)':d=9", '-ar', '44100', join(dir, 'loop.wav')]);
  ff(['-f', 'lavfi', '-i', 'sine=f=60:d=1,afade=t=out:d=1', join(dir, 'kick.flac')]);
}

function prepare(home: string) {
  const dir = join(home, 'Karaoke', 'Demo Song');
  mkdirSync(dir, { recursive: true });
  ff(['-f', 'lavfi', '-i', 'sine=f=330:d=8', '-ac', '2', '-ar', '44100', join(dir, 'Demo Song.wav')]);
  const lines = [
    [0.5, 'Sing along with Kami'],
    [2.5, 'Every word lights up'],
    [4.5, 'Right on the beat'],
    [6.5, 'Until the very end'],
  ].map(([t, text]) => ({ t, text, end: null, words: null }));
  writeFileSync(join(dir, 'song.json'), JSON.stringify({ version: 1, title: 'Demo Song', artist: 'KamiAIO', lyrics: { lines, offset_ms: 0 }, offset_ms: 0, media: { wav: 'Demo Song.wav' }, created_at: 0, updated_at: 0 }, null, 2));
}

const ok = await runApp({ script: join(ROOT, 'tests', 'godot', 'toolbox.gd'), allModules: true, fixtures, prepare, timeoutSec: 300 });
console.log(ok ? 'toolbox e2e ok' : 'toolbox e2e failed');
process.exit(ok ? 0 : 1);
