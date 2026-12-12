// Cơ sở dữ liệu SQLite của host. Migration chỉ THÊM, không xoá dữ liệu cũ.
import { Db } from './sql.ts';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const MIGRATIONS: string[] = [
  `CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    pass_hash TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    pin_fail INTEGER NOT NULL DEFAULT 0,
    pin_locked_until INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    unlocked_until INTEGER NOT NULL DEFAULT 0,
    last_seen INTEGER NOT NULL,
    app_version TEXT
  );
  CREATE INDEX sessions_user ON sessions(user_id);
  CREATE TABLE licenses (
    user_id INTEGER NOT NULL REFERENCES users(id),
    module_id TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, module_id)
  );
  CREATE TABLE orders (
    code TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    module_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    paid_at INTEGER,
    tx_id TEXT
  );
  CREATE TABLE payment_tx (
    tx_id TEXT PRIMARY KEY,
    amount INTEGER NOT NULL,
    content TEXT NOT NULL,
    order_code TEXT,
    result TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );`,
  // 0.8.0 "Membership": gói thuê bao (license có hạn), đơn gói, dùng thử, chống lạm dụng, xác minh email
  `ALTER TABLE licenses ADD COLUMN expires_at INTEGER;
  ALTER TABLE orders ADD COLUMN kind TEXT NOT NULL DEFAULT 'module';
  ALTER TABLE orders ADD COLUMN plan_id TEXT;
  ALTER TABLE orders ADD COLUMN months INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN device_id TEXT;
  ALTER TABLE users ADD COLUMN reg_ip TEXT;
  UPDATE users SET email_verified=1;
  CREATE INDEX users_reg_ip ON users(reg_ip, created_at);
  CREATE TABLE trial_claims (
    device_id TEXT,
    user_id INTEGER NOT NULL,
    ip TEXT,
    at INTEGER NOT NULL
  );
  CREATE INDEX trial_device ON trial_claims(device_id);
  CREATE INDEX trial_user ON trial_claims(user_id);
  CREATE TABLE login_ips (
    ip TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (ip, user_id)
  );
  CREATE TABLE ip_blacklist (
    ip TEXT PRIMARY KEY,
    reason TEXT NOT NULL,
    at INTEGER NOT NULL
  );
  CREATE TABLE user_bans (
    user_id INTEGER PRIMARY KEY,
    until INTEGER NOT NULL,
    reason TEXT NOT NULL,
    at INTEGER NOT NULL
  );
  CREATE TABLE abuse_flags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip TEXT NOT NULL,
    kind TEXT NOT NULL,
    detail TEXT NOT NULL,
    at INTEGER NOT NULL
  );
  CREATE TABLE email_codes (
    user_id INTEGER PRIMARY KEY,
    code_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0,
    sent_at INTEGER NOT NULL
  );`,
  // 0.8.1: phiên đăng nhập trên web (cookie) tách khỏi phiên của app (Bearer)
  `ALTER TABLE sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'app';`,
  // 0.8.2: hộp thư hỗ trợ (trang /support → /admin)
  `CREATE TABLE support_msgs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    email TEXT NOT NULL,
    topic TEXT NOT NULL,
    body TEXT NOT NULL,
    order_code TEXT,
    ip TEXT NOT NULL,
    at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    reply TEXT,
    replied_at INTEGER
  );
  CREATE INDEX support_user ON support_msgs(user_id, at);
  CREATE INDEX support_ip ON support_msgs(ip, at);`,
];

export function openDb(file: string): Db {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new Db(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)');
  const row = db.get<{ value: string }>(`SELECT value FROM meta WHERE key='schema'`);
  let ver = row ? parseInt(row.value, 10) : 0;
  while (ver < MIGRATIONS.length) {
    db.tx(() => {
      db.exec(MIGRATIONS[ver]!);
      ver++;
      db.run(`INSERT INTO meta(key,value) VALUES('schema',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [String(ver)]);
    });
  }
  return db;
}

export interface UserRow {
  id: number;
  email: string;
  username: string;
  pass_hash: string;
  pin_hash: string;
  pin_fail: number;
  pin_locked_until: number;
  created_at: number;
  email_verified: number;
  device_id: string | null;
  reg_ip: string | null;
}

export interface SessionRow {
  token_hash: string;
  user_id: number;
  created_at: number;
  expires_at: number;
  unlocked_until: number;
  last_seen: number;
  /** 'app' (Bearer, agent giữ) hoặc 'web' (cookie của trang web) */
  kind: string;
}
