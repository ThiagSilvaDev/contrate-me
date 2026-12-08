import { describe, expect, it } from 'vitest';
import { diffWords } from '../lib/text-diff.js';

describe('diffWords', () => {
  it('handles empty sides', () => {
    expect(diffWords('', 'Novo texto')).toEqual([{ text: 'Novo texto', type: 'added' }]);
    expect(diffWords('Texto', '')).toEqual([{ text: 'Texto', type: 'removed' }]);
    expect(diffWords('', '')).toEqual([]);
  });

  it('treats case-only changes as unchanged and keeps the updated spelling', () => {
    expect(diffWords('Construiu APIs em Node.js', 'construiu apis em node.js')).toEqual([
      { text: 'construiu apis em node.js', type: 'same' }
    ]);
  });

  it('marks removed and added words inline, removals first within each change', () => {
    expect(
      diffWords(
        'Modelagem com JPA, além da implementação dos endpoints',
        'Modelagem com JPA, implementação de endpoints e testes'
      )
    ).toEqual([
      { text: 'Modelagem com JPA,', type: 'same' },
      { text: 'além da', type: 'removed' },
      { text: 'implementação', type: 'same' },
      { text: 'dos', type: 'removed' },
      { text: 'de', type: 'added' },
      { text: 'endpoints', type: 'same' },
      { text: 'e testes', type: 'added' }
    ]);
  });

  it('normalizes whitespace so line breaks do not count as changes', () => {
    expect(diffWords('Liderou\n  migração', 'Liderou migração')).toEqual([
      { text: 'Liderou migração', type: 'same' }
    ]);
  });

  it('falls back to a whole replacement for very long texts', () => {
    const long = Array.from({ length: 250 }, (_, i) => `w${i}`).join(' ');
    expect(diffWords(long, `${long} fim`).map(({ type }) => type)).toEqual(['removed', 'added']);
  });
});
