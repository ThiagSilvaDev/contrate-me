import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'drizzle-orm';
import type { AppDatabase } from './client.js';

const active = new AsyncLocalStorage<true>();
let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs `work` as one transaction: everything it writes through `db` commits together,
 * or nothing does when it throws. A call made inside another transaction joins it.
 *
 * SQLite has one connection, so transactions run one at a time. Every query is
 * synchronous, so a transaction body that awaits only database calls never yields to
 * another request.
 */
export async function withTransaction<T>(db: AppDatabase, work: () => Promise<T>): Promise<T> {
  if (active.getStore()) return work();

  const run = async (): Promise<T> => {
    db.run(sql`BEGIN IMMEDIATE`);
    try {
      const result = await active.run(true, work);
      db.run(sql`COMMIT`);
      return result;
    } catch (error) {
      db.run(sql`ROLLBACK`);
      throw error;
    }
  };

  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}

/** The first row of a query result, or undefined when it has none. */
export function firstRow<T>(rows: readonly T[]): T | undefined {
  return rows[0];
}
