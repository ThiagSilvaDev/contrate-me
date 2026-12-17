import { MAX_JOB_TEXT_LENGTH, MIN_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import { normalizeText, type ExtractionResult, type Extractor, type PageContext } from './types.js';

function findJobPostingNodes(node: unknown): Array<Record<string, unknown>> {
  const found: Array<Record<string, unknown>> = [];

  function walk(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }

    const obj = value as Record<string, unknown>;
    const typeField = obj['@type'];
    const isJobPosting =
      typeField === 'JobPosting' || (Array.isArray(typeField) && typeField.includes('JobPosting'));

    if (isJobPosting) {
      found.push(obj);
    }

    if (obj['@graph']) {
      walk(obj['@graph']);
    }
  }

  walk(node);
  return found;
}

function stripHtmlFragment(doc: Document, html: string): string {
  const template = doc.createElement('template');
  template.innerHTML = html;
  template.content.querySelectorAll('script, style, noscript').forEach((n) => n.remove());
  template.content.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  template.content.querySelectorAll('p, li, div, h1, h2, h3, h4').forEach((block) => {
    block.prepend('\n');
    block.append('\n');
  });
  return normalizeText(template.content.textContent ?? '');
}

export function extractJsonLd(doc: Document, page: PageContext): ExtractionResult | null {
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));

  for (const script of scripts) {
    const raw = script.textContent?.trim();
    if (!raw) continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      const postings = findJobPostingNodes(parsed);
      if (postings.length === 0) continue;

      const job = postings[0];
      const title = typeof job.title === 'string' ? job.title.trim() : undefined;
      const org = job.hiringOrganization as Record<string, unknown> | undefined;
      const company = typeof org?.name === 'string' ? org.name.trim() : undefined;
      const descRaw = typeof job.description === 'string' ? job.description : '';
      const desc = stripHtmlFragment(doc, descRaw);
      const resp =
        typeof job.responsibilities === 'string'
          ? stripHtmlFragment(doc, job.responsibilities)
          : '';
      const qual =
        typeof job.qualifications === 'string' ? stripHtmlFragment(doc, job.qualifications) : '';
      const skills =
        typeof job.skills === 'string'
          ? job.skills
          : Array.isArray(job.skills)
            ? job.skills.join(', ')
            : '';

      const combined = [
        title ? `Cargo: ${title}` : '',
        company ? `Empresa: ${company}` : '',
        desc,
        resp ? `Responsabilidades:\n${resp}` : '',
        qual ? `Requisitos:\n${qual}` : '',
        skills ? `Habilidades:\n${skills}` : ''
      ]
        .filter(Boolean)
        .join('\n\n')
        .trim()
        .slice(0, MAX_JOB_TEXT_LENGTH);

      if (combined.length >= MIN_JOB_TEXT_LENGTH) {
        return {
          url: page.canonicalUrl,
          title,
          company,
          rawJobText: combined,
          strategy: 'json-ld:JobPosting'
        };
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  return null;
}

export const jsonLdExtractor: Extractor<'json-ld'> = {
  source: 'json-ld',
  label: 'Dados estruturados',
  matches: () => true,
  extract: extractJsonLd
};
