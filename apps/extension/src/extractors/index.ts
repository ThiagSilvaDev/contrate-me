import { MAX_JOB_TEXT_LENGTH, MIN_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import { extractGeneric, genericExtractor } from './generic.js';
import { jsonLdExtractor } from './jsonld.js';
import { linkedInExtractor } from './linkedin.js';
import { canonicalLinkedInUrl } from './linkedin-url.js';
import { PORTAL_EXTRACTORS } from './portals.js';
import { normalizeText, type ExtractionResult, type PageContext } from './types.js';

export type { Extractor, ExtractionResult, PageContext } from './types.js';
export { canonicalLinkedInUrl, linkedInJobId } from './linkedin-url.js';
export { normalizeText } from './types.js';

/**
 * Extractors in priority order: site-specific ones first, then structured data, then the generic
 * page reader, which always matches. Add a new portal here (or to `PORTAL_EXTRACTORS`).
 */
export const EXTRACTORS = [
  linkedInExtractor,
  ...PORTAL_EXTRACTORS,
  jsonLdExtractor,
  genericExtractor
] as const;

const SELECTION = { source: 'selection', label: 'Seleção' } as const;

export type ExtractorSource = typeof SELECTION.source | (typeof EXTRACTORS)[number]['source'];

export const SOURCE_LABELS = Object.fromEntries(
  [SELECTION, ...EXTRACTORS].map(({ source, label }) => [source, label])
) as Record<ExtractorSource, string>;

export interface ExtractedJob extends ExtractionResult {
  source: ExtractorSource;
  sourceLabel: string;
}

function withSource(source: ExtractorSource, result: ExtractionResult): ExtractedJob {
  return { source, sourceLabel: SOURCE_LABELS[source], ...result };
}

function parseUrl(rawUrl: string): URL | null {
  try {
    return new URL(rawUrl);
  } catch {
    return null;
  }
}

export function extractJobFromDocument(
  doc: Document,
  rawUrl: string,
  selectionText?: string
): ExtractedJob {
  const page: PageContext = { url: parseUrl(rawUrl), canonicalUrl: canonicalLinkedInUrl(rawUrl) };

  const selected = selectionText ? normalizeText(selectionText) : '';
  if (selected.length >= MIN_JOB_TEXT_LENGTH) {
    return withSource(SELECTION.source, {
      url: page.canonicalUrl,
      title: doc.title ? normalizeText(doc.title) : undefined,
      rawJobText: selected.slice(0, MAX_JOB_TEXT_LENGTH),
      strategy: 'selection'
    });
  }

  for (const extractor of EXTRACTORS) {
    if (!extractor.matches(page.url)) continue;
    const result = extractor.extract(doc, page);
    if (result) return withSource(extractor.source, result);
  }

  // Unreachable while the generic extractor is registered; keeps the return type total.
  return withSource(genericExtractor.source, extractGeneric(doc, page));
}
