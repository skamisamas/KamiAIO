// Cấu hình agent: Documents/KamiAIO/config.txt (tạo từ mẫu ở lần chạy đầu).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { cfgBool, cfgInt, cfgStr, parseConfig, setConfigLine } from '../src/shared/configtxt.ts';
import { DEFAULT_HOST_URL } from './build-info.ts';

export interface AgentConfig {
  /** Documents/KamiAIO — chứa config.txt, lang/, modules/, data nội bộ */
  homeDir: string;
  configFile: string;
  /** thư mục file người dùng (Karaoke/...) */
  dataDir: string;
  /** thư mục cài đặt (chứa app/, lang/, ffmpeg/) */
  installDir: string;
  port: number;
  hostUrl: string;
  lang: string;
  openBrowser: boolean;
  browser: string;
  ffmpegPath: string;
  audioSampleRate: number;
  mp3Bitrate: string;
}

/** Thư mục Documents của người dùng (Windows có thể bị chuyển sang OneDrive). */
export function documentsDir(): string {
  if (process.env.KAMI_HOME) return dirname(process.env.KAMI_HOME);
  const home = homedir();
  const candidates = [process.env.OneDrive ? join(process.env.OneDrive, 'Documents') : '', join(home, 'Documents')];
  for (const c of candidates) if (c && existsSync(c)) return c;
  return home;
}

/** Thư mục cài đặt: cạnh file exe (bản build) hoặc dist/ trong repo (dev). */
export function findInstallDir(): string {
  if (process.env.KAMI_INSTALL_DIR) return resolve(process.env.KAMI_INSTALL_DIR);
  const exeDir = dirname(process.execPath);
  if (existsSync(join(exeDir, 'app', 'index.html'))) return exeDir;
  const repoDist = resolve(dirname(new URL(import.meta.url).pathname), '..', 'dist', 'KamiAIO');
  return repoDist;
}

export function loadAgentConfig(): AgentConfig {
  const homeDir = process.env.KAMI_HOME ? resolve(process.env.KAMI_HOME) : join(documentsDir(), 'KamiAIO');
  mkdirSync(homeDir, { recursive: true });
  const installDir = findInstallDir();
  const configFile = join(homeDir, 'config.txt');
  if (!existsSync(configFile)) {
    const tpl = [join(installDir, 'config.example.txt'), join(dirname(new URL(import.meta.url).pathname), 'config.example.txt')].find((p) => existsSync(p));
    writeFileSync(configFile, tpl ? readFileSync(tpl, 'utf8') : 'port = 17321\n');
  }
  const m = parseConfig(readFileSync(configFile, 'utf8'));
  const dd = cfgStr(m, 'data_dir', '');
  const ff = cfgStr(m, 'ffmpeg_path', '');
  const bundledFfmpeg = join(installDir, 'ffmpeg', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  return {
    homeDir,
    configFile,
    dataDir: dd ? (isAbsolute(dd) ? dd : resolve(homeDir, dd)) : homeDir,
    installDir,
    port: cfgInt(m, 'port', 17321, 1024, 65535),
    hostUrl: (process.env.KAMI_HOST_URL || cfgStr(m, 'host_url', '') || DEFAULT_HOST_URL).replace(/\/+$/, ''),
    lang: cfgStr(m, 'lang', 'en').toLowerCase(),
    openBrowser: process.env.KAMI_NO_BROWSER ? false : cfgBool(m, 'open_browser', true),
    browser: cfgStr(m, 'browser', 'default'),
    ffmpegPath: ff || (existsSync(bundledFfmpeg) ? bundledFfmpeg : 'ffmpeg'),
    audioSampleRate: cfgInt(m, 'audio_sample_rate', 48000, 8000, 192000),
    mp3Bitrate: cfgStr(m, 'mp3_bitrate', '320k'),
  };
}

/** Đổi một khoá trong config.txt (chỉ đúng dòng đó). */
export function saveConfigValue(cfg: AgentConfig, key: string, value: string): void {
  const text = readFileSync(cfg.configFile, 'utf8');
  writeFileSync(cfg.configFile, setConfigLine(text, key, value));
}
