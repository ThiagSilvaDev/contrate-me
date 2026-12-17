import { MAX_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import {
  extractElementText,
  normalizeText,
  selectFirstText,
  type ExtractionResult,
  type Extractor,
  type PageContext
} from './types.js';

const CONTAINERS = ['main', 'article', '[role="main"]', 'body'];
const PAGE_CHROME = 'nav, footer, header, aside, form';

/** Reads the largest content container. Always returns a result, possibly with empty text. */
export function extractGeneric(doc: Document, page: PageContext): ExtractionResult {
  let bestText = '';
  let bestContainer = 'none';

  for (const selector of CONTAINERS) {
    const el = doc.querySelector(selector);
    if (!el) continue;

    const text = extractElementText(el, { exclude: PAGE_CHROME });
    if (text.length > bestText.length) {
      bestText = text;
      bestContainer = selector;
      if (selector !== 'body' && text.length >= 400) {
        break;
      }
    }
  }

  const title =
    selectFirstText(doc, ['main h1', 'article h1', 'h1']) ??
    (doc.title ? normalizeText(doc.title) : undefined);

  return {
    url: page.canonicalUrl,
    title,
    rawJobText: bestText.slice(0, MAX_JOB_TEXT_LENGTH),
    strategy: `container:${bestContainer}`
  };
}

export const genericExtractor: Extractor<'generic'> = {
  source: 'generic',
  label: 'Página',
  matches: () => true,
  extract: extractGeneric
};
