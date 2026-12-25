import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { DEFAULT_MODEL_CHOICE } from '@vitfolio/shared';
import { buildApp } from '../app.js';
import { loadConfig, type AppConfig } from '../config.js';
import { migrateDatabase } from '../db/migrations.js';
import { assertDevelopment, terminalEmailSender } from './dev-auth.js';
import { createFakeAi } from './fake-ai.js';
import { seedApplications } from './seed-applications.js';
import { seedProfile } from './seed-profile.js';
import { CodeInbox, signIn } from './sign-in.js';

/**
 * `mise run dev:fake`: the API with a fake AI. It has its own port, Postgres database
 * (`vitfolio_fake`) and placeholder keys, so it never reads the real data nor reaches
 * a provider. Google sign-in is off and codes appear in the terminal.
 */
const HOST = '127.0.0.1';
const PORT = 3101;
const APP_URL = 'http://localhost:5273';
const ADMIN_EMAIL = 'admin@example.com';
const MEMBER_EMAIL = 'ana@example.com';
/** Has no access: waits for an invite in the admin page. */
const REQUESTER_EMAIL = 'joao@example.com';
const FAKE_DB_NAME = 'vitfolio_fake';
/** Change it when an existing fake database must be created again. */
const SEED_SENTINEL_KEY = 'dev_fake_seeded_v3';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const dataDir = path.join(repoRoot, 'data/fake');
const artifactsDir = path.join(dataDir, 'artifacts');

function withDatabaseName(connectionString: string, dbName: string): string {
  const url = new URL(connectionString);
  url.pathname = `/${dbName}`;
  return url.toString();
}

function fakeConfig(aiUrl: string, fakeDatabaseUrl: string): AppConfig {
  return {
    ...loadConfig(),
    auth: {
      appUrl: APP_URL,
      secret: 'fake-mode-secret-that-protects-only-sample-data',
      adminEmail: ADMIN_EMAIL,
      google: null,
      smtp: null,
      trustedProxies: []
    },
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

async function withClient<T>(url: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

async function recreateFakeDatabase(baseDatabaseUrl: string): Promise<void> {
  await withClient(withDatabaseName(baseDatabaseUrl, 'postgres'), async (client) => {
    await client.query(`DROP DATABASE IF EXISTS "${FAKE_DB_NAME}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${FAKE_DB_NAME}"`);
  });
}

/** Whether the sample data is there and complete; no database counts as not seeded. */
async function isAlreadySeeded(fakeDatabaseUrl: string): Promise<boolean> {
  try {
    return await withClient(fakeDatabaseUrl, async (client) => {
      const result = await client.query<{ value: string }>(
        'SELECT value FROM app_settings WHERE key = $1',
        [SEED_SENTINEL_KEY]
      );
      return result.rows[0]?.value === 'true';
    });
  } catch (error) {
    // Unknown database or table.
    if (['3D000', '42P01'].includes((error as { code?: string }).code ?? '')) return false;
    throw error;
  }
}

/**
 * Creates the fake database with sample data, using an AI that answers at once. The
 * sentinel row is written only when complete: a start cut short (`tsx watch` restarts
 * on every save) begins again with an empty database instead of leaving half of the samples.
 */
async function seed(baseDatabaseUrl: string, fakeDatabaseUrl: string): Promise<void> {
  if (await isAlreadySeeded(fakeDatabaseUrl)) {
    await migrateDatabase(fakeDatabaseUrl);
    return;
  }

  fs.rmSync(artifactsDir, { recursive: true, force: true });
  await recreateFakeDatabase(baseDatabaseUrl);
  await migrateDatabase(fakeDatabaseUrl);

  console.log('[seed] Creating the sample data. This takes about half a minute.');
  const fakeAi = createFakeAi();
  const aiUrl = await fakeAi.listen({ port: 0, host: HOST });
  const inbox = new CodeInbox();
  const { app, dbHandle } = await buildApp({
    config: fakeConfig(aiUrl, fakeDatabaseUrl),
    email: inbox
  });
  try {
    await app.ready();
    const admin = await signIn(app, inbox, { email: ADMIN_EMAIL, appUrl: APP_URL });
    await seedProfile(admin);
    await seedApplications(admin, dbHandle, console.log);
    const invited = await admin.inject({
      method: 'POST',
      url: '/api/admin/invites',
      payload: { email: MEMBER_EMAIL, role: 'member' }
    });
    if (invited.statusCode >= 400) throw new Error(`Seeding the invite failed: ${invited.body}`);
    const asked = await admin.inject({
      method: 'POST',
      url: '/api/invite-requests',
      payload: { email: REQUESTER_EMAIL }
    });
    if (asked.statusCode >= 400) throw new Error(`Seeding the request failed: ${asked.body}`);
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
  assertDevelopment();
  const baseDatabaseUrl = loadConfig().databaseUrl;
  const fakeDatabaseUrl = withDatabaseName(baseDatabaseUrl, FAKE_DB_NAME);

  await seed(baseDatabaseUrl, fakeDatabaseUrl);
  const fakeAi = createFakeAi({ delayMs: 700, log: console.log });
  const aiUrl = await fakeAi.listen({ port: 0, host: HOST });
  const { app } = await buildApp({
    config: fakeConfig(aiUrl, fakeDatabaseUrl),
    email: terminalEmailSender
  });

  const shutdown = async () => {
    await app.close();
    await fakeAi.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.ready();
  await app.listen({ port: PORT, host: HOST });
  console.log(`[fake-ai] No tokens are spent here. Open ${APP_URL}`);
  console.log(
    `[sign-in] Use ${ADMIN_EMAIL} (admin, with samples) or ${MEMBER_EMAIL} (member, empty); the code appears here.`
  );
}

main().catch((err) => {
  console.error('Failed to start the fake AI server:', err);
  process.exit(1);
});
