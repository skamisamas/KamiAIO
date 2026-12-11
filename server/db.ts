// Cơ sở dữ liệu SQLite của host. Migration chỉ THÊM, không xoá dữ liệu cũ.
import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const MIGRATIONS: string[] = [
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
];

export function openDb(file: string): Database {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new Database(file, { create: true });
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)');
  const row = db.query<{ value: string }, []>(`SELECT value FROM meta WHERE key='schema'`).get();
  let ver = row ? parseInt(row.value, 10) : 0;
  while (ver < MIGRATIONS.length) {
    db.transaction(() => {
      db.exec(MIGRATIONS[ver]!);
      ver++;
      db.run(`INSERT INTO meta(key,value) VALUES('schema',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [String(ver)]);
    })();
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
}

export interface SessionRow {
  token_hash: string;
  user_id: number;
  created_at: number;
  expires_at: number;
  unlocked_until: number;
  last_seen: number;
}
