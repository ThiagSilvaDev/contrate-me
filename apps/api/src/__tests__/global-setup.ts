import { PostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { migrateDatabase } from '../db/migrations.js';

const TEMPLATE_DB = 'contrate_me_template';

export interface TestDbConfig {
  adminUrl: string;
  templateDb: string;
}

declare module 'vitest' {
  export interface ProvidedContext {
    testDbConfig: TestDbConfig;
  }
}

function databaseUrlFor(adminUrl: string, database: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

export async function setup(project: TestProject): Promise<() => Promise<void>> {
  const container = await new PostgreSqlContainer('postgres:18-alpine')
    .withCommand([
      'postgres',
      '-c',
      'max_connections=300',
      '-c',
      'fsync=off',
      '-c',
      'synchronous_commit=off',
      '-c',
      'full_page_writes=off'
    ])
    .start();

  try {
    const adminUrl = container.getConnectionUri();
    const templateUrl = databaseUrlFor(adminUrl, TEMPLATE_DB);

    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    try {
      await admin.query(`CREATE DATABASE "${TEMPLATE_DB}"`);
    } finally {
      await admin.end();
    }

    await migrateDatabase(templateUrl);

    // Ensure no lingering session from the migrations blocks the first `CREATE DATABASE ... TEMPLATE`.
    const cleanupAdmin = new pg.Client({ connectionString: adminUrl });
    await cleanupAdmin.connect();
    try {
      await cleanupAdmin.query(
        'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
        [TEMPLATE_DB]
      );
    } finally {
      await cleanupAdmin.end();
    }

    project.provide('testDbConfig', { adminUrl, templateDb: TEMPLATE_DB });
  } catch (err) {
    await container.stop().catch(() => undefined);
    throw err;
  }

  return async () => {
    await container.stop();
  };
}
