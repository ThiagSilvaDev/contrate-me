import { MAX_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import {
  extractElementText,
  normalizeText,
  selectFirstText,
  SOURCE_LABELS,
  type ExtractedJob
} from './types.js';

export function extractGeneric(doc: Document, url: string): ExtractedJob {
  const candidates = ['main', 'article', '[role="main"]', 'body'];
  let bestText = '';

  for (const selector of candidates) {
    const el = doc.querySelector(selector);
    if (!el) continue;

    const clone = el.cloneNode(true) as Element;
    clone
      .querySelectorAll('script, style, nav, footer, header, aside, noscript, svg, form')
      .forEach((node) => node.remove());

    const text = extractElementText(clone);
    if (text.length > bestText.length) {
      bestText = text;
      if (selector !== 'body' && text.length >= 400) {
        break;
      }
    }
  }

  const title =
    selectFirstText(doc, ['main h1', 'article h1', 'h1']) ??
    (doc.title ? normalizeText(doc.title) : undefined);

  return {
    source: 'generic',
    sourceLabel: SOURCE_LABELS.generic,
    url,
    title,
    rawJobText: bestText.slice(0, MAX_JOB_TEXT_LENGTH)
  };
}
