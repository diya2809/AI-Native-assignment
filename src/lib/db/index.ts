import "server-only";
import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";

/**
 * A tiny database seam with two implementations:
 *  - production: Amplify's managed Postgres, reached through @aws-amplifygen3/db-js
 *    (short-lived IAM tokens, no DATABASE_URL to leak)
 *  - local dev and tests: PGlite, real Postgres compiled to WASM, so the project runs
 *    with `npm install && npm run dev` and no Docker or cloud account.
 * Both speak the same SQL, and the same migration files build both schemas.
 */
export interface Queryable {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Db extends Queryable {
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
}

const MIGRATIONS_DIR = path.join(process.cwd(), "migrations");

function isAmplifyRuntime() {
  return Boolean(process.env.AMPLIFY_DATABASE_HOST);
}

async function createAmplifyDb(): Promise<Db> {
  const [{ default: pg }, { createDatabaseConnector }] = await Promise.all([
    import("pg"),
    import("@aws-amplifygen3/db-js"),
  ]);
  const connector = createDatabaseConnector();
  const pool = new pg.Pool({ ...(await connector.pgConfig()), max: 5 });
  return {
    query: <T>(sql: string, params?: unknown[]) =>
      pool.query(sql, params as unknown[]) as unknown as Promise<{ rows: T[] }>,
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const result = await fn({
          query: <T>(sql: string, params?: unknown[]) =>
            client.query(sql, params as unknown[]) as unknown as Promise<{ rows: T[] }>,
        });
        await client.query("commit");
        return result;
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

/** Creates a PGlite database and applies every migration. `dataDir` "memory://" is used by tests. */
export async function createPgliteDb(dataDir: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (!dataDir.includes("://")) await mkdir(dataDir, { recursive: true });
  const pglite = await PGlite.create(dataDir);
  await applyMigrations(pglite);
  return {
    query: <T>(sql: string, params?: unknown[]) => pglite.query<T>(sql, params),
    transaction: (fn) => pglite.transaction((tx) => fn({ query: (sql, params) => tx.query(sql, params) })),
  };
}

/**
 * Minimal migrator for PGlite. In production Amplify applies the same files on deploy
 * and records them itself, so this only ever runs locally.
 */
async function applyMigrations(db: {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(sql: string): Promise<unknown>;
}) {
  await db.exec(
    "create table if not exists _local_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const applied = new Set(
    (await db.query<{ name: string }>("select name from _local_migrations")).rows.map((r) => r.name),
  );
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
    await db.exec(`begin;\n${sql}\ninsert into _local_migrations (name) values ('${file}');\ncommit;`);
  }
}

// One connection per server process; survives Next.js dev hot reloads.
const globalForDb = globalThis as unknown as { __db?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!globalForDb.__db) {
    globalForDb.__db = (
      isAmplifyRuntime()
        ? createAmplifyDb()
        : createPgliteDb(process.env.PGLITE_DATA_DIR ?? path.join(process.cwd(), ".data", "pglite"))
    ).catch((error) => {
      globalForDb.__db = undefined; // let the next request retry instead of caching the failure
      throw error;
    });
  }
  return globalForDb.__db;
}
