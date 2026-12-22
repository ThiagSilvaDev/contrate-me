import { SessionUserSchema, SignInOptionsSchema } from '@contrate-me/shared';
import { postJson, request } from './http.js';

export const sessionApi = {
  getSession: () => request('/api/session', undefined, SessionUserSchema),
  getSignInOptions: () => request('/api/auth/options', undefined, SignInOptionsSchema),
  /** Answers the same for an email without an invite. */
  sendSignInCode: (email: string) =>
    postJson<unknown>('/api/auth/email-otp/send-verification-otp', { email }),
  signInWithCode: (email: string, otp: string) =>
    postJson<unknown>('/api/auth/sign-in/email-otp', { email, otp }),
  /** The Google page to open; it returns to `callbackURL` with a session. */
  startGoogleSignIn: (callbackURL: string) =>
    postJson<{ url: string }>('/api/auth/sign-in/social', { provider: 'google', callbackURL }),
  signOut: () => postJson<unknown>('/api/auth/sign-out', {})
};
