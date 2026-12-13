import { MAX_JOB_TEXT_LENGTH } from '@contrate-me/shared';

export type ExtractorSource =
  | 'selection'
  | 'linkedin'
  | 'gupy'
  | 'greenhouse'
  | 'lever'
  | 'ashby'
  | 'workday'
  | 'indeed'
  | 'json-ld'
  | 'generic';

export interface ExtractedJob {
  source: ExtractorSource;
  sourceLabel: string;
  url: string;
  rawJobText: string;
  title?: string;
  company?: string;
}

export const SOURCE_LABELS: Record<ExtractorSource, string> = {
  selection: 'Seleção',
  linkedin: 'LinkedIn',
  gupy: 'Gupy',
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  workday: 'Workday',
  indeed: 'Indeed',
  'json-ld': 'Dados estruturados',
  generic: 'Página'
};

export function normalizeText(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractElementText(element: Element | null): string {
  if (!element) return '';
  const clone = element.cloneNode(true) as Element;
  clone.querySelectorAll('script, style, noscript, svg').forEach((node) => node.remove());

  // Preserve block boundaries for list items and paragraphs when textContent is used (e.g., JSDOM)
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  clone.querySelectorAll('p, li, div, h1, h2, h3, h4, h5, h6, tr, section').forEach((block) => {
    block.prepend('\n');
    block.append('\n');
  });

  return normalizeText(clone.textContent ?? '');
}

export function selectFirstText(doc: Document, selectors: readonly string[]): string | undefined {
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    const text = el ? normalizeText(el.textContent ?? '').replace(/\n+/g, ' ') : '';
    if (text) return text;
  }
  return undefined;
}

export function buildFormattedJobText(parts: {
  title?: string;
  company?: string;
  description: string;
}): string {
  const title = parts.title?.trim();
  const company = parts.company?.trim();
  const description = normalizeText(parts.description);
  return [title ? `Cargo: ${title}` : '', company ? `Empresa: ${company}` : '', description]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, MAX_JOB_TEXT_LENGTH);
}
