import fs from 'node:fs/promises';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDatabase } from '../../db/client.js';
import { migrateDatabase } from '../../db/migrations.js';
import { ensureAdmin } from '../../repositories/access-repository.js';
import { getAdminSettings, getSettingsResponse } from '../../repositories/settings-repository.js';
import { testConfig } from '../test-helpers.js';

const migration = (name: string) =>
  fs.readFile(new URL(`../../../prisma/migrations/${name}/migration.sql`, import.meta.url), 'utf8');

/** Rows as they were before login existed, with the names a new database used to start with. */
const OLD_DATA = `
  INSERT INTO profiles (id, full_name, headline, email, updated_at)
    VALUES ('default-profile', 'Seu Nome Completo', 'Engenheiro(a) de Software', 'eu@exemplo.com', 'x');
  INSERT INTO languages (id, profile_id, name, proficiency) VALUES ('l1', 'default-profile', 'Inglês', 'C1');
  INSERT INTO app_settings (key, value, updated_at) VALUES
    ('defaultModel', 'gpt-6.2-sol', 'x'), ('target_pages', 'none', 'x'),
    ('monthly_budget_usd', '20', 'x'), ('deepseekApiKey', 'sk-stored', 'x');
  INSERT INTO applications (id, profile_id, raw_job_text, created_at, updated_at)
    VALUES ('a1', 'default-profile', 'Vaga', 'x', 'x');
  INSERT INTO instruction_skills (id, name, body, created_at, updated_at) VALUES ('s1', 'n', 'b', 'x', 'x');
  INSERT INTO ai_calls (id, created_at, step, provider, model, reasoning, attempt, outcome, duration_ms)
    VALUES ('c1', '2026-12-01', 'analyzeJob', 'deepseek', 'deepseek-flash', 'off', 1, 'accepted', 5);`;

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

  const tables = async () =>
    (
      await query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`)
    ).map((row) => row.table_name);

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

  it('gives everything in a database from before login to the first admin', async () => {
    await query(await migration('20261222000000_baseline'));
    await query(OLD_DATA);
    await expect(createDatabase(url)).rejects.toThrow('missing 2 migration(s)');
    // It has data, so it changes only when asked for.
    await expect(migrateDatabase(url)).rejects.toThrow('--adopt');
    expect(await tables()).not.toContain('users');

    await migrateDatabase(url, { adopt: true });
    const { db, close } = await createDatabase(url);
    try {
      await ensureAdmin(db, 'dona@exemplo.com');
      // Again, as every start does.
      await ensureAdmin(db, 'dona@exemplo.com');
      const user = await db.user.findFirstOrThrow({ include: { profile: true } });
      expect(await db.user.count()).toBe(1);
      expect(user.email).toBe('dona@exemplo.com');
      expect(user.profile).toMatchObject({ fullName: '', headline: '', email: 'eu@exemplo.com' });
      for (const rows of [
        await db.profile.findMany(),
        await db.instructionSkill.findMany(),
        await db.aiCall.findMany()
      ]) {
        expect(rows.map(({ userId }) => userId)).toEqual([user.id]);
      }
      expect(await db.language.count()).toBe(1);
      expect(await db.application.count()).toBe(1);
      expect(await getSettingsResponse(db, testConfig(), user.id)).toMatchObject({
        defaultModel: 'gpt-6.2-sol',
        targetPages: null,
        monthlyLimitUsd: null
      });
      expect(await getAdminSettings(db, testConfig())).toMatchObject({
        monthlyBudgetUsd: 20,
        apiKeys: { deepseek: { source: 'database' } }
      });
    } finally {
      await close();
    }
  }, 30_000);

  it('refuses a database that differs from the baseline, naming the difference', async () => {
    await query(await migration('20261222000000_baseline'));
    await query('ALTER TABLE languages ADD COLUMN surprise text');
    await expect(migrateDatabase(url, { adopt: true })).rejects.toThrow('languages.surprise');
    expect(await tables()).not.toContain('_prisma_migrations');
  }, 30_000);

  it('leaves the data as it was when the migration fails halfway', async () => {
    await query(await migration('20261222000000_baseline'));
    await query(OLD_DATA);
    // Makes one of its last steps fail.
    await query(
      `CREATE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'no'; END $$;
       CREATE TRIGGER fail BEFORE DELETE ON app_settings FOR EACH ROW EXECUTE FUNCTION fail()`
    );
    const before = await tables();
    await expect(migrateDatabase(url, { adopt: true })).rejects.toThrow('migrate deploy failed');
    expect((await tables()).sort()).toEqual([...before, '_prisma_migrations'].sort());
    expect(await query('SELECT full_name FROM profiles')).toEqual([
      { full_name: 'Seu Nome Completo' }
    ]);
    expect(await query('SELECT key FROM app_settings')).toHaveLength(4);
  }, 30_000);
});
