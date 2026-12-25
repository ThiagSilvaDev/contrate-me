export interface TextPart {
  text: string;
  marked: boolean;
}

const escaped = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Splits a text at every place where one of the terms appears, in any case. */
export function markTerms(text: string, terms: string[]): TextPart[] {
  if (terms.length === 0) return [{ text, marked: false }];
  const pattern = new RegExp(`(${terms.map(escaped).join('|')})`, 'gi');
  // With one group, `split` puts what matched in the odd positions.
  return text
    .split(pattern)
    .map((part, index) => ({ text: part, marked: index % 2 === 1 }))
    .filter((part) => part.text);
}
