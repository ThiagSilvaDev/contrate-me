import { describe, expect, it } from 'vitest';
import { wordDiff } from '../../features/chat/cards/word-diff.js';

describe('wordDiff', () => {
  it('marks only the words that entered', () => {
    expect(wordDiff('Cria APIs em Node.', 'Cria APIs em Node. Atua com Go.')).toEqual([
      { kind: 'same', text: 'Cria APIs em Node.' },
      { kind: 'added', text: 'Atua com Go.' }
    ]);
  });

  it('marks a replaced word as removed and added', () => {
    expect(wordDiff('Liderou cinco pessoas no time', 'Orientou cinco pessoas no time')).toEqual([
      { kind: 'removed', text: 'Liderou' },
      { kind: 'added', text: 'Orientou' },
      { kind: 'same', text: 'cinco pessoas no time' }
    ]);
  });

  it('ignores spacing, and rebuilds both texts', () => {
    const before = 'um  dois\ntrês quatro cinco';
    const after = 'um dois seis quatro cinco sete';
    const parts = wordDiff(before, after)!;
    const read = (skip: string) =>
      parts
        .filter(({ kind }) => kind !== skip)
        .map(({ text }) => text)
        .join(' ');
    expect(read('added')).toBe('um dois três quatro cinco');
    expect(read('removed')).toBe(after);
  });

  it('gives up on texts with little in common, empty or very long', () => {
    expect(
      wordDiff('Um texto sobre banco de dados', 'Outra frase totalmente diferente')
    ).toBeNull();
    expect(wordDiff('', 'Novo')).toBeNull();
    expect(wordDiff('a '.repeat(700), 'a')).toBeNull();
  });
});
