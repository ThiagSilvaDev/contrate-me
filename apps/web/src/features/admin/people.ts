import type { Invite, UserLimit } from '@contrate-me/shared';
import { formatDecimal, formatRelative, formatShortDate } from '$lib/format.js';
import { formatBudgetInput, parseBudgetInput } from '../settings/general/usage-format.js';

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

/** "US$ 1,20 de 5,00", or "US$ 1,20" when nothing limits it. */
export function spendLabel(spentUsd: number, maxUsd: number | null): string {
  const spent = `US$ ${formatDecimal(spentUsd)}`;
  return maxUsd === null ? spent : `${spent} de ${formatDecimal(maxUsd)}`;
}

/** The limit being typed in a form: the choice, and the amount when it is their own. */
export interface LimitDraft {
  kind: UserLimit['kind'];
  amount: string;
}

export function limitDraft(limit: UserLimit = { kind: 'default' }): LimitDraft {
  return {
    kind: limit.kind,
    amount: limit.kind === 'custom' ? formatBudgetInput(limit.usd) : ''
  };
}

export function parseLimitDraft({
  kind,
  amount
}: LimitDraft): { ok: true; limit: UserLimit } | { ok: false; error: string } {
  if (kind !== 'custom') return { ok: true, limit: { kind } };
  const parsed = parseBudgetInput(amount);
  if (!parsed.ok) return parsed;
  if (parsed.value === null) {
    return { ok: false, error: 'Informe o valor do limite (ex.: 5,00).' };
  }
  return { ok: true, limit: { kind, usd: parsed.value } };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** "Hoje", "Ontem", "Há 5 dias" and, after a month, the date. */
export function lastSeenLabel(iso: string | null, now = new Date()): string {
  if (!iso) return '—';
  const seen = new Date(iso);
  // Rounded, because a day has 23 or 25 hours when daylight saving time changes.
  const days = Math.round((midnight(now).getTime() - midnight(seen).getTime()) / DAY_MS);
  if (days > 30) return formatShortDate(seen);
  const text = formatRelative(-Math.max(0, days), 'day');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
