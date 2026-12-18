import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const MIGRATIONS_DIR = path.join(process.cwd(), "migrations");

/**
 * Minimal migrator for PGlite. In production Amplify applies the same files on deploy
 * and records them itself, so this only ever runs locally.
 */
export async function applyMigrations(db: {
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
