import type { ChatMessage } from '../schemas/chat.js';

/**
 * Positions of the changes undone one by one, by the message that made them.
 * Restoring a version goes back to what was undone when that version was stored, or
 * to nothing when the messages do not say (undos stored before they named their version).
 */
export function undoneChanges(
  messages: Pick<ChatMessage, 'cards'>[]
): Map<string, ReadonlySet<number>> {
  let undone = new Map<string, ReadonlySet<number>>();
  const atVersion = new Map<string, Map<string, ReadonlySet<number>>>();
  for (const card of messages.flatMap(({ cards }) => cards)) {
    if (card.kind === 'restore') {
      undone = new Map(atVersion.get(card.restoredCheckpointId));
    } else if (card.kind === 'undo') {
      const before = undone.get(card.messageId) ?? [];
      undone.set(card.messageId, new Set([...before, ...card.changeIndexes]));
    }
    // A restore message also has a changes card, which names the version it created.
    if ((card.kind === 'undo' || card.kind === 'changes') && card.checkpointId) {
      atVersion.set(card.checkpointId, new Map(undone));
    }
  }
  return undone;
}
