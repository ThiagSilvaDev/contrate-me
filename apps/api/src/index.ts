import { buildApp } from './app.js';

async function main(): Promise<void> {
  const { app, config } = buildApp({ logger: true });

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: config.port, host: config.host });
}

main().catch((err) => {
  console.error('Failed to start API server:', err);
  process.exit(1);
});
