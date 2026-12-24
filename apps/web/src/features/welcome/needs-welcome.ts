import { appState } from '$lib/app-state.svelte.js';
import { hasNoItems } from '$lib/readiness.js';

/** How long Início waits for the answer before it opens anyway. */
export const MAX_WAIT_MS = 5000;

async function isNewPerson(): Promise<boolean> {
  const settings = appState.settings ?? (await appState.loadSettings());
  // Missing in the answer of an older server, which is not the same as null.
  if (settings.welcomeSeenAt !== null) return false;
  const profile = appState.profile ?? (await appState.loadProfile());
  if (!hasNoItems(profile)) return false;
  if (!appState.applications.length) await appState.loadApplications();
  return appState.applications.length === 0;
}

/**
 * Whether the welcome comes before Início: only for someone who never finished nor skipped it
 * and has nothing in the app yet. Never fails nor hangs: without an answer, Início opens.
 */
export async function needsWelcome(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), MAX_WAIT_MS);
  });
  try {
    return await Promise.race([isNewPerson(), tooLate]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
