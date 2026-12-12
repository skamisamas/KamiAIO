// Đọc server/config.txt (không có thì dùng config.example.txt làm mặc định).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { cfgBool, cfgInt, cfgList, cfgOrderMap, cfgStr, parseConfig, type ConfigMap } from '../src/shared/configtxt.ts';

export interface ServerConfig {
  raw: ConfigMap;
  file: string;
  port: number;
  publicUrl: string;
  dataDir: string;
  brandName: string;
  supportUrl: string;
  announcement: string;
  menuOrder: Record<string, number>;
  defaultModules: string[];
  heartbeatSec: number;
  offlineGraceSec: number;
  minAppVersion: string;
  sessionDays: number;
  pinUnlockHours: number;
  pinMaxFail: number;
  pinLockMinutes: number;
  allowRegister: boolean;
  rateLimitCount: number;
  rateLimitWindowSec: number;
  authLimitPerMin: number;
  adminUsers: string[];
  sepayWebhookKey: string;
  sepayWebhookSecret: string;
  sepayDesPrefix: string;
  orderDigits: number;
  sepayBank: string;
  sepayAccountNumber: string;
  sepayAccountName: string;
  orderPrefix: string;
  orderExpireMinutes: number;
  trustProxy: string;
  /** IP của reverse proxy (nginx / tunnel); rỗng = tin header từ mọi kết nối (chỉ dùng khi cổng không mở ra ngoài) */
  trustedProxies: string[];
  logRequests: boolean;
  backupHours: number;
  backupKeep: number;
  adminKey: string;
  appLatestVersion: string;
  appDownloadUrl: string;
  appSha256: string;
  appSize: number;
  modulePrice(id: string): number;
}

export function loadServerConfig(file?: string, overrides: Record<string, string> = {}): ServerConfig {
  const here = dirname(new URL(import.meta.url).pathname);
  const path = file ?? process.env.KAMI_SERVER_CONFIG ?? join(here, 'config.txt');
  const fallback = join(here, 'config.example.txt');
  const text = existsSync(path) ? readFileSync(path, 'utf8') : existsSync(fallback) ? readFileSync(fallback, 'utf8') : '';
  const m = parseConfig(text);
  for (const [k, v] of Object.entries(overrides)) m.set(k.toLowerCase(), v);
  const base = dirname(resolve(path));
  const dataDir = cfgStr(m, 'data_dir', 'data');
  return {
    raw: m,
    file: path,
    port: cfgInt(m, 'port', 8787, 1, 65535),
    publicUrl: cfgStr(m, 'public_url', 'http://127.0.0.1:8787').replace(/\/+$/, ''),
    dataDir: resolve(base, dataDir),
    brandName: cfgStr(m, 'brand_name', 'KamiAIO'),
    supportUrl: cfgStr(m, 'support_url', ''),
    announcement: cfgStr(m, 'announcement', ''),
    menuOrder: cfgOrderMap(m, 'menu_order'),
    defaultModules: cfgList(m, 'default_modules', ['karaoke']),
    heartbeatSec: cfgInt(m, 'heartbeat_sec', 30, 5, 3600),
    offlineGraceSec: cfgInt(m, 'offline_grace_sec', 90, 10, 86400),
    minAppVersion: cfgStr(m, 'min_app_version', '0.1.0'),
    sessionDays: cfgInt(m, 'session_days', 30, 1, 365),
    pinUnlockHours: cfgInt(m, 'pin_unlock_hours', 12, 1, 720),
    pinMaxFail: cfgInt(m, 'pin_max_fail', 5, 1, 100),
    pinLockMinutes: cfgInt(m, 'pin_lock_minutes', 15, 1, 1440),
    allowRegister: cfgBool(m, 'allow_register', true),
    rateLimitCount: cfgInt(m, 'rate_limit_count', 40, 1, 100000),
    rateLimitWindowSec: cfgInt(m, 'rate_limit_window_sec', 10, 1, 3600),
    authLimitPerMin: cfgInt(m, 'auth_limit_per_min', 10, 1, 10000),
    adminUsers: cfgList(m, 'admin_users', []).map((s) => s.toLowerCase()),
    sepayWebhookKey: cfgStr(m, 'sepay_webhook_key', ''),
    sepayWebhookSecret: cfgStr(m, 'sepay_webhook_secret', ''),
    sepayDesPrefix: cfgStr(m, 'sepay_des_prefix', ''),
    orderDigits: cfgInt(m, 'order_digits', 8, 4, 20),
    sepayBank: cfgStr(m, 'sepay_bank', ''),
    sepayAccountNumber: cfgStr(m, 'sepay_account_number', ''),
    sepayAccountName: cfgStr(m, 'sepay_account_name', ''),
    orderPrefix: cfgStr(m, 'order_prefix', 'KAMI').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || 'KAMI',
    orderExpireMinutes: cfgInt(m, 'order_expire_minutes', 30, 1, 1440),
    trustProxy: cfgStr(m, 'trust_proxy', 'no').toLowerCase(),
    trustedProxies: cfgList(m, 'trusted_proxies', []),
    logRequests: cfgBool(m, 'log_requests', false),
    backupHours: cfgInt(m, 'backup_hours', 6, 1, 24 * 30),
    backupKeep: cfgInt(m, 'backup_keep', 28, 1, 1000),
    adminKey: cfgStr(m, 'admin_key', ''),
    appLatestVersion: cfgStr(m, 'app_latest_version', ''),
    appDownloadUrl: cfgStr(m, 'app_download_url', ''),
    appSha256: cfgStr(m, 'app_sha256', '').toLowerCase(),
    appSize: cfgInt(m, 'app_size', 0, 0, 2 ** 40),
    modulePrice(id: string) {
      return cfgInt(m, `module.${id}.price`, 0, 0, 1_000_000_000);
    },
  };
}
