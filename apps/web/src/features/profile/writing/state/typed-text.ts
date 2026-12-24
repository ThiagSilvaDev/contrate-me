import { getContext, setContext } from 'svelte';

const KEY = Symbol('typed-text');
type HasText = () => boolean;
type Report = (hasText: HasText) => () => void;

/**
 * Called by a page while it starts: tells whether the AI helper open inside it holds text
 * that exists nowhere else, so the page asks before throwing it away.
 */
export function trackTypedText(): HasText {
  let current: HasText | null = null;
  setContext<Report>(KEY, (hasText) => {
    current = hasText;
    return () => {
      if (current === hasText) current = null;
    };
  });
  return () => current?.() ?? false;
}

/** Called by the helper while it starts. Returns what to call when it goes away. */
export function reportTypedText(hasText: HasText): () => void {
  return getContext<Report | undefined>(KEY)?.(hasText) ?? (() => {});
}
