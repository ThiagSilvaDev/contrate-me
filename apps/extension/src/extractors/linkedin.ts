import { MIN_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import {
  ABOUT_JOB_HEADING_RE,
  extractByTextBoundaries,
  extractHeaderFromFullText,
  SEARCH_SIDEBAR_FOOTER_RE,
  trimLinkedInDescription
} from './linkedin-text.js';
import { canonicalLinkedInUrl, isLinkedInHost, linkedInJobId } from './linkedin-url.js';
import {
  buildFormattedJobText,
  extractElementText,
  normalizeText,
  selectFirstText,
  type ExtractionResult,
  type Extractor
} from './types.js';

/** Description elements of the classic (non-SDUI) layouts, tried in order. */
const DESCRIPTION_SELECTORS = [
  // Logged-in LinkedIn job detail & split search pane
  '.jobs-description__content .jobs-box__html-content',
  '.jobs-description-content__text',
  '#job-details',
  '.jobs-box__html-content',
  '.jobs-description__content',
  'article.jobs-description__container',
  '.jobs-description__container',
  '.job-details-about-the-job-module__description',
  // Public LinkedIn job view
  '.show-more-less-html__markup',
  '.description__text'
];

const TITLE_SELECTORS = [
  '.job-details-jobs-unified-top-card__job-title h1',
  '.job-details-jobs-unified-top-card__job-title',
  '.jobs-unified-top-card__job-title',
  '.top-card-layout__title'
];

const COMPANY_SELECTORS = [
  '.job-details-jobs-unified-top-card__company-name a',
  '.job-details-jobs-unified-top-card__company-name',
  '.jobs-unified-top-card__company-name a',
  '.topcard__org-name-link',
  '.topcard__flavor:not(.topcard__flavor--bullet)'
];

const LAZY_COLUMN_SELECTOR = '[data-testid="lazy-column"]';
const ABOUT_COMPANY_CARD_SELECTOR = '[id^="JobDetails_AboutTheCompany_"]';

function extractExpandableBoxText(box: Element): string {
  const text = extractElementText(box, { exclude: '[data-testid="expandable-text-button"]' });
  return trimLinkedInDescription(text, { cutCompanySection: false });
}

/** SDUI layout: the expandable text box under an "About the job" heading. */
function extractSduiDescription(doc: Document): { text: string; box: Element } | null {
  const boxes = Array.from(doc.querySelectorAll('[data-testid="expandable-text-box"]')).filter(
    (box) => !box.closest(ABOUT_COMPANY_CARD_SELECTOR)
  );

  // Prefer an expandable-text-box whose card has an "About the job" / "Sobre a vaga" heading
  for (const box of boxes) {
    let parent: Element | null = box.parentElement;
    let depth = 0;
    while (parent && depth < 4) {
      const heading = parent.querySelector('h2, h3');
      if (heading && ABOUT_JOB_HEADING_RE.test(normalizeText(heading.textContent ?? ''))) {
        const text = extractExpandableBoxText(box);
        if (text.length >= MIN_JOB_TEXT_LENGTH) return { text, box };
      }
      parent = parent.parentElement;
      depth += 1;
    }
  }

  return null;
}

/**
 * Finds the SDUI column showing the selected job. Search pages render the results list in
 * another lazy-column, often earlier in the DOM, so the first lazy-column is not reliable.
 */
function findSduiDetailColumn(doc: Document, descriptionBox?: Element): Element | null {
  const fromDescription = descriptionBox?.closest(LAZY_COLUMN_SELECTOR);
  if (fromDescription) return fromDescription;

  const fromMatchRef = doc.querySelector('[id^="JobMatchRef_"]')?.closest(LAZY_COLUMN_SELECTOR);
  if (fromMatchRef) return fromMatchRef;

  const columns = doc.querySelectorAll(LAZY_COLUMN_SELECTOR);
  return columns.length === 1 ? columns[0] : null;
}

function firstShortLinkText(links: Iterable<Element>, maxLength: number): string | undefined {
  for (const link of links) {
    const candidate = normalizeText(link.textContent ?? '').replace(/\n+/g, ' ');
    if (candidate && candidate.length <= maxLength) return candidate;
  }
  return undefined;
}

function extractSduiHeader(
  doc: Document,
  jobId: string | undefined,
  descriptionBox: Element | undefined
): { title?: string; company?: string } {
  const detailColumn = findSduiDetailColumn(doc, descriptionBox);

  // Links are filtered by job id, so searching the whole document is safe without a column.
  const title = jobId
    ? firstShortLinkText(
        (detailColumn ?? doc).querySelectorAll(`a[href*="/jobs/view/${jobId}"]`),
        160
      )
    : undefined;

  // Company links are not tied to the job id; without the detail column they could belong to
  // another search result, so leave the company empty rather than guess.
  if (!detailColumn) return { title };

  const companyLinks = Array.from(detailColumn.querySelectorAll('p a[href*="/company/"]')).filter(
    (link) => !link.closest(ABOUT_COMPANY_CARD_SELECTOR)
  );
  return { title, company: firstShortLinkText(companyLinks, 120) };
}

/** Obfuscated layouts: the tightest container around the last "About the job" heading. */
function extractByAboutHeading(doc: Document): string {
  const candidates = Array.from(doc.querySelectorAll('h1, h2, h3, h4, p, span, div'));
  const headings = candidates.filter((el) => {
    if (el.children.length > 1) return false;
    const label = normalizeText(el.textContent ?? '');
    return ABOUT_JOB_HEADING_RE.test(label);
  });

  // Walk from the last matching heading upward to find the tightest description container
  for (let i = headings.length - 1; i >= 0; i -= 1) {
    let container: Element | null = headings[i].parentElement;
    let depth = 0;
    while (container && depth < 6) {
      const text = extractElementText(container);
      if (!SEARCH_SIDEBAR_FOOTER_RE.test(text)) {
        const cleaned = trimLinkedInDescription(text, { cutCompanySection: true });
        if (cleaned.length >= MIN_JOB_TEXT_LENGTH) {
          return cleaned;
        }
      }
      container = container.parentElement;
      depth += 1;
    }
  }

  return '';
}

interface DescriptionMatch {
  text: string;
  strategy: string;
  sduiBox?: Element;
  /** Full page text, when a strategy already had to read it. */
  fullText?: string;
}

/** Tries LinkedIn's layouts from the most to the least specific. */
function findDescription(doc: Document): DescriptionMatch | null {
  const sdui = extractSduiDescription(doc);
  if (sdui) return { text: sdui.text, strategy: 'sdui-expandable-text', sduiBox: sdui.box };

  for (const selector of DESCRIPTION_SELECTORS) {
    const raw = extractElementText(doc.querySelector(selector));
    const cleaned = trimLinkedInDescription(raw, { cutCompanySection: false });
    if (cleaned.length >= MIN_JOB_TEXT_LENGTH) {
      return { text: cleaned, strategy: `selector:${selector}` };
    }
  }

  const byHeading = extractByAboutHeading(doc);
  if (byHeading) return { text: byHeading, strategy: 'about-heading' };

  const fullText = readFullText(doc);
  const byBoundaries = fullText ? extractByTextBoundaries(fullText) : '';
  if (byBoundaries) return { text: byBoundaries, strategy: 'text-boundaries', fullText };

  return null;
}

function readFullText(doc: Document): string {
  return extractElementText(doc.querySelector('main') ?? doc.body);
}

function extractLinkedIn(doc: Document, url: URL): ExtractionResult | null {
  const description = findDescription(doc);
  if (!description) return null;

  const sduiHeader = extractSduiHeader(doc, linkedInJobId(url), description.sduiBox);
  let title = selectFirstText(doc, TITLE_SELECTORS) ?? sduiHeader.title;
  let company = selectFirstText(doc, COMPANY_SELECTORS) ?? sduiHeader.company;

  if (!title || !company) {
    const fallbackHeader = extractHeaderFromFullText(description.fullText ?? readFullText(doc));
    title = title ?? fallbackHeader.title;
    company = company ?? fallbackHeader.company;
  }

  if (!title && /^\/jobs\/view\//i.test(url.pathname)) {
    title = selectFirstText(doc, ['main h1']);
  }

  return {
    url: canonicalLinkedInUrl(url.toString()),
    title,
    company,
    rawJobText: buildFormattedJobText({ title, company, description: description.text }),
    strategy: description.strategy
  };
}

export const linkedInExtractor: Extractor<'linkedin'> = {
  source: 'linkedin',
  label: 'LinkedIn',
  matches: (url) => url !== null && isLinkedInHost(url),
  extract: (doc, page) => (page.url ? extractLinkedIn(doc, page.url) : null)
};
