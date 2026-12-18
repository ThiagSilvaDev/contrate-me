import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import * as schema from './schema.js';
import { ensureDefaultRecords } from './seed.js';
import { scopeToTransactions } from './transaction.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each driver has its own result type
export type AppDatabase = PgDatabase<PgQueryResultHKT & any, typeof schema>;

export interface DatabaseHandle {
  db: AppDatabase;
  close: () => Promise<void>;
}

/** The generated SQL migrations, from both `src/db` and the compiled `dist/db`. */
const migrationsFolder = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../drizzle'
);

/** In-process Postgres, used by the tests and the fake-AI mode: `pglite://memory` or `pglite:<dir>`. */
const PGLITE_PREFIX = 'pglite:';
export const IN_MEMORY_DATABASE_URL = 'pglite://memory';
let memoryTemplate: Promise<Blob | File> | undefined;

async function connect(url: string): Promise<DatabaseHandle> {
  if (url === IN_MEMORY_DATABASE_URL) {
    // Tests open many databases: each starts from a copy of one migrated template.
    memoryTemplate ??= (async () => {
      const template = await PGlite.create();
      try {
        await migratePglite(drizzlePglite(template, { schema }), { migrationsFolder });
        return await template.dumpDataDir('none');
      } finally {
        await template.close();
      }
    })().catch((error: unknown) => {
      // A failed build is retried by the next database instead of failing every one.
      memoryTemplate = undefined;
      throw error;
    });
    const client = await PGlite.create({ loadDataDir: await memoryTemplate });
    return { db: drizzlePglite(client, { schema }), close: () => client.close() };
  }
  if (url.startsWith(PGLITE_PREFIX)) {
    const dir = url.slice(PGLITE_PREFIX.length);
    fs.mkdirSync(dir, { recursive: true });
    const client = await PGlite.create(dir);
    const db = drizzlePglite(client, { schema });
    await closeOnFailure(migratePglite(db, { migrationsFolder }), () => client.close());
    return { db, close: () => client.close() };
  }

  const pool = new pg.Pool({ connectionString: url });
  // An idle client that loses its connection must not crash the process.
  pool.on('error', (err) => console.error('[db] Idle connection failed:', err.message));
  const db = drizzlePg(pool, { schema });
  await closeOnFailure(migratePg(db, { migrationsFolder }), () => pool.end());
  return { db, close: () => pool.end() };
}

async function closeOnFailure(step: Promise<unknown>, close: () => Promise<void>): Promise<void> {
  try {
    await step;
  } catch (error) {
    await close().catch(() => undefined);
    throw error;
  }
}

/** Connects, applies pending migrations and makes sure the default profile exists. */
export async function createDatabase(url: string): Promise<DatabaseHandle> {
  const handle = await connect(url);
  let closed = false;
  const db = scopeToTransactions(handle.db);
  await closeOnFailure(ensureDefaultRecords(db), handle.close);
  return {
    db,
    close: async () => {
      if (closed) return;
      closed = true;
      await handle.close();
    }
  };
}
