import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { DEFAULT_MODEL_CHOICE } from '@contrate-me/shared';
import { buildApp } from '../app.js';
import { loadConfig, type AppConfig } from '../config.js';
import { createFakeAi } from './fake-ai.js';
import { seedApplications } from './seed-applications.js';
import { seedProfile } from './seed-profile.js';

const execFileAsync = promisify(execFile);

/**
 * `mise run dev:fake`: the API with a fake AI. It has its own port, Postgres database
 * (`contrate_me_fake`) and placeholder keys, so it never reads the real data nor reaches
 * a provider.
 */
const HOST = '127.0.0.1';
const PORT = 3101;
const FAKE_DB_NAME = 'contrate_me_fake';
const SEED_SENTINEL_KEY = 'dev_fake_seeded_v1';

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const repoRoot = path.resolve(apiDir, '../..');
const dataDir = path.join(repoRoot, 'data/fake');
const artifactsDir = path.join(dataDir, 'artifacts');

function withDatabaseName(connectionString: string, dbName: string): string {
  const url = new URL(connectionString);
  url.pathname = `/${dbName}`;
  return url.toString();
}

function resolvePrismaBin(): string {
  const binName = process.platform === 'win32' ? 'prisma.cmd' : 'prisma';
  const candidates = [
    path.join(apiDir, 'node_modules/.bin', binName),
    path.join(repoRoot, 'node_modules/.bin', binName)
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(`Could not find Prisma CLI binary in ${candidates.join(' or ')}`);
  }
  return found;
}

function fakeConfig(aiUrl: string, fakeDatabaseUrl: string): AppConfig {
  return {
    ...loadConfig(),
    host: HOST,
    port: PORT,
    databaseUrl: fakeDatabaseUrl,
    artifactsDir,
    deepseekApiKey: 'fake-deepseek-key',
    deepseekBaseUrl: `${aiUrl}/deepseek`,
    openaiApiKey: 'fake-openai-key',
    openaiBaseUrl: `${aiUrl}/openai`,
    deepseekDefaultModel: DEFAULT_MODEL_CHOICE.model,
    deepseekDefaultReasoning: DEFAULT_MODEL_CHOICE.reasoning
  };
}

/** Ensures the `contrate_me_fake` database exists on the local Postgres server. */
async function ensureFakeDatabase(baseDatabaseUrl: string): Promise<void> {
  const client = new pg.Client({ connectionString: withDatabaseName(baseDatabaseUrl, 'postgres') });
  await client.connect();
  try {
    const existing = await client.query<{ exists: boolean }>(
      'SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname = $1) AS exists',
      [FAKE_DB_NAME]
    );
    if (!existing.rows[0]?.exists) {
      try {
        await client.query(`CREATE DATABASE "${FAKE_DB_NAME}"`);
      } catch (error) {
        if ((error as { code?: string }).code !== '42P04') throw error;
      }
    }
  } finally {
    await client.end();
  }
}

async function pushSchema(fakeDatabaseUrl: string): Promise<void> {
  await execFileAsync(resolvePrismaBin(), ['db', 'push'], {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL: fakeDatabaseUrl }
  });
}

async function isAlreadySeeded(fakeDatabaseUrl: string): Promise<boolean> {
  const client = new pg.Client({ connectionString: fakeDatabaseUrl });
  await client.connect();
  try {
    const result = await client.query<{ value: string }>(
      'SELECT value FROM app_settings WHERE key = $1',
      [SEED_SENTINEL_KEY]
    );
    return result.rows[0]?.value === 'true';
  } finally {
    await client.end();
  }
}

async function resetFakeDatabase(fakeDatabaseUrl: string): Promise<void> {
  const client = new pg.Client({ connectionString: fakeDatabaseUrl });
  await client.connect();
  try {
    await client.query(
      'TRUNCATE TABLE profiles, app_settings, instruction_skills, ai_calls RESTART IDENTITY CASCADE'
    );
  } finally {
    await client.end();
  }
}

/**
 * Creates the fake database with sample data, using an AI that answers at once. The
 * sentinel row is written only when complete: a start cut short (`tsx watch` restarts
 * on every save) resets and begins again instead of leaving half of the samples.
 */
async function seed(baseDatabaseUrl: string, fakeDatabaseUrl: string): Promise<void> {
  await ensureFakeDatabase(baseDatabaseUrl);
  await pushSchema(fakeDatabaseUrl);
  if (await isAlreadySeeded(fakeDatabaseUrl)) return;

  fs.rmSync(artifactsDir, { recursive: true, force: true });
  await resetFakeDatabase(fakeDatabaseUrl);

  console.log('[seed] Creating the sample data. This takes about half a minute.');
  const fakeAi = createFakeAi();
  const aiUrl = await fakeAi.listen({ port: 0, host: HOST });
  const { app, dbHandle } = await buildApp({
    config: fakeConfig(aiUrl, fakeDatabaseUrl)
  });
  try {
    await app.ready();
    await seedProfile(app);
    await seedApplications(app, dbHandle, console.log);
    const now = new Date().toISOString();
    await dbHandle.db.appSetting.upsert({
      where: { key: SEED_SENTINEL_KEY },
      create: { key: SEED_SENTINEL_KEY, value: 'true', updatedAt: now },
      update: { value: 'true', updatedAt: now }
    });
  } finally {
    await app.close();
    await fakeAi.close();
  }
}

async function main(): Promise<void> {
  const baseDatabaseUrl = loadConfig().databaseUrl;
  const fakeDatabaseUrl = withDatabaseName(baseDatabaseUrl, FAKE_DB_NAME);

  await seed(baseDatabaseUrl, fakeDatabaseUrl);
  const fakeAi = createFakeAi({ delayMs: 700, log: console.log });
  const aiUrl = await fakeAi.listen({ port: 0, host: HOST });
  const { app } = await buildApp({ config: fakeConfig(aiUrl, fakeDatabaseUrl) });

  const shutdown = async () => {
    await app.close();
    await fakeAi.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.ready();
  await app.listen({ port: PORT, host: HOST });
  console.log('[fake-ai] No tokens are spent here. Open http://localhost:5273');
}

main().catch((err) => {
  console.error('Failed to start the fake AI server:', err);
  process.exit(1);
});
