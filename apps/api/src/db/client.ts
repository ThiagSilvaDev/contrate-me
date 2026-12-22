import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { assertMigrated } from './migrations.js';
import { scopeToTransactions } from './transaction.js';

export type AppDatabase = PrismaClient;

export interface DatabaseHandle {
  db: AppDatabase;
  close: () => Promise<void>;
}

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
  const pool = new pg.Pool({ connectionString: url });
  // An idle client that loses its connection must not crash the process.
  pool.on('error', (err) => console.error('[db] Idle connection failed:', err.message));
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
