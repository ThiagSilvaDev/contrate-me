import { describe, expect, it } from 'vitest';
import {
  lastSeenLabel,
  limitDraft,
  limitLabel,
  limitUsd,
  parseLimitDraft,
  spendLabel
} from '../../features/admin/people.js';

describe('limits', () => {
  it('says which limit applies to a person', () => {
    expect(limitLabel({ kind: 'default' }, 5)).toBe('Padrão (US$ 5,00)');
    expect(limitLabel({ kind: 'default' }, null)).toBe('Padrão (sem limite)');
    expect(limitLabel({ kind: 'custom', usd: 2.5 }, 5)).toBe('US$ 2,50');
    expect(limitLabel({ kind: 'none' }, 5)).toBe('Sem limite');
    expect(limitUsd({ kind: 'default' }, 5)).toBe(5);
    expect(limitUsd({ kind: 'custom', usd: 2.5 }, 5)).toBe(2.5);
    expect(limitUsd({ kind: 'none' }, 5)).toBeNull();
  });

  it('shows the spend against the limit, when there is one', () => {
    expect(spendLabel(1.2, 5)).toBe('US$ 1,20 de 5,00');
    expect(spendLabel(1.2, null)).toBe('US$ 1,20');
  });

  it('turns what was typed into a limit and back', () => {
    const own = { kind: 'custom', usd: 2.5 } as const;
    expect(limitDraft(own)).toEqual({ kind: 'custom', amount: '2,50' });
    expect(parseLimitDraft(limitDraft(own))).toEqual({ ok: true, limit: own });
    expect(parseLimitDraft(limitDraft())).toEqual({ ok: true, limit: { kind: 'default' } });
    // An amount left behind does not matter once another choice is made.
    expect(parseLimitDraft({ kind: 'none', amount: 'x' })).toEqual({
      ok: true,
      limit: { kind: 'none' }
    });
    expect(parseLimitDraft({ kind: 'custom', amount: '' }).ok).toBe(false);
    expect(parseLimitDraft({ kind: 'custom', amount: '0' }).ok).toBe(false);
  });
});

describe('lastSeenLabel', () => {
  const now = new Date(2026, 11, 22, 0, 30);
  const at = (...args: [number, number, number, number]) => new Date(...args).toISOString();

  it.each([
    [at(2026, 11, 22, 0), 'Hoje'],
    // Less than an hour before, but on the day before.
    [at(2026, 11, 21, 23), 'Ontem'],
    [at(2026, 11, 17, 12), 'Há 5 dias'],
    [at(2026, 9, 1, 12), '01/10/2026'],
    // A server clock slightly ahead.
    [at(2026, 11, 23, 0), 'Hoje'],
    [null, '—']
  ])('turns %s into %s', (iso, label) => {
    expect(lastSeenLabel(iso, now)).toBe(label);
  });
});
