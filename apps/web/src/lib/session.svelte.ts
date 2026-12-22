import { tick } from 'svelte';
import { UNAUTHENTICATED_CODE, type SessionUser } from '@contrate-me/shared';
import { api, ApiError } from './api/index.js';
import { onUnauthenticated } from './api/http.js';
import { claimPrivateData, clearPrivateData } from './private-data.js';
import { loginPath } from './sign-in-return.js';

export type SessionStatus = 'loading' | 'signed-in' | 'signed-out' | 'failed';

/** `error` code of the sign-in page for a session that ended while the app was open. */
export const SESSION_EXPIRED = 'SESSION_EXPIRED';

class SessionStore {
  status = $state<SessionStatus>('loading');
  user = $state<SessionUser | null>(null);
  isAdmin = $derived(this.user?.role === 'admin');

  constructor() {
    onUnauthenticated(() => void this.expire());
  }

  async load(): Promise<void> {
    this.status = 'loading';
    try {
      const user = await api.getSession();
      claimPrivateData(user.id);
      this.user = user;
      this.status = 'signed-in';
    } catch (err) {
      const signedOut = err instanceof ApiError && err.code === UNAUTHENTICATED_CODE;
      this.status = signedOut ? 'signed-out' : 'failed';
    }
  }

  /**
   * Closes the app and opens the sign-in page with a fresh page load, so nothing of this
   * person stays in memory. The app leaves the screen first: its warnings about unsaved
   * changes would hold the page back.
   */
  private async leave(path: string): Promise<void> {
    this.status = 'loading';
    this.user = null;
    await tick();
    window.location.replace(path);
  }

  async signOut(): Promise<void> {
    await api.signOut();
    clearPrivateData();
    await this.leave('/login');
  }

  /** The API no longer accepts the session. Drafts stay, for when the person comes back. */
  private async expire(): Promise<void> {
    if (this.status !== 'signed-in') return;
    await this.leave(loginPath(window.location.pathname + window.location.search, SESSION_EXPIRED));
  }
}

export const session = new SessionStore();
