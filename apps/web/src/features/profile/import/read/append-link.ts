const bare = (url: string): string =>
  url
    .trim()
    .toLowerCase()
    .replace(/^(?:https?:\/\/|mailto:|tel:)/, '')
    .replace(/^www\./, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');

/**
 * Writes the address behind a link after its text ("LinkedIn (https://…)"), as only the
 * words are visible in the document. Addresses already in the text are not repeated.
 */
export function appendLink(line: string, url: string, wholeText = line): string {
  if (!/^(?:https?:\/\/|mailto:|tel:)\S+$/i.test(url.trim())) return line;
  const address = bare(url);
  if (!address || wholeText.toLowerCase().includes(address) || line.includes(url)) return line;
  return `${line} (${url.trim().replace(/^(?:mailto|tel):/i, '')})`;
}
