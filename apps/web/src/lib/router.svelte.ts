export type SettingsTab = 'general' | 'ai' | 'usage' | 'section-order' | 'instruction-skills';

/** Lists of applications, each reachable at its own URL under /applications. */
export type HistoryTab = 'preparation' | 'tracking' | 'closed' | 'attention';
const HISTORY_TABS: readonly HistoryTab[] = ['preparation', 'tracking', 'closed', 'attention'];

export function historyPath(tab?: HistoryTab | null): string {
  return tab ? `/applications/${tab}` : '/applications';
}

/** Screens of the welcome, each at its own URL so that the back button walks through them. */
export type WelcomeStep = 'start' | 'import' | 'paste' | 'ready';
const WELCOME_STEPS: readonly WelcomeStep[] = ['start', 'import', 'paste', 'ready'];
/** Addresses the welcome had before the first screen did all of this. */
const OLD_WELCOME_PATHS = ['/welcome/start', '/welcome/profile'];

export function welcomePath(step: WelcomeStep = 'start'): string {
  return step === 'start' ? '/welcome' : `/welcome/${step}`;
}

export type RouteMatch =
  | { name: 'overview' }
  | { name: 'welcome'; step: WelcomeStep }
  | { name: 'history'; tab?: HistoryTab }
  | { name: 'analytics' }
  | { name: 'new-application' }
  | { name: 'application'; id: string }
  | { name: 'profile'; requirement?: string; section?: string }
  | { name: 'profile-import' }
  | { name: 'admin' }
  | { name: 'settings'; tab: SettingsTab };

export type NavigationGuard = (context: {
  from: RouteMatch;
  to: RouteMatch;
  toPath: string;
}) => boolean | Promise<boolean>;

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

/** The pathname plus its query string, so `/profile?secao=x` and `/profile` are different places. */
function locationPath(): string {
  return normalizePath(window.location.pathname) + (window.location.search ?? '');
}

/** Profile section shown by `?secao=` (kept in sync with `section-slugs.ts`). */
const PROFILE_SECTION_PARAM = 'secao';

function parsePath(path: string): RouteMatch {
  const queryStart = path.indexOf('?');
  const clean = normalizePath(queryStart < 0 ? path : path.slice(0, queryStart));
  const search = queryStart < 0 ? '' : path.slice(queryStart);
  const section = new URLSearchParams(search).get(PROFILE_SECTION_PARAM) ?? undefined;
  if (clean === '/' || clean === '/overview') {
    return { name: 'overview' };
  }
  const step = WELCOME_STEPS.find((candidate) => clean === welcomePath(candidate));
  if (step) {
    return { name: 'welcome', step };
  }
  if (OLD_WELCOME_PATHS.includes(clean)) {
    return { name: 'welcome', step: 'start' };
  }
  if (clean === '/applications') {
    return { name: 'history' };
  }
  if (clean === '/applications/new') {
    return { name: 'new-application' };
  }
  const tab = HISTORY_TABS.find((candidate) => clean === historyPath(candidate));
  if (tab) {
    return { name: 'history', tab };
  }
  const appMatch = clean.match(/^\/applications\/([^/]+)$/);
  if (appMatch) {
    return { name: 'application', id: decodeURIComponent(appMatch[1]) };
  }
  if (clean === '/analytics') {
    return { name: 'analytics' };
  }
  const evidenceMatch = clean.match(/^\/profile\/evidence\/([^/]+)$/);
  if (evidenceMatch) {
    try {
      return { name: 'profile', requirement: decodeURIComponent(evidenceMatch[1]), section };
    } catch {
      return { name: 'profile', section };
    }
  }
  if (clean === '/profile') {
    return { name: 'profile', section };
  }
  if (clean === '/profile/import') {
    return { name: 'profile-import' };
  }
  if (clean === '/admin') {
    return { name: 'admin' };
  }
  if (clean === '/settings/ai') {
    return { name: 'settings', tab: 'ai' };
  }
  if (clean === '/settings/usage') {
    return { name: 'settings', tab: 'usage' };
  }
  if (clean === '/settings/section-order' || clean === '/template') {
    return { name: 'settings', tab: 'section-order' };
  }
  if (clean === '/settings/instruction-skills') {
    return { name: 'settings', tab: 'instruction-skills' };
  }
  if (clean === '/settings') {
    return { name: 'settings', tab: 'general' };
  }
  return { name: 'overview' };
}

const HISTORY_POSITION = '__vitfolioPosition';
/** The path an entry was opened from. The browser keeps it when the page is reloaded. */
const HISTORY_FROM = '__vitfolioFrom';

function historyPosition(state: unknown): number | null {
  if (typeof state !== 'object' || state === null) return null;
  const position = (state as Record<string, unknown>)[HISTORY_POSITION];
  return typeof position === 'number' && Number.isInteger(position) ? position : null;
}

function stateAt(position: number): Record<string, unknown> {
  const state: unknown = window.history.state;
  return {
    ...(typeof state === 'object' && state !== null ? state : {}),
    [HISTORY_POSITION]: position
  };
}

