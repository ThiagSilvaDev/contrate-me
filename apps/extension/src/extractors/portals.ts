import { MIN_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import {
  buildFormattedJobText,
  extractElementText,
  selectFirstText,
  SOURCE_LABELS,
  type ExtractedJob,
  type ExtractorSource
} from './types.js';

interface PortalRule {
  source: Exclude<ExtractorSource, 'selection' | 'linkedin' | 'json-ld' | 'generic'>;
  matchHost: (hostname: string) => boolean;
  descriptionSelectors: readonly string[];
  titleSelectors: readonly string[];
  companySelectors: readonly string[];
}

const PORTAL_RULES: readonly PortalRule[] = [
  {
    source: 'gupy',
    matchHost: (h) => h.endsWith('.gupy.io') || h === 'gupy.io',
    descriptionSelectors: [
      '[data-testid="job-description"]',
      'main section',
      '[data-testid="job-page-content"]',
      'main'
    ],
    titleSelectors: ['[data-testid="job-title"]', 'h1'],
    companySelectors: ['[data-testid="company-name"]', 'header img[alt]']
  },
  {
    source: 'greenhouse',
    matchHost: (h) =>
      h === 'boards.greenhouse.io' ||
      h === 'job-boards.greenhouse.io' ||
      h.endsWith('.greenhouse.io'),
    descriptionSelectors: ['.job__description', '#content', '.content'],
    titleSelectors: ['.job__title h1', '.app-title', 'h1'],
    companySelectors: ['.company-name', '.job__company']
  },
  {
    source: 'lever',
    matchHost: (h) => h === 'jobs.lever.co' || h.endsWith('.lever.co'),
    descriptionSelectors: [
      '[data-qa="job-description"]',
      '.section-wrapper.page-full-width',
      'main'
    ],
    titleSelectors: ['.posting-headline h2', 'h1', 'h2'],
    companySelectors: ['.main-header-logo img[alt]', '.posting-categories .company']
  },
  {
    source: 'ashby',
    matchHost: (h) => h === 'jobs.ashbyhq.com' || h.endsWith('.ashbyhq.com'),
    descriptionSelectors: [
      '[class*="jobDescription"]',
      '.ashby-job-posting-brief-description',
      'main'
    ],
    titleSelectors: ['h1.ashby-job-posting-heading', 'h1'],
    companySelectors: ['[class*="organizationName"]']
  },
  {
    source: 'workday',
    matchHost: (h) => h.endsWith('.myworkdayjobs.com') || h.endsWith('.myworkdaysite.com'),
    descriptionSelectors: [
      '[data-automation-id="jobPostingDescription"]',
      '[data-automation-id="jobPostingPage"]'
    ],
    titleSelectors: ['[data-automation-id="jobPostingHeader"]', 'h2[data-automation-id]', 'h1'],
    companySelectors: ['[data-automation-id="companyName"]']
  },
  {
    source: 'indeed',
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
  }
];

function extractCompanyFromAlt(doc: Document, selectors: readonly string[]): string | undefined {
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    if (!el) continue;
    const alt = el.getAttribute('alt')?.trim();
    if (alt) return alt;
  }
  return undefined;
}

export function extractFromPortal(doc: Document, url: URL): ExtractedJob | null {
  const hostname = url.hostname.toLowerCase();
  const rule = PORTAL_RULES.find((candidate) => candidate.matchHost(hostname));
  if (!rule) return null;

  let description = '';
  for (const selector of rule.descriptionSelectors) {
    const el = doc.querySelector(selector);
    const text = extractElementText(el);
    if (text.length >= MIN_JOB_TEXT_LENGTH) {
      description = text;
      break;
    }
  }

  if (!description) return null;

  const title = selectFirstText(doc, rule.titleSelectors);
  const company =
    selectFirstText(doc, rule.companySelectors) ??
    extractCompanyFromAlt(doc, rule.companySelectors);

  return {
    source: rule.source,
    sourceLabel: SOURCE_LABELS[rule.source],
    url: url.toString(),
    title,
    company,
    rawJobText: buildFormattedJobText({ title, company, description })
  };
}
