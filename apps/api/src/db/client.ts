import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { logOutsideServer } from '../logging.js';
import { assertMigrated } from './migrations.js';
import { scopeToTransactions } from './transaction.js';

export type AppDatabase = PrismaClient;

export interface DatabaseHandle {
  db: AppDatabase;
  close: () => Promise<void>;
}

/** So a database that stops answering fails requests instead of holding them forever. */
const LIMITS = {
  connectionTimeoutMillis: 5_000,
  statement_timeout: 30_000,
  // Above the longest transaction (`withTransaction`).
  idle_in_transaction_session_timeout: 30_000
} satisfies pg.PoolConfig;

async function disconnect(prisma: PrismaClient, pool: pg.Pool): Promise<void> {
  try {
    await prisma.$disconnect();
  } finally {
    if (!pool.ended) {
      await pool.end();
    }
  }
}

async function closeOnFailure(step: Promise<unknown>, close: () => Promise<void>): Promise<void> {
  try {
    await step;
  } catch (error) {
    await close().catch(() => undefined);
    throw error;
  }
}

/** Connects to Postgres; refuses a database with pending migrations instead of changing it. */
export async function createDatabase(url: string): Promise<DatabaseHandle> {
  const pool = new pg.Pool({ connectionString: url, ...LIMITS });
  // An idle client that loses its connection must not crash the process.
  pool.on('error', (err) => logOutsideServer('error', 'Idle database connection failed', err));
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    await disconnect(prisma, pool);
  };

  const db = scopeToTransactions(prisma);
  await closeOnFailure(
    (async () => {
      await prisma.$connect();
      await assertMigrated(pool);
    })(),
    close
  );
  return { db, close };
}
