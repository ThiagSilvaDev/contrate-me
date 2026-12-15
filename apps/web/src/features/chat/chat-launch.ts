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
