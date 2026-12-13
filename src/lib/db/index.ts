/**
 * Database access. Two interchangeable drivers behind one tiny interface:
 *  - PGlite (embedded PostgreSQL, WASM) when DATABASE_URL is not set -> demo mode, zero setup.
 *  - postgres.js when DATABASE_URL is set -> Supabase or any PostgreSQL.
 * Both run the same SQL migrations in db/migrations. Server-only module.
 */
import fs from "node:fs";
import path from "node:path";

export type Row = Record<string, unknown>;
export interface Db {
  driver: "pglite" | "postgres";
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
}

type Global = typeof globalThis & { __goatDb?: Promise<Db> };
const g = globalThis as Global;

export function getDb(): Promise<Db> {
  if (!g.__goatDb) {
    g.__goatDb = init().catch((err) => {
      g.__goatDb = undefined; // allow retry on next request
      throw err;
    });
  }
  return g.__goatDb;
}

export const isDemoDatabase = () => !process.env.DATABASE_URL;

async function init(): Promise<Db> {
  const db = process.env.DATABASE_URL ? await openPostgres(process.env.DATABASE_URL) : await openPglite();
  await migrate(db);
  const shouldSeed = isDemoDatabase() || process.env.SEED_SYNTHETIC === "true";
  const seed = await import("@/lib/demo/seed");
  if (shouldSeed) await seed.ensureSeeded(db);
  else {
    // Live database: reference data (catalogue, QR campaigns, consent texts) and editable defaults only.
    await seed.seedReferenceData(db);
    await seed.seedProgrammeDefaults(db, false);
  }
  return db;
}

async function openPglite(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  // Serverless file systems are read-only: fall back to in-memory there.
  const dir =
    process.env.PGLITE_DATA_DIR ??
    (process.env.VERCEL ? "memory://" : path.join(process.cwd(), ".data", "pglite"));
  if (!dir.startsWith("memory://")) fs.mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir);
  const wrap = (q: Pick<typeof pg, "query" | "exec">): Omit<Db, "tx" | "driver"> => ({
    async query<T>(sql: string, params: unknown[] = []) {
      const r = await q.query<T>(sql, params);
      return r.rows;
    },
    async exec(sql: string) {
      await q.exec(sql);
    },
  });
  const base = wrap(pg);
  const db: Db = {
    driver: "pglite",
    ...base,
    tx: (fn) => pg.transaction(async (t) => fn({ driver: "pglite", ...wrap(t), tx: (f) => f(db) })),
  };
  return db;
}

async function openPostgres(url: string): Promise<Db> {
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, { max: 5, prepare: false, idle_timeout: 20 });
  type Q = typeof sql;
  const wrap = (s: Q): Db => ({
    driver: "postgres",
    async query<T>(text: string, params: unknown[] = []) {
      return (await s.unsafe(text, params as never[])) as unknown as T[];
    },
    async exec(text: string) {
      await s.unsafe(text);
    },
    tx: (fn) => sql.begin((t) => fn(wrap(t as unknown as Q))) as unknown as Promise<never>,
  });
  return wrap(sql);
}

export function migrationsDir() {
  return path.join(process.cwd(), "db", "migrations");
}

async function migrate(db: Db) {
  await db.exec(`create table if not exists schema_migrations (
    name text primary key, applied_at timestamptz not null default now())`);
  const applied = new Set((await db.query<{ name: string }>("select name from schema_migrations")).map((r) => r.name));
  const files = fs.readdirSync(migrationsDir()).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    if (applied.has(f)) continue;
    const text = fs.readFileSync(path.join(migrationsDir(), f), "utf8");
    await db.tx(async (t) => {
      await t.exec(text);
      await t.query("insert into schema_migrations(name) values ($1)", [f]);
    });
  }
}

/**
 * Bulk insert via json_populate_recordset: one statement per table, works on PGlite and Postgres.
 * Columns not present in the objects take their defaults only if omitted from `columns`.
 */
export async function bulkInsert(db: Db, table: string, columns: string[], rows: Row[], chunk = 2000) {
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk).map((r) => Object.fromEntries(columns.map((c) => [c, r[c] ?? null])));
    const cols = columns.map((c) => `"${c}"`).join(",");
    await db.query(
      `insert into ${table} (${cols}) select ${cols} from json_populate_recordset(null::${table}, $1::json)`,
      [JSON.stringify(part)],
    );
  }
}
