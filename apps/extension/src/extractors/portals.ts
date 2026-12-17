import { MIN_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import {
  buildFormattedJobText,
  extractElementText,
  selectFirstText,
  type ExtractionResult,
  type Extractor,
  type PageContext
} from './types.js';

/** Selectors for a job portal, tried in order. */
interface PortalRule<S extends string> {
  source: S;
  label: string;
  matchHost: (hostname: string) => boolean;
  descriptionSelectors: readonly string[];
  titleSelectors: readonly string[];
  companySelectors: readonly string[];
}

function extractCompanyFromAlt(doc: Document, selectors: readonly string[]): string | undefined {
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    if (!el) continue;
    const alt = el.getAttribute('alt')?.trim();
    if (alt) return alt;
  }
  return undefined;
}

function extractWithRule<S extends string>(
  doc: Document,
  page: PageContext,
  rule: PortalRule<S>
): ExtractionResult | null {
  let description = '';
  let matchedSelector = '';
  for (const selector of rule.descriptionSelectors) {
    const text = extractElementText(doc.querySelector(selector));
    if (text.length >= MIN_JOB_TEXT_LENGTH) {
      description = text;
      matchedSelector = selector;
      break;
    }
  }

  if (!description) return null;

  const title = selectFirstText(doc, rule.titleSelectors);
  const company =
    selectFirstText(doc, rule.companySelectors) ??
    extractCompanyFromAlt(doc, rule.companySelectors);

  return {
    url: page.url?.toString() ?? page.canonicalUrl,
    title,
    company,
    rawJobText: buildFormattedJobText({ title, company, description }),
    strategy: `selector:${matchedSelector}`
  };
}

function portalExtractor<S extends string>(rule: PortalRule<S>): Extractor<S> {
  return {
    source: rule.source,
    label: rule.label,
    matches: (url) => url !== null && rule.matchHost(url.hostname.toLowerCase()),
    extract: (doc, page) => extractWithRule(doc, page, rule)
  };
}

export const PORTAL_EXTRACTORS = [
  portalExtractor({
    source: 'gupy',
    label: 'Gupy',
    matchHost: (h) => h.endsWith('.gupy.io') || h === 'gupy.io',
    descriptionSelectors: [
      '[data-testid="job-description"]',
      'main section',
      '[data-testid="job-page-content"]',
      'main'
    ],
    titleSelectors: ['[data-testid="job-title"]', 'h1'],
    companySelectors: ['[data-testid="company-name"]', 'header img[alt]']
  }),
  portalExtractor({
    source: 'greenhouse',
    label: 'Greenhouse',
    matchHost: (h) =>
      h === 'boards.greenhouse.io' ||
      h === 'job-boards.greenhouse.io' ||
      h.endsWith('.greenhouse.io'),
    descriptionSelectors: ['.job__description', '#content', '.content'],
    titleSelectors: ['.job__title h1', '.app-title', 'h1'],
    companySelectors: ['.company-name', '.job__company']
  }),
  portalExtractor({
    source: 'lever',
    label: 'Lever',
    matchHost: (h) => h === 'jobs.lever.co' || h.endsWith('.lever.co'),
    descriptionSelectors: [
      '[data-qa="job-description"]',
      '.section-wrapper.page-full-width',
      'main'
    ],
    titleSelectors: ['.posting-headline h2', 'h1', 'h2'],
    companySelectors: ['.main-header-logo img[alt]', '.posting-categories .company']
  }),
  portalExtractor({
    source: 'ashby',
    label: 'Ashby',
    matchHost: (h) => h === 'jobs.ashbyhq.com' || h.endsWith('.ashbyhq.com'),
    descriptionSelectors: [
      '[class*="jobDescription"]',
      '.ashby-job-posting-brief-description',
      'main'
    ],
    titleSelectors: ['h1.ashby-job-posting-heading', 'h1'],
    companySelectors: ['[class*="organizationName"]']
  }),
  portalExtractor({
    source: 'workday',
    label: 'Workday',
    matchHost: (h) => h.endsWith('.myworkdayjobs.com') || h.endsWith('.myworkdaysite.com'),
    descriptionSelectors: [
      '[data-automation-id="jobPostingDescription"]',
      '[data-automation-id="jobPostingPage"]'
    ],
    titleSelectors: ['[data-automation-id="jobPostingHeader"]', 'h2[data-automation-id]', 'h1'],
    companySelectors: ['[data-automation-id="companyName"]']
  }),
  portalExtractor({
    source: 'indeed',
    label: 'Indeed',
    matchHost: (h) => /(?:^|\.)indeed\.[a-z.]+$/i.test(h),
    descriptionSelectors: ['#jobDescriptionText', '.jobsearch-JobComponent-description'],
    titleSelectors: [
      '[data-testid="jobsearch-JobInfoHeader-title"]',
      '.jobsearch-JobInfoHeader-title',
      'h1'
    ],
    companySelectors: [
      '[data-testid="inlineHeader-companyName"]',
      '[data-company-name="true"]',
      '.jobsearch-InlineCompanyRating-companyHeader'
    ]
  })
] as const;
