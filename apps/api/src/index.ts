import { buildApp } from './app.js';
import { assertProductionConfig, loadConfig } from './config.js';
import { logOutsideServer, privateLogger } from './logging.js';

/** Longest wait for running work to end. Docker allows a little more (`stop_grace_period`). */
const SHUTDOWN_LIMIT_MS = 30_000;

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
    setTimeout(() => {
      app.log.error('The API was stopped before its work ended');
      process.exit(1);
    }, SHUTDOWN_LIMIT_MS).unref();
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ port: config.port, host: config.host });
}

main().catch((err) => {
  logOutsideServer('fatal', 'The API could not start', err);
  process.exit(1);
});
