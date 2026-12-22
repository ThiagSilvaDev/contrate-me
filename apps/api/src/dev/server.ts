import { buildApp } from '../app.js';
import { isLoopbackUrl, loadConfig } from '../config.js';
import { assertDevelopment, terminalEmailSender, withDevSecret } from './dev-auth.js';

/** `mise run dev`: the real API, with sign-in codes in the terminal unless SMTP is set. */
async function main(): Promise<void> {
  assertDevelopment();
  const loaded = loadConfig();
  const config = { ...loaded, auth: withDevSecret(loaded.auth, loaded.databaseUrl) };
  if (!isLoopbackUrl(config.auth.appUrl)) {
    throw new Error('The development server only runs with APP_URL on this computer.');
  }
  const { app } = await buildApp({
    config,
    logger: true,
    ...(config.auth.smtp ? {} : { email: terminalEmailSender })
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
  console.error('Failed to start the development API server:', err);
  process.exit(1);
});
