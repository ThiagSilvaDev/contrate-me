import crypto from 'node:crypto';
import type { AuthConfig } from '../config.js';
import type { EmailSender } from '../services/email/email-sender.js';

/*
 * Shortcuts for running the app on a developer's computer. `src/dev` is not part of the
 * build, so a production server has none of this code; `assertDevelopment` also stops it
 * from being started by mistake on a server that runs the sources.
 */

export function assertDevelopment(): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('This is a development server. Use `npm run build` and `npm start` instead.');
  }
}

/** Prints emails in the terminal. */
export const terminalEmailSender: EmailSender = {
  async sendSignInCode({ to, code }) {
    console.log(`\n[sign-in] Code for ${to}: ${code}\n`);
  },
  async sendInvite({ to, appUrl }) {
    console.log(`\n[invite] ${to} may now sign in at ${appUrl}\n`);
  }
};

/**
 * Signs development cookies when `AUTH_SECRET` is unset. Derived from the database URL, so
 * a restart keeps people signed in; anyone could guess it, which is why it stays here.
 */
export function withDevSecret(auth: AuthConfig, databaseUrl: string): AuthConfig {
  if (auth.secret) return auth;
  const secret = crypto.createHash('sha256').update(`contrate-me dev ${databaseUrl}`).digest('hex');
  return { ...auth, secret };
}
