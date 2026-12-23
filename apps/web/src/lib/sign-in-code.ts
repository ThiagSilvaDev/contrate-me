/*
 * The address a sign-in code was just sent to. A phone may discard this page while the
 * person reads the email, and they would have to ask for another code when they return.
 */

const KEY = 'contrate-me:sign-in-code';
/** How long a code works. */
const VALID_MS = 5 * 60_000;

/** Remembers who is waiting for a code; null when nobody is anymore. */
export function rememberCodeSent(email: string | null): void {
  try {
    if (email) sessionStorage.setItem(KEY, JSON.stringify({ email, at: Date.now() }));
    else sessionStorage.removeItem(KEY);
  } catch {
    // No storage (private mode): a reload starts over.
  }
}

export function codeSentTo(): string | null {
  try {
    const sent = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as {
      email: string;
      at: number;
    } | null;
    return sent && Date.now() - sent.at < VALID_MS ? sent.email : null;
  } catch {
    return null;
  }
}
