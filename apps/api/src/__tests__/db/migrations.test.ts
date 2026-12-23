import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDatabase } from '../../db/client.js';
import { migrateDatabase } from '../../db/migrations.js';
import { ensureAdmin, listAccess } from '../../repositories/access-repository.js';

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('migrateDatabase', () => {
  let url: string;
  let name: string;

  async function query(sql: string, target = url): Promise<Record<string, unknown>[]> {
    const client = new pg.Client({ connectionString: target });
    await client.connect();
    try {
      const result = await client.query(sql);
      return result.rows ?? [];
    } finally {
      await client.end();
    }
  }

  beforeEach(async () => {
    const { adminUrl } = inject('testDbConfig');
    name = `migrate_${crypto.randomUUID().replace(/-/g, '')}`;
    await query(`CREATE DATABASE "${name}"`, adminUrl);
    const target = new URL(adminUrl);
    target.pathname = `/${name}`;
    url = target.toString();
  });

  afterEach(async () => {
    await query(`DROP DATABASE "${name}" WITH (FORCE)`, inject('testDbConfig').adminUrl);
  });

  it('takes an empty database to one the API accepts, and changes nothing after that', async () => {
    await expect(createDatabase(url)).rejects.toThrow(/missing \d+ migration\(s\)/);

    await migrateDatabase(url);
    const { db, close } = await createDatabase(url);
    try {
      await ensureAdmin(db, 'dona@exemplo.com');
      await migrateDatabase(url);
      // Again, as every start does.
      await ensureAdmin(db, 'dona@exemplo.com');
      expect(await listAccess(db)).toEqual([
        expect.objectContaining({
          email: 'dona@exemplo.com',
          role: 'admin',
          limit: { kind: 'none' }
        })
      ]);
    } finally {
      await close();
    }
  }, 30_000);

  it('leads to exactly what schema.prisma describes', async () => {
    await migrateDatabase(url);
    const prisma = createRequire(import.meta.url).resolve('prisma/build/index.js');
    // Exits with 2, which rejects, when they differ.
    await promisify(execFile)(
      process.execPath,
      [
        prisma,
        ...['migrate', 'diff', '--from-config-datasource'],
        ...['--to-schema', 'prisma/schema.prisma', '--exit-code']
      ],
      { cwd: apiDir, env: { ...process.env, DATABASE_URL: url } }
    );
  }, 30_000);

  it('refuses a database that something else filled, leaving it as it was', async () => {
    await query('CREATE TABLE users (id text)');
    await expect(migrateDatabase(url)).rejects.toThrow('The database schema is not empty');
    expect(
      await query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`)
    ).toEqual([{ table_name: 'users' }]);
  }, 30_000);
});
