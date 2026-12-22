import { buildApp } from './app.js';
import { assertProductionConfig, loadConfig } from './config.js';

async function main(): Promise<void> {
  const config = loadConfig();
  assertProductionConfig(config);
  const { app } = await buildApp({ config, logger: true });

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
