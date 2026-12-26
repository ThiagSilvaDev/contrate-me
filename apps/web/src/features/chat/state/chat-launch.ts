import type { ApplicationSource } from '@vitfolio/shared';
import type { ChatActionId } from './chat-model.js';

/** A job typed outside the chat, and where it was found when the user said so. */
export interface PendingChatStart {
  text: string;
  source: ApplicationSource | null;
}

/**
 * A first message typed outside the chat (the overview's quick start). The new
 * chat page takes it once and sends it as soon as it opens.
 */
let pending: PendingChatStart | null = null;

export function setPendingChatStart(text: string, source: PendingChatStart['source'] = null): void {
  pending = text.trim() ? { text: text.trim(), source } : null;
}

export function takePendingChatStart(): PendingChatStart | null {
  const start = pending;
  pending = null;
  return start;
}

/** An action chosen outside the chat, for the conversation that opens next. */
let pendingAction: { applicationId: string; action: ChatActionId } | null = null;

export function setPendingChatAction(applicationId: string, action: ChatActionId): void {
  pendingAction = { applicationId, action };
}

export function takePendingChatAction(applicationId: string): ChatActionId | null {
  const chosen = pendingAction;
  pendingAction = null;
  return chosen?.applicationId === applicationId ? chosen.action : null;
}

/**
 * A first turn whose application does not exist yet has no address of its own: this
 * lets the same tab find it after a reload.
 */
export interface RunningStart {
  turnId: string;
  text: string;
  /** Sent again with the text if the turn fails. Missing in one kept by an older version. */
  source?: ApplicationSource | null;
  /** Known from the first stored message on. */
  applicationId?: string;
}

const START_KEY = 'vitfolio:chat-start';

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
