import { MAX_JOB_TEXT_LENGTH } from '@contrate-me/shared';

/** The page an extractor runs on. */
export interface PageContext {
  /** Parsed page URL; `null` when the URL cannot be parsed. */
  url: URL | null;
  /** Page URL with LinkedIn job URLs canonicalized; the raw URL when it cannot be parsed. */
  canonicalUrl: string;
}

/** What an extractor found. The registry adds the source and its label. */
export interface ExtractionResult {
  url: string;
  rawJobText: string;
  title?: string;
  company?: string;
  /** Which strategy or fallback produced the text, for debugging extraction quality. */
  strategy: string;
}

/**
 * One way of reading a job posting from a page. Extractors are tried in registry order
 * (`EXTRACTORS` in `index.ts`); the first that matches the URL and returns a result wins.
 */
export interface Extractor<S extends string = string> {
  source: S;
  /** Short pt-BR label shown in the popup. */
  label: string;
  matches(url: URL | null): boolean;
  extract(doc: Document, page: PageContext): ExtractionResult | null;
}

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

const ALWAYS_EXCLUDED = 'script, style, noscript, svg';
const BLOCK_ELEMENTS = 'p, li, div, h1, h2, h3, h4, h5, h6, tr, section';

/**
 * Text as the browser renders it, or `null` when there is no layout to read: in jsdom (no
 * `innerText`), for detached nodes, and for hidden elements, whose `innerText` loses line breaks.
 */
function renderedText(element: Element): string | null {
  if (!element.isConnected || !('innerText' in element)) return null;
  const html = element as HTMLElement;
  if (typeof html.innerText !== 'string' || html.getClientRects().length === 0) return null;
  return html.innerText;
}

/** Reads a detached node's text, removing it from `exclude` and keeping block line breaks. */
function detachedText(node: Element, exclude: string): string {
  node.querySelectorAll(exclude).forEach((child) => child.remove());
  node.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  node.querySelectorAll(BLOCK_ELEMENTS).forEach((block) => {
    block.prepend('\n');
    block.append('\n');
  });
  return normalizeText(node.textContent ?? '');
}

/**
 * Reads an element's text with paragraph and list boundaries as line breaks. Uses the rendered
 * `innerText` when available (no copy of the DOM); otherwise reads one clone of the element.
 * `exclude` drops matching descendants, which always needs the clone.
 */
export function extractElementText(
  element: Element | null,
  options: { exclude?: string } = {}
): string {
  if (!element) return '';
  if (!options.exclude) {
    const rendered = renderedText(element);
    if (rendered !== null) return normalizeText(rendered);
  }
  const exclude = options.exclude ? `${ALWAYS_EXCLUDED}, ${options.exclude}` : ALWAYS_EXCLUDED;
  return detachedText(element.cloneNode(true) as Element, exclude);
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
