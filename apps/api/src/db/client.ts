import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { runMigrations } from './migrations.js';
import * as schema from './schema.js';
import { ensureDefaultRecords } from './seed.js';

export type AppDatabase = BetterSQLite3Database<typeof schema>;

export interface DatabaseHandle {
  sqlite: Database.Database;
  db: AppDatabase;
  close: () => void;
}

export async function createDatabase(dbPath: string): Promise<DatabaseHandle> {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const sqlite = new Database(dbPath);
  sqlite.pragma('foreign_keys = ON');
  // Waits for a lock held by another connection (a migration script, a backup) instead of failing.
  sqlite.pragma('busy_timeout = 5000');
  if (dbPath !== ':memory:') {
    sqlite.pragma('journal_mode = WAL');
    // Safe with WAL: a power loss may drop the last commits but never corrupts the file.
    sqlite.pragma('synchronous = NORMAL');
  }

  runMigrations(sqlite);

  const db = drizzle(sqlite, { schema });
  await ensureDefaultRecords(db);

  return {
    sqlite,
    db,
    close: () => {
      if (!sqlite.open) return;
      // Folds the WAL back into the main file, so a closed database is one self-contained file.
      if (dbPath !== ':memory:') sqlite.pragma('wal_checkpoint(TRUNCATE)');
      sqlite.close();
    }
  };
}
