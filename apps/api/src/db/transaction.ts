import { AsyncLocalStorage } from 'node:async_hooks';
import type { AppDatabase } from './client.js';

interface ActiveTransaction {
  root: AppDatabase;
  tx: AppDatabase;
}

const active = new AsyncLocalStorage<ActiveTransaction>();
const roots = new WeakMap<AppDatabase, AppDatabase>();

/**
 * Wraps a database so every query made through it during `withTransaction` runs in that
 * transaction. Repositories keep receiving `db` and never see a transaction object.
 */
export function scopeToTransactions(root: AppDatabase): AppDatabase {
  const scoped = new Proxy(root, {
    get(target, prop) {
      const current = active.getStore();
      const db = current?.root === target ? current.tx : target;
      const value: unknown = Reflect.get(db, prop, db);
      return typeof value === 'function' ? value.bind(db) : value;
    }
  });
  roots.set(scoped, root);
  return scoped;
}

/**
 * Runs `work` as one transaction: everything it writes through `db` commits together,
 * or nothing does when it throws. A call made inside another transaction joins it.
 */
export async function withTransaction<T>(db: AppDatabase, work: () => Promise<T>): Promise<T> {
  const root = roots.get(db) ?? db;
  if (active.getStore()?.root === root) return work();
  return root.$transaction((tx) => active.run({ root, tx: tx as unknown as AppDatabase }, work), {
    maxWait: 10_000,
    timeout: 15_000
  });
}

/** The first row of a query result, or undefined when it has none. */
export function firstRow<T>(rows: readonly T[]): T | undefined {
  return rows[0];
}
