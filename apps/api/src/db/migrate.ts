import { loadConfig } from '../config.js';
import { migrateDatabase } from './migrations.js';

/** `mise run db:migrate`: applies pending migrations to `DATABASE_URL`. */
migrateDatabase(loadConfig().databaseUrl, { adopt: process.argv.includes('--adopt') }).then(
  () => console.log('[db] The database is up to date.'),
  (err: unknown) => {
    console.error(`[db] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
);
