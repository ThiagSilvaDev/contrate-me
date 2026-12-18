import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../app.js';
import { DEFAULT_MODEL_CHOICE } from '@contrate-me/shared';
import { loadConfig, type AppConfig } from '../config.js';
import { createFakeAi } from './fake-ai.js';
import { seedApplications } from './seed-applications.js';
import { seedProfile } from './seed-profile.js';

/**
 * `mise run dev:fake`: the API with a fake AI. It has its own port, database and
 * placeholder keys, so it never reads the real data nor reaches a provider.
 */
const HOST = '127.0.0.1';
const PORT = 3101;
const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../data/fake');
/** In-process Postgres (PGlite), so the fake mode needs no database server. */
const databaseDir = path.join(dataDir, 'pgdata');
const artifactsDir = path.join(dataDir, 'artifacts');

function fakeConfig(aiUrl: string): AppConfig {
  return {
    ...loadConfig(),
    host: HOST,
    port: PORT,
    databaseUrl: `pglite:${databaseDir}`,
    artifactsDir,
    deepseekApiKey: 'fake-deepseek-key',
    deepseekBaseUrl: `${aiUrl}/deepseek`,
    openaiApiKey: 'fake-openai-key',
    openaiBaseUrl: `${aiUrl}/openai`,
    deepseekDefaultModel: DEFAULT_MODEL_CHOICE.model,
    deepseekDefaultReasoning: DEFAULT_MODEL_CHOICE.reasoning
  };
}

/**
 * Creates the database with sample data, using an AI that answers at once. It only gets
 * its final name when complete: a start cut short (`tsx watch` restarts on every save)
 * begins again instead of leaving half of the samples.
 */
async function seed(): Promise<void> {
  if (fs.existsSync(databaseDir)) return;
  const seedingDir = path.join(dataDir, 'seeding-pgdata');
  for (const leftover of [seedingDir, artifactsDir]) {
    fs.rmSync(leftover, { recursive: true, force: true });
  }
  console.log('[seed] Creating the sample data. This takes about half a minute.');
  const fakeAi = createFakeAi();
  const aiUrl = await fakeAi.listen({ port: 0, host: HOST });
  const { app, dbHandle } = await buildApp({
    config: { ...fakeConfig(aiUrl), databaseUrl: `pglite:${seedingDir}` }
  });
  try {
    await app.ready();
    await seedProfile(app);
    await seedApplications(app, dbHandle, console.log);
  } finally {
    await app.close();
    await fakeAi.close();
  }
  fs.renameSync(seedingDir, databaseDir);
}

async function main(): Promise<void> {
  await seed();
  const fakeAi = createFakeAi({ delayMs: 700, log: console.log });
  const aiUrl = await fakeAi.listen({ port: 0, host: HOST });
  const { app } = await buildApp({ config: fakeConfig(aiUrl) });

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
