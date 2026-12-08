import { getContext, setContext } from 'svelte';

/**
 * Lets review items reach the AI assistant without threading props through
 * every section: items offer an "ask the AI" shortcut, rows highlight what the
 * last refinement changed, and bullet lists know whether to show unchanged rows.
 */
export interface ReviewAssist {
  /** Opens the assistant with an instruction draft. */
  ask: (instruction: string) => void;
  /** True when the last AI refinement changed this plan item. */
  changed: (itemId: string) => boolean;
  /** True when the review lists every item, not only the changed ones. */
  readonly showAll: boolean;
}

const KEY = Symbol('review-assist');

export function provideReviewAssist(assist: ReviewAssist) {
  setContext(KEY, assist);
}

export function useReviewAssist(): ReviewAssist | undefined {
  return getContext<ReviewAssist | undefined>(KEY);
}

/** Short quote of an item for an assistant instruction. */
export function quoteForInstruction(text: string, max = 60): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}
