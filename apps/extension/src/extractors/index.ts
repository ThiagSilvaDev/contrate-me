import { MAX_JOB_TEXT_LENGTH, MIN_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import { extractGeneric } from './generic.js';
import { extractJsonLd } from './jsonld.js';
import { canonicalLinkedInUrl, extractLinkedIn } from './linkedin.js';
import { extractFromPortal } from './portals.js';
import { normalizeText, SOURCE_LABELS, type ExtractedJob } from './types.js';

export type { ExtractedJob, ExtractorSource } from './types.js';
export { canonicalLinkedInUrl, linkedInJobId } from './linkedin.js';
export { normalizeText } from './types.js';

export function extractJobFromDocument(
  doc: Document,
  rawUrl: string,
  selectionText?: string
): ExtractedJob {
  const canonicalUrl = canonicalLinkedInUrl(rawUrl);

  const selected = selectionText ? normalizeText(selectionText) : '';
  if (selected.length >= MIN_JOB_TEXT_LENGTH) {
    return {
      source: 'selection',
      sourceLabel: SOURCE_LABELS.selection,
      url: canonicalUrl,
      title: doc.title ? normalizeText(doc.title) : undefined,
      rawJobText: selected.slice(0, MAX_JOB_TEXT_LENGTH)
    };
  }

  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    parsedUrl = null;
  }

  if (parsedUrl) {
    const fromLinkedIn = extractLinkedIn(doc, parsedUrl);
    if (fromLinkedIn) return fromLinkedIn;

    const fromPortal = extractFromPortal(doc, parsedUrl);
    if (fromPortal) return fromPortal;
  }

  const fromJsonLd = extractJsonLd(doc, canonicalUrl);
  if (fromJsonLd) return fromJsonLd;

  return extractGeneric(doc, canonicalUrl);
}
