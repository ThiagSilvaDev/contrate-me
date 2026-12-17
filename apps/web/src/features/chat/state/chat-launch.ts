/**
 * A first message typed outside the chat (the overview's quick start). The new
 * chat page takes it once and sends it as soon as it opens.
 */
let pending: string | null = null;

export function setPendingChatStart(text: string): void {
  pending = text.trim() || null;
}

export function takePendingChatStart(): string | null {
  const text = pending;
  pending = null;
  return text;
}

/**
 * A first turn whose application does not exist yet has no address of its own: this
 * lets the same tab find it after a reload.
 */
export interface RunningStart {
  turnId: string;
  text: string;
  /** Known from the first stored message on. */
  applicationId?: string;
}

const START_KEY = 'contrate-me:chat-start';

export function rememberRunningStart(start: RunningStart | null): void {
  try {
    if (start) sessionStorage.setItem(START_KEY, JSON.stringify(start));
    else sessionStorage.removeItem(START_KEY);
  } catch {
    // Without storage a reload only loses sight of the turn; it still runs.
  }
}

export function runningStart(): RunningStart | null {
  try {
    const start = JSON.parse(sessionStorage.getItem(START_KEY) ?? 'null') as RunningStart | null;
    return start?.turnId ? start : null;
  } catch {
    return null;
  }
}
