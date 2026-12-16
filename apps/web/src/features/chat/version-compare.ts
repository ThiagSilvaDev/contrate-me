import type { ChatCheckpoint } from '@contrate-me/shared';

export const ORIGIN_LABEL: Record<ChatCheckpoint['origin'], string> = {
  initial: 'Versão inicial',
  ai: 'IA',
  manual: 'Você',
  restore: 'Restaurada',
  undo: 'Desfeita'
};

export function formatVersionTime(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

/**
 * The version before (-1) or after (1) `fromId`, skipping the one it is compared
 * with: a version compared with itself shows nothing. Null at the ends.
 */
export function stepVersion(
  checkpoints: readonly ChatCheckpoint[],
  fromId: string,
  toId: string,
  direction: -1 | 1
): string | null {
  const start = checkpoints.findIndex(({ id }) => id === fromId);
  if (start < 0) return null;
  for (let i = start + direction; i >= 0 && i < checkpoints.length; i += direction) {
    if (checkpoints[i]!.id !== toId) return checkpoints[i]!.id;
  }
  return null;
}