class RouterState {
  current = $state<RouteMatch>(parsePath(locationPath()));
  path = $state<string>(locationPath());
  private guards = new Set<NavigationGuard>();
  private checkingGuard = false;
  private position = historyPosition(window.history.state) ?? 0;
  private cameBack = false;
  private pendingPop: { path: string; position: number } | null = null;
  private restoring = false;
  private restorationTimer: ReturnType<typeof setTimeout> | undefined;
  private popVersion = 0;

  constructor() {
    window.history.replaceState(stateAt(this.position), '', window.location.href);
    window.addEventListener('popstate', () => {
      void this.handlePopState();
    });
  }

  registerGuard(guard: NavigationGuard): () => void {
    this.guards.add(guard);
    return () => {
      this.guards.delete(guard);
    };
  }

  /** The place of the entry on screen in the history. */
  get entry(): number {
    return this.position;
  }

  /** The person came back to the entry on screen, and expects its page as it was left. */
  get returned(): boolean {
    return this.cameBack;
  }

  /** The path one step back in the history, when this entry was opened from inside the app. */
  get previousPath(): string | null {
    void this.path; // The browser's state is the one of the entry on screen, and does not react.
    const state = window.history.state as Record<string, unknown> | null;
    const from = state?.[HISTORY_FROM];
    return typeof from === 'string' ? from : null;
  }

  get previousRoute(): RouteMatch | null {
    const path = this.previousPath;
    return path === null ? null : parsePath(path);
  }

  /** Asks about unsaved changes, for leaving the app without a navigation (sign-out). */
  async canLeave(): Promise<boolean> {
    return !this.checkingGuard && (await this.runGuards('/'));
  }

  private async runGuards(toPath: string): Promise<boolean> {
    if (this.guards.size === 0) {
      return true;
    }

    this.checkingGuard = true;
    try {
      const from = this.current;
      const to = parsePath(toPath);
      for (const guard of Array.from(this.guards)) {
        const allowed = await guard({ from, to, toPath });
        if (!allowed) {
          return false;
        }
      }
      return true;
    } finally {
      this.checkingGuard = false;
    }
  }

  private async handlePopState(): Promise<void> {
    this.popVersion += 1;
    const targetPath = locationPath();
    const targetPosition = historyPosition(window.history.state);

    // Entries created before the router was installed have no position marker.
    // Adopt them as the current entry; their distance cannot be inferred.
    if (targetPosition === null) {
      window.history.replaceState(stateAt(this.position), '', window.location.href);
      this.path = targetPath;
      this.current = parsePath(targetPath);
      return;
    }

    if (this.restoring) {
      if (this.restorationTimer !== undefined) clearTimeout(this.restorationTimer);
      if (targetPosition === this.position) {
        this.restoring = false;
      } else {
        // Another traversal can move the browser while a restoration is in flight.
        // Recheck after queued popstate events settle before correcting it again.
        this.restorationTimer = setTimeout(() => {
          const position = historyPosition(window.history.state);
          if (this.restoring && position !== null && position !== this.position) {
            window.history.go(this.position - position);
          }
        }, 0);
      }
      return;
    }

    if (this.pendingPop) {
      this.pendingPop = { path: targetPath, position: targetPosition };
      return;
    }

    if (targetPath === this.path || this.guards.size === 0) {
      this.traverse(targetPath, targetPosition);
      return;
    }

    this.pendingPop = { path: targetPath, position: targetPosition };
    const allowed = !this.checkingGuard && (await this.runGuards(targetPath));
    const target = this.pendingPop;
    this.pendingPop = null;
    if (!target) return;

    if (!allowed || target.path !== targetPath) {
      const delta = this.position - target.position;
      if (delta !== 0) {
        this.restoring = true;
        window.history.go(delta);
      }
      return;
    }

    this.traverse(target.path, target.position);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /** Shows an entry that was already in the history. */
  private traverse(path: string, position: number): void {
    this.cameBack = position < this.position;
    this.position = position;
    this.path = path;
    this.current = parsePath(path);
  }

  async navigate(path: string, replace = false): Promise<boolean> {
    const targetPath = normalizePath(path);
    if (targetPath === this.path) {
      return true;
    }

    if (this.checkingGuard || this.pendingPop || this.restoring) {
      return false;
    }

    const popVersion = this.popVersion;
    const allowed = await this.runGuards(targetPath);
    // A browser traversal supersedes this navigation. Its restoration may still
    // be in flight, so never mutate the history entry underneath it.
    if (!allowed || popVersion !== this.popVersion) {
      return false;
    }

    if (replace) {
      window.history.replaceState(stateAt(this.position), '', targetPath);
    } else {
      this.position += 1;
      const state = { ...stateAt(this.position), [HISTORY_FROM]: this.path };
      window.history.pushState(state, '', targetPath);
    }
    this.cameBack = false;
    this.path = targetPath;
    this.current = parsePath(targetPath);
    window.scrollTo({ top: 0, behavior: 'instant' });
    return true;
  }
}

export const router = new RouterState();
