import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../app.js';
import { DEFAULT_MODEL_CHOICE } from '@contrate-me/shared';
import { loadConfig } from '../config.js';
import { createFakeAi } from './fake-ai.js';
import { seedProfile } from './seed-profile.js';

/**
 * `mise run dev:fake`: the API with a fake AI. It has its own port, database and
 * placeholder keys, so it never reads the real data nor reaches a provider.
 */
const HOST = '127.0.0.1';
const PORT = 3101;
const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../data/fake');

async function main(): Promise<void> {
  const fakeAi = createFakeAi({ delayMs: 700, log: console.log });
  const aiUrl = await fakeAi.listen({ port: 0, host: HOST });

  const { app } = buildApp({
    config: {
      ...loadConfig(),
      host: HOST,
      port: PORT,
      databasePath: path.join(dataDir, 'contrate-me.db'),
      artifactsDir: path.join(dataDir, 'artifacts'),
      deepseekApiKey: 'fake-deepseek-key',
      deepseekBaseUrl: `${aiUrl}/deepseek`,
      openaiApiKey: 'fake-openai-key',
      openaiBaseUrl: `${aiUrl}/openai`,
      deepseekDefaultModel: DEFAULT_MODEL_CHOICE.model,
      deepseekDefaultReasoning: DEFAULT_MODEL_CHOICE.reasoning
    }
  });

  const shutdown = async () => {
    await app.close();
    await fakeAi.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.ready();
  await seedProfile(app);
  await app.listen({ port: PORT, host: HOST });
  console.log('[fake-ai] No tokens are spent here. Open http://localhost:5273');
}

main().catch((err) => {
  console.error('Failed to start the fake AI server:', err);
  process.exit(1);
});
