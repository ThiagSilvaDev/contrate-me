import type { ApplicationSource, ChatIntent } from '@vitfolio/shared';
import type { TextMode } from './chat-model.js';

/** Everything typed in one chat and not sent yet. */
export interface ChatDrafts {
  texts: Record<TextMode, string>;
  /** By message, then question. */
  answers: Record<string, Record<string, string>>;
  /** By résumé item. */
  passages: Record<string, Record<ChatIntent, string>>;
  /** Where the job of a new chat was found, kept with its text. */
  source?: ApplicationSource | null;
}

const STORAGE_KEY = 'vitfolio:chat-drafts';
/** The chat of an application that does not exist yet. */
const NEW_CHAT = 'new';
/** Chats kept; the ones left alone the longest go first. */
const MAX_CHATS = 20;

type Stored = Record<string, { savedAt: number; drafts: ChatDrafts }>;

function read(): Stored {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return stored && typeof stored === 'object' ? (stored as Stored) : {};
  } catch {
    return {};
  }
}

function hasText(value: unknown): boolean {
  if (typeof value === 'string') return Boolean(value.trim());
  return Boolean(value && typeof value === 'object' && Object.values(value).some(hasText));
}

export function loadDrafts(applicationId: string | null): ChatDrafts | null {
  const drafts = read()[applicationId ?? NEW_CHAT]?.drafts;
  return drafts?.texts && drafts.answers && drafts.passages ? drafts : null;
}

/** Keeps the drafts of a chat in this browser, or forgets them once they are empty. */
export function saveDrafts(applicationId: string | null, drafts: ChatDrafts): void {
  const key = applicationId ?? NEW_CHAT;
  const stored = read();
  if (hasText(drafts)) stored[key] = { savedAt: Date.now(), drafts };
  else if (key in stored) delete stored[key];
  else return;
  const kept = Object.entries(stored)
    .sort(([, a], [, b]) => b.savedAt - a.savedAt)
    .slice(0, MAX_CHATS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // No storage (private mode, full disk): the drafts still live in the page.
  }
}
