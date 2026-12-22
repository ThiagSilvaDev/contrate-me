import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

/** The API workspace, from both `src/db` and `dist/db`. */
const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const migrationsDir = path.join(apiDir, 'prisma/migrations');

/** The first migration: the schema databases already had when migrations were introduced. */
const BASELINE = '20261222000000_baseline';

type Queryable = pg.Client | pg.Pool;

async function migrationNames(): Promise<string[]> {
  const entries = await fs.readdir(migrationsDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort();
}

async function hasMigrationHistory(db: Queryable): Promise<boolean> {
  const { rows } = await db.query<{ found: string | null }>(
    `SELECT to_regclass('public._prisma_migrations')::text AS found`
  );
  return rows[0]?.found != null;
}

/** Refuses a database this version of the API cannot work with. Never changes it. */
export async function assertMigrated(db: Queryable): Promise<void> {
  const applied = (await hasMigrationHistory(db))
    ? (
        await db.query<{ migration_name: string }>(
          'SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL'
        )
      ).rows.map((row) => row.migration_name)
    : [];
  const pending = (await migrationNames()).filter((name) => !applied.includes(name));
  if (pending.length > 0) {
    throw new Error(
      `The database is missing ${pending.length} migration(s): ${pending.join(', ')}. ` +
        'Back it up, then run `mise run db:migrate`.'
    );
  }
}

/** Columns, indexes and constraints of one schema as sorted text lines, without its name. */
async function describeSchema(db: Queryable, schema: string): Promise<string[]> {
  const { rows } = await db.query<{ line: string }>(
    `SELECT format('column %s.%s %s %s default %s', c.table_name, c.column_name, c.data_type,
                   CASE c.is_nullable WHEN 'YES' THEN 'null' ELSE 'not null' END,
                   coalesce(c.column_default, '-')) AS line
       FROM information_schema.columns c
       JOIN information_schema.tables t USING (table_schema, table_name)
      WHERE c.table_schema = $1 AND t.table_type = 'BASE TABLE'
      UNION ALL
     SELECT 'index ' || indexdef FROM pg_indexes WHERE schemaname = $1
      UNION ALL
     SELECT format('constraint %s on %s: %s', con.conname, rel.relname, pg_get_constraintdef(con.oid))
       FROM pg_constraint con
       JOIN pg_class rel ON rel.oid = con.conrelid
      WHERE con.connamespace = $1::regnamespace AND con.contype <> 'n'`,
    [schema]
  );
  const prefix = new RegExp(`"?\\b${schema}\\b"?\\.`, 'g');
  return rows.map(({ line }) => line.replace(prefix, '')).sort();
}

/**
 * How a database without migration history differs from the baseline; empty when it can
 * adopt it. The baseline is built in a scratch schema inside a transaction that is always
 * rolled back, so nothing stays behind.
 */
async function baselineDifferences(client: pg.Client): Promise<string[]> {
  const scratch = 'contrate_me_baseline_check';
  const baseline = await fs.readFile(path.join(migrationsDir, BASELINE, 'migration.sql'), 'utf8');
  await client.query('BEGIN');
  try {
    const actual = await describeSchema(client, 'public');
    await client.query(`CREATE SCHEMA ${scratch}`);
    await client.query(`SET LOCAL search_path = ${scratch}`);
    await client.query(baseline);
    const expected = await describeSchema(client, scratch);
    return [
      ...expected.filter((line) => !actual.includes(line)).map((line) => `missing: ${line}`),
      ...actual.filter((line) => !expected.includes(line)).map((line) => `unexpected: ${line}`)
    ];
  } finally {
    await client.query('ROLLBACK');
  }
}

async function prismaMigrate(databaseUrl: string, args: string[]): Promise<void> {
  try {
    await execFileAsync(
      process.execPath,
      [require.resolve('prisma/build/index.js'), 'migrate', ...args],
      { cwd: apiDir, env: { ...process.env, DATABASE_URL: databaseUrl } }
    );
  } catch (err) {
    const { stdout = '', stderr = '' } = err as { stdout?: string; stderr?: string };
    throw new Error(`prisma migrate ${args[0]} failed:\n${stdout}\n${stderr}`.trim(), {
      cause: err
    });
  }
}

export interface MigrateOptions {
  /** Allows changing a database that has data but no migration history yet. */
  adopt?: boolean;
}

/**
 * Brings a database to the current schema. One created with `prisma db push`, before
 * migrations existed, is first checked against the baseline and only then marked as
 * having it; any difference stops here, with the database untouched.
 */
export async function migrateDatabase(
  databaseUrl: string,
  { adopt = false }: MigrateOptions = {}
): Promise<void> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  let needsBaseline = false;
  try {
    if (!(await hasMigrationHistory(client))) {
      const { rows } = await client.query(
        `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' LIMIT 1`
      );
      needsBaseline = rows.length > 0;
    }
    if (needsBaseline) {
      const differences = await baselineDifferences(client);
      if (differences.length > 0) {
        throw new Error(
          `This database does not match the baseline, so nothing was changed:\n${differences.join('\n')}`
        );
      }
      if (!adopt) {
        throw new Error(
          'This database was created before migrations existed. It matches the baseline and nothing ' +
            'was changed. Back it up with `pg_dump`, then run `mise run db:migrate -- --adopt`.'
        );
      }
    }
  } finally {
    await client.end();
  }
  if (needsBaseline) await prismaMigrate(databaseUrl, ['resolve', '--applied', BASELINE]);
  await prismaMigrate(databaseUrl, ['deploy']);
}
