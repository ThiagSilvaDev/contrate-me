import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type pg from 'pg';
import { StartupError } from '../lib/startup-error.js';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

/** The API workspace, from both `src/db` and `dist/db`. */
const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const migrationsDir = path.join(apiDir, 'prisma/migrations');

async function migrationNames(): Promise<string[]> {
  const entries = await fs.readdir(migrationsDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort();
}

async function appliedMigrations(pool: pg.Pool): Promise<string[]> {
  const { rows: history } = await pool.query<{ found: string | null }>(
    `SELECT to_regclass('public._prisma_migrations')::text AS found`
  );
  if (!history[0]?.found) return [];
  const { rows } = await pool.query<{ migration_name: string }>(
    'SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL'
  );
  return rows.map((row) => row.migration_name);
}

/** Refuses a database this version of the API cannot work with. Never changes it. */
export async function assertMigrated(pool: pg.Pool): Promise<void> {
  const applied = await appliedMigrations(pool);
  const pending = (await migrationNames()).filter((name) => !applied.includes(name));
  if (pending.length > 0) {
    throw new StartupError(
      `The database is missing ${pending.length} migration(s): ${pending.join(', ')}. ` +
        'Back it up, then run `mise run db:migrate`.'
    );
  }
}

/** Brings a database to the current schema; one that is already there stays as it is. */
export async function migrateDatabase(databaseUrl: string): Promise<void> {
  try {
    await execFileAsync(
      process.execPath,
      [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
      { cwd: apiDir, env: { ...process.env, DATABASE_URL: databaseUrl } }
    );
  } catch (err) {
    const { stdout = '', stderr = '' } = err as { stdout?: string; stderr?: string };
    throw new Error(`prisma migrate deploy failed:\n${stdout}\n${stderr}`.trim(), { cause: err });
  }
}
