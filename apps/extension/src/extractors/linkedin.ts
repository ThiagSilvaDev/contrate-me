import { MIN_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import {
  buildFormattedJobText,
  extractElementText,
  normalizeText,
  selectFirstText,
  SOURCE_LABELS,
  type ExtractedJob
} from './types.js';

const ABOUT_JOB_HEADING_RE = /^(?:sobre a vaga|about the job|acerca del empleo)$/i;

// LinkedIn UI cards that follow the job description; never part of a posting's own text.
const LINKEDIN_CHROME_PATTERNS = [
  /\n(?:pesquise vagas mais rápido com premium|search jobs faster with premium)\b/i,
  /\n(?:ative o premium|try premium|unlock premium)\b/i,
  /\n(?:veja como você se compara|see how you compare)\b/i,
  /\n(?:defina um alerta|set alert for similar jobs)\b/i,
  /\n(?:conheça a equipe de contratação|meet the hiring team)\b/i
];

// LinkedIn's "About the company" card. Many postings also have their own section with this
// heading, so only cut it when the text came from a broad container, not a description element.
const COMPANY_SECTION_PATTERN = /\n(?:sobre a empresa|about the company|acerca de la empresa)\b/i;

export function linkedInJobId(url: URL): string | undefined {
  if (
    !/^(?:www\.|[a-z]{2}\.)?linkedin\.com$/i.test(url.hostname) ||
    url.port ||
    url.username ||
    url.password
  ) {
    return undefined;
  }

  const fromPath = /^\/jobs\/view\/(?:[^/]+-)?([0-9]{1,20})\/?$/.exec(url.pathname)?.[1];
  if (fromPath) return fromPath;

  if (url.pathname.startsWith('/jobs/')) {
    const fromQuery = url.searchParams.get('currentJobId')?.trim();
    if (fromQuery && /^[0-9]{1,20}$/.test(fromQuery)) {
      return fromQuery;
    }
  }

  return undefined;
}

export function canonicalLinkedInUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const jobId = linkedInJobId(parsed);
    if (!jobId) return rawUrl;
    return `https://${parsed.hostname.toLowerCase()}/jobs/view/${jobId}/`;
  } catch {
    return rawUrl;
  }
}

function trimLinkedInDescription(raw: string, options: { cutCompanySection: boolean }): string {
  let text = normalizeText(raw);

  // Strip repeated leading "Sobre a vaga" / "About the job" headers
  text = text.replace(/^(?:(?:sobre a vaga|about the job|acerca del empleo)\s*\n+)+/i, '').trim();

  // Cut off trailing LinkedIn upsell / comparison (and, for broad containers, company) sections
  const stopPatterns = options.cutCompanySection
    ? [...LINKEDIN_CHROME_PATTERNS, COMPANY_SECTION_PATTERN]
    : LINKEDIN_CHROME_PATTERNS;
  let cutIndex = text.length;
  for (const pattern of stopPatterns) {
    const match = pattern.exec(text);
    if (match && match.index >= MIN_JOB_TEXT_LENGTH && match.index < cutIndex) {
      cutIndex = match.index;
    }
  }

  return text
    .slice(0, cutIndex)
    .replace(/(?:…|\.{3})\s*(?:mais|more|ver mais|see more|exibir mais)\s*$/i, '')
    .trim();
}

function extractExpandableBoxText(box: Element | null): string {
  if (!box) return '';
  const clone = box.cloneNode(true) as Element;
  clone.querySelectorAll('[data-testid="expandable-text-button"]').forEach((btn) => btn.remove());
  return trimLinkedInDescription(extractElementText(clone), { cutCompanySection: false });
}

