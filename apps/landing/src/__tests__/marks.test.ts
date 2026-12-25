import { describe, expect, it } from 'vitest';
import { markTerms } from '../content/marks.js';

const marked = (text: string, terms: string[]) =>
  markTerms(text, terms)
    .map((part) => (part.marked ? `[${part.text}]` : part.text))
    .join('');

describe('markTerms', () => {
  it('finds each term wherever it appears, in any case, and keeps the rest', () => {
    expect(marked('Contas a pagar no Excel e contas a receber', ['contas a pagar', 'excel'])).toBe(
      '[Contas a pagar] no [Excel] e contas a receber'
    );
  });

  it('takes a term as it is written, not as a pattern', () => {
    expect(marked('C++ ou C (CNPJ)', ['C++', '(CNPJ)'])).toBe('[C++] ou C [(CNPJ)]');
  });

  it('marks nothing without terms', () => {
    expect(markTerms('Excel', [])).toEqual([{ text: 'Excel', marked: false }]);
  });
});
