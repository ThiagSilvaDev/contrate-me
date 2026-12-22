import { describe, expect, it } from 'vitest';
import type { Invite } from '@contrate-me/shared';
import { limitLabel, limitUsd, sortPeople } from '../../features/admin/people.js';

describe('people settings', () => {
  it('says which limit applies to a person', () => {
    expect(limitLabel({ kind: 'default' }, 5)).toBe('Padrão (US$ 5,00)');
    expect(limitLabel({ kind: 'default' }, null)).toBe('Padrão (sem limite)');
    expect(limitLabel({ kind: 'custom', usd: 2.5 }, 5)).toBe('US$ 2,50');
    expect(limitLabel({ kind: 'none' }, 5)).toBe('Sem limite');
    expect(limitUsd({ kind: 'default' }, 5)).toBe(5);
    expect(limitUsd({ kind: 'custom', usd: 2.5 }, 5)).toBe(2.5);
    expect(limitUsd({ kind: 'none' }, 5)).toBeNull();
  });

  it('lists who lost access last, keeping the order of the others', () => {
    const list = [
      { id: 'a', status: 'removed' },
      { id: 'b', status: 'active' },
      { id: 'c', status: 'pending' }
    ] as Invite[];
    expect(sortPeople(list).map(({ id }) => id)).toEqual(['b', 'c', 'a']);
  });
});
