/** Dashes that a word processor or a PDF puts where a hyphen was typed. */
const DASHES = /[\u2010-\u2015\u2212\uFE58\uFE63]/g;
const FULL_WIDTH = /[\uFF01-\uFF5E]/g;

/**
 * The same text with plain hyphens, signs and digits. Characters are replaced one by one, so a
 * position in the result is the same position in the text.
 */
export function foldCharacters(text: string): string {
  return text
    .replace(DASHES, '-')
    .replace(FULL_WIDTH, (character) => String.fromCharCode(character.charCodeAt(0) - 0xfee0));
}

/**
 * Replaces what a pattern finds in the folded text, and leaves the rest as it was written.
 * `written` is the match in the original characters; `undefined` keeps it.
 */
export function replaceFolded(
  text: string,
  pattern: RegExp,
  replace: (match: RegExpExecArray, written: string) => string | undefined
): string {
  const folded = foldCharacters(text);
  let result = '';
  let end = 0;
  for (const match of folded.matchAll(pattern)) {
    const start = match.index;
    const written = text.slice(start, start + match[0].length);
    const replacement = replace(match, written);
    if (replacement === undefined) continue;
    result += text.slice(end, start) + replacement;
    end = start + written.length;
  }
  return result + text.slice(end);
}
