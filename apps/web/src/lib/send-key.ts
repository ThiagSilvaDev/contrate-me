/**
 * Whether this key press sends a message. Shift+Enter breaks the line, and so does Enter on
 * touch screens, whose keyboards have no Shift+Enter: the send button sends there.
 */
export function sendsMessage(event: KeyboardEvent): boolean {
  if (event.key !== 'Enter' || event.isComposing) return false;
  if (event.ctrlKey || event.metaKey) return true;
  return !event.shiftKey && !window.matchMedia?.('(pointer: coarse)').matches;
}
