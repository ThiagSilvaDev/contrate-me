/*
 * What this browser keeps of the signed-in person. Two people may share a browser, so it
 * is cleared at sign-out and when someone else signs in.
 */

const OWNER_KEY = 'contrate-me:owner';
const PRIVATE_LOCAL_KEYS = ['contrate-me:chat-drafts'];
const PRIVATE_SESSION_KEYS = [
  'contrate-me:chat-start',
  'contrate-me:sign-in-code',
  // The random session ID of error reports, so two people never share one.
  'com.grafana.faro.session'
];

function withStorage(step: () => void): void {
  try {
    step();
  } catch {
    // No storage (private mode): nothing was kept either.
  }
}

export function clearPrivateData(): void {
  withStorage(() => {
    PRIVATE_LOCAL_KEYS.forEach((key) => localStorage.removeItem(key));
    PRIVATE_SESSION_KEYS.forEach((key) => sessionStorage.removeItem(key));
    localStorage.removeItem(OWNER_KEY);
  });
}

/** Records who this browser's data belongs to, dropping what someone else left. */
export function claimPrivateData(userId: string): void {
  withStorage(() => {
    const owner = localStorage.getItem(OWNER_KEY);
    if (owner === userId) return;
    if (owner !== null) clearPrivateData();
    localStorage.setItem(OWNER_KEY, userId);
  });
}

/** Calls back when another tab signs out or signs someone else in. */
export function onOwnerChange(callback: () => void): () => void {
  const listener = (event: StorageEvent) => {
    if (event.key === OWNER_KEY || event.key === null) callback();
  };
  window.addEventListener('storage', listener);
  return () => window.removeEventListener('storage', listener);
}
