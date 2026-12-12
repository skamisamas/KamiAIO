// SQLite dùng chung cho Bun (bun:sqlite) và Node (node:sqlite, Node ≥ 22.5). Máy chủ thật (PikaMC) chỉ có Node,
// agent (host thử chạy kèm) và test chạy Bun → mọi truy vấn của server đi qua lớp này.

export type SqlValue = string | number | bigint | null | Uint8Array;
export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

interface Stmt {
  run(...p: SqlValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...p: SqlValue[]): unknown;
  all(...p: SqlValue[]): unknown[];
}
interface RawDb {
  exec(sql: string): void;
  close(): void;
}

const IS_BUN = typeof (globalThis as { Bun?: unknown }).Bun !== 'undefined';
// Tên module ghép lúc chạy để bộ đóng gói (bun build --target=node) không cố nạp bun:sqlite.
const engine: Record<string, unknown> = await import(IS_BUN ? ['bun', 'sqlite'].join(':') : ['node', 'sqlite'].join(':'));

export const SQL_ENGINE = IS_BUN ? 'bun:sqlite' : 'node:sqlite';

export class Db {
  private raw: RawDb;
  private stmts = new Map<string, Stmt>();
  private depth = 0;

  constructor(public readonly file: string) {
    if (IS_BUN) {
      const D = engine.Database as new (f: string, o: { create: boolean }) => RawDb;
      this.raw = new D(file, { create: true });
    } else {
      const D = engine.DatabaseSync as new (f: string) => RawDb;
      this.raw = new D(file);
    }
  }

  private stmt(sql: string): Stmt {
    let s = this.stmts.get(sql);
    if (!s) {
      const r = this.raw as unknown as { query?(q: string): Stmt; prepare(q: string): Stmt };
      s = IS_BUN ? r.query!(sql) : r.prepare(sql);
      this.stmts.set(sql, s);
    }
    return s;
  }

  exec(sql: string): void {
    this.raw.exec(sql);
  }

  run(sql: string, params: SqlValue[] = []): RunResult {
    const r = this.stmt(sql).run(...params);
    return { changes: Number(r?.changes ?? 0), lastInsertRowid: Number(r?.lastInsertRowid ?? 0) };
  }

  get<T>(sql: string, params: SqlValue[] = []): T | null {
    const v = this.stmt(sql).get(...params);
    return v == null ? null : ({ ...(v as object) } as T);
  }

  all<T>(sql: string, params: SqlValue[] = []): T[] {
    return this.stmt(sql).all(...params).map((v) => ({ ...(v as object) }) as T);
  }

  /** Chạy fn trong một giao dịch (lồng nhau thì dùng chung giao dịch ngoài). */
  tx<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.exec('BEGIN IMMEDIATE');
    this.depth++;
    try {
      const out = fn();
      this.exec('COMMIT');
      return out;
    } catch (e) {
      try {
        this.exec('ROLLBACK');
      } catch {
        /* đã rollback */
      }
      throw e;
    } finally {
      this.depth--;
    }
  }

  close(): void {
    this.stmts.clear();
    this.raw.close();
  }
}
