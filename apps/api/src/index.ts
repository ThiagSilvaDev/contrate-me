import { buildApp } from './app.js';
import { assertProductionConfig, loadConfig } from './config.js';
import { privateLogger } from './logging.js';

async function main(): Promise<void> {
  const config = loadConfig();
  assertProductionConfig(config);
  const { app } = await buildApp({ config, logger: privateLogger() });

  // Node would print the error's message, which may quote personal content.
  process.on('uncaughtException', (err) => {
    app.log.fatal({ err }, 'The API stopped after an unexpected error');
    process.exit(1);
  });

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ port: config.port, host: config.host });
}

main().catch((err) => {
  console.error('Failed to start API server:', err);
  process.exit(1);
});
