import type { Invite, UserLimit } from '@contrate-me/shared';
import { formatBudgetInput } from '../settings/general/usage-format.js';

export const STATUS_LABELS: Readonly<Record<Invite['status'], string>> = {
  active: 'Ativa',
  pending: 'Convite pendente',
  removed: 'Sem acesso'
};

export const ROLE_LABELS: Readonly<Record<Invite['role'], string>> = {
  admin: 'Admin',
  member: 'Membro'
};

/** What limits this person, in words. */
export function limitLabel(limit: UserLimit, defaultUsd: number | null): string {
  if (limit.kind === 'none') return 'Sem limite';
  if (limit.kind === 'custom') return `US$ ${formatBudgetInput(limit.usd)}`;
  return defaultUsd === null
    ? 'Padrão (sem limite)'
    : `Padrão (US$ ${formatBudgetInput(defaultUsd)})`;
}

/** The amount that blocks this person's AI; null when nothing of their own does. */
export function limitUsd(limit: UserLimit, defaultUsd: number | null): number | null {
  if (limit.kind === 'none') return null;
  return limit.kind === 'custom' ? limit.usd : defaultUsd;
}

/** People with access first; whoever was removed goes last. */
export function sortPeople(invites: readonly Invite[]): Invite[] {
  return [...invites].sort(
    (a, b) => Number(a.status === 'removed') - Number(b.status === 'removed')
  );
}