function extractSduiDescription(doc: Document): { text: string; box: Element } | null {
  const boxes = Array.from(doc.querySelectorAll('[data-testid="expandable-text-box"]')).filter(
    (box) => !box.closest('[id^="JobDetails_AboutTheCompany_"]')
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

const LAZY_COLUMN_SELECTOR = '[data-testid="lazy-column"]';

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

function extractSduiHeader(
  doc: Document,
  jobId: string | undefined,
  descriptionBox: Element | undefined
): { title?: string; company?: string } {
  const detailColumn = findSduiDetailColumn(doc, descriptionBox);

  let title: string | undefined;
  if (jobId) {
    // Links are filtered by job id, so searching the whole document is safe without a column.
    const titleLinks = Array.from(
      (detailColumn ?? doc).querySelectorAll(`a[href*="/jobs/view/${jobId}"]`)
    );
    for (const link of titleLinks) {
      const candidate = normalizeText(link.textContent ?? '').replace(/\n+/g, ' ');
      if (candidate && candidate.length <= 160) {
        title = candidate;
        break;
      }
    }
  }

  // Company links are not tied to the job id; without the detail column they could belong to
  // another search result, so leave the company empty rather than guess.
  if (!detailColumn) return { title };

  let company: string | undefined;
  const companyLinks = Array.from(detailColumn.querySelectorAll('p a[href*="/company/"]')).filter(
    (link) => !link.closest('[id^="JobDetails_AboutTheCompany_"]')
  );
  for (const link of companyLinks) {
    const candidate = normalizeText(link.textContent ?? '').replace(/\n+/g, ' ');
    if (candidate && candidate.length <= 120) {
      company = candidate;
      break;
    }
  }

  return { title, company };
}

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
      const containsSearchSidebar = /linkedin corporation\s*©/i.test(text);
      if (!containsSearchSidebar) {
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

function extractByTextBoundaries(fullText: string): string {
  const headingMatches = Array.from(
    fullText.matchAll(/(?:^|\n)(sobre a vaga|about the job|acerca del empleo)(?:\n|$)/gi)
  );
  if (headingMatches.length === 0) return '';

  // Use the last heading occurrence (handles duplicated "Sobre a vaga" headings cleanly)
  const lastMatch = headingMatches[headingMatches.length - 1];
  const start = (lastMatch.index ?? 0) + lastMatch[0].length;
  const cleaned = trimLinkedInDescription(fullText.slice(start), { cutCompanySection: true });
  return cleaned.length >= MIN_JOB_TEXT_LENGTH ? cleaned : '';
}

function extractHeaderFromFullText(fullText: string): { title?: string; company?: string } {
  const afterFooter = fullText.split(/linkedin corporation\s*©\s*\d{4}/i).pop() ?? fullText;
  const beforeAbout =
    afterFooter.split(/(?:^|\n)(?:sobre a vaga|about the job|acerca del empleo)(?:\n|$)/i)[0] ?? '';

  const lines = beforeAbout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  // Pattern 1:
  // Line i-1: Job Title
  // Line i: "Company Name • City, State, Country (Hybrid)"
  const bulletLineIndex = lines.findIndex((line) => line.includes('•') && !/^beta\b/i.test(line));
  if (bulletLineIndex > 0) {
    const title = lines[bulletLineIndex - 1];
    const company = lines[bulletLineIndex].split('•')[0]?.trim();
    if (title && title.length <= 160) {
      return { title, company: company || undefined };
    }
  }

  // Pattern 2:
  // Line i-2: Company Name
  // Line i-1: Job Title
  // Line i: "City, State, Country · há 2 meses · ..."
  const metaDotIndex = lines.findIndex(
    (line) => line.includes('·') && /(?:há|ago|candidat|applicant|repost)/i.test(line)
  );
  if (metaDotIndex >= 2) {
    const title = lines[metaDotIndex - 1];
    const company = lines[metaDotIndex - 2];
    if (title && title.length <= 160) {
      return { title, company: company && company.length <= 120 ? company : undefined };
    }
  }

  return {};
}

export function extractLinkedIn(doc: Document, url: URL): ExtractedJob | null {
  if (!/^(?:www\.|[a-z]{2}\.)?linkedin\.com$/i.test(url.hostname)) {
    return null;
  }

  const descriptionSelectors = [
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

  const sduiDescription = extractSduiDescription(doc);
  let description = sduiDescription?.text ?? '';

  if (!description) {
    for (const selector of descriptionSelectors) {
      const raw = extractElementText(doc.querySelector(selector));
      const cleaned = trimLinkedInDescription(raw, { cutCompanySection: false });
      if (cleaned.length >= MIN_JOB_TEXT_LENGTH) {
        description = cleaned;
        break;
      }
    }
  }

  if (!description) {
    description = extractByAboutHeading(doc);
  }

  const fullText = description ? '' : extractElementText(doc.querySelector('main') ?? doc.body);
  if (!description && fullText) {
    description = extractByTextBoundaries(fullText);
  }

  if (!description) return null;

  const jobId = linkedInJobId(url);
  const sduiHeader = extractSduiHeader(doc, jobId, sduiDescription?.box);

  let title =
    selectFirstText(doc, [
      '.job-details-jobs-unified-top-card__job-title h1',
      '.job-details-jobs-unified-top-card__job-title',
      '.jobs-unified-top-card__job-title',
      '.top-card-layout__title'
    ]) ?? sduiHeader.title;

  let company =
    selectFirstText(doc, [
      '.job-details-jobs-unified-top-card__company-name a',
      '.job-details-jobs-unified-top-card__company-name',
      '.jobs-unified-top-card__company-name a',
      '.topcard__org-name-link',
      '.topcard__flavor:not(.topcard__flavor--bullet)'
    ]) ?? sduiHeader.company;

  if (!title || !company) {
    const fallbackHeader = extractHeaderFromFullText(
      fullText || extractElementText(doc.querySelector('main') ?? doc.body)
    );
    title = title ?? fallbackHeader.title;
    company = company ?? fallbackHeader.company;
  }

  if (!title && /^\/jobs\/view\//i.test(url.pathname)) {
    title = selectFirstText(doc, ['main h1']);
  }

  return {
    source: 'linkedin',
    sourceLabel: SOURCE_LABELS.linkedin,
    url: canonicalLinkedInUrl(url.toString()),
    title,
    company,
    rawJobText: buildFormattedJobText({ title, company, description })
  };
}
