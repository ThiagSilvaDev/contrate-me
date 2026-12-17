import { MIN_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import { normalizeText } from './types.js';

/** Plain-text helpers for LinkedIn job pages: heading detection and trimming of UI cards. */

const ABOUT_JOB_LABEL = '(?:sobre a vaga|about the job|acerca del empleo)';

/** A whole heading reading "About the job" in one of LinkedIn's UI languages. */
export const ABOUT_JOB_HEADING_RE = new RegExp(`^${ABOUT_JOB_LABEL}$`, 'i');

/** "About the job" alone on a line of a page's full text. */
const ABOUT_JOB_LINE_RE = new RegExp(`(?:^|\\n)${ABOUT_JOB_LABEL}(?:\\n|$)`, 'i');
const ABOUT_JOB_LINE_GLOBAL_RE = new RegExp(ABOUT_JOB_LINE_RE.source, 'gi');
const LEADING_ABOUT_JOB_RE = new RegExp(`^(?:${ABOUT_JOB_LABEL}\\s*\\n+)+`, 'i');

/** The footer of LinkedIn's search sidebar; text containing it spans more than one job. */
export const SEARCH_SIDEBAR_FOOTER_RE = /linkedin corporation\s*©/i;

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

export function trimLinkedInDescription(
  raw: string,
  options: { cutCompanySection: boolean }
): string {
  // Strip repeated leading "Sobre a vaga" / "About the job" headers
  const text = normalizeText(raw).replace(LEADING_ABOUT_JOB_RE, '').trim();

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

/** Takes the text after the last "About the job" heading of a page's full text. */
export function extractByTextBoundaries(fullText: string): string {
  const headingMatches = Array.from(fullText.matchAll(ABOUT_JOB_LINE_GLOBAL_RE));
  if (headingMatches.length === 0) return '';

  // Use the last heading occurrence (handles duplicated "Sobre a vaga" headings cleanly)
  const lastMatch = headingMatches[headingMatches.length - 1];
  const start = (lastMatch.index ?? 0) + lastMatch[0].length;
  const cleaned = trimLinkedInDescription(fullText.slice(start), { cutCompanySection: true });
  return cleaned.length >= MIN_JOB_TEXT_LENGTH ? cleaned : '';
}

/** Guesses title and company from the lines above "About the job" in a page's full text. */
export function extractHeaderFromFullText(fullText: string): { title?: string; company?: string } {
  const afterFooter = fullText.split(/linkedin corporation\s*©\s*\d{4}/i).pop() ?? fullText;
  const beforeAbout = afterFooter.split(ABOUT_JOB_LINE_RE)[0] ?? '';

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
