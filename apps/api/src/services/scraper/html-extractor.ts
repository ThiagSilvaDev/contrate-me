import * as cheerio from 'cheerio';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';

export interface ExtractedJobHtml {
  source: 'json-ld' | 'readability';
  text: string;
  title?: string;
  company?: string;
}

const AUTH_OR_BOT_PATTERNS = [
  /sign in to view/i,
  /join linkedin/i,
  /authwall/i,
  /verify you are human/i,
  /attention required!\s*\|\s*cloudflare/i,
  /just a moment\.\.\./i,
  /enable javascript and cookies to continue/i,
  /captcha/i
];

export function stripHtmlToText(html: string): string {
  const $ = cheerio.load(html);
  $('script, style, noscript').remove();
  return $.text()
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function findJobPostingNodes(node: unknown): Array<Record<string, unknown>> {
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

export function extractFromHtml(html: string, pageUrl: string): ExtractedJobHtml | null {
  const $ = cheerio.load(html);

  // 1. Try schema.org JobPosting JSON-LD first
  const ldScripts = $('script[type="application/ld+json"]').toArray();
  for (const script of ldScripts) {
    const raw = $(script).html();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const postings = findJobPostingNodes(parsed);
      if (postings.length > 0) {
        const job = postings[0];
        const title = typeof job.title === 'string' ? job.title.trim() : undefined;
        const org = job.hiringOrganization as Record<string, unknown> | undefined;
        const company = typeof org?.name === 'string' ? org.name.trim() : undefined;
        const descRaw = typeof job.description === 'string' ? job.description : '';
        const desc = stripHtmlToText(descRaw);
        const qual =
          typeof job.qualifications === 'string' ? stripHtmlToText(job.qualifications) : '';
        const resp =
          typeof job.responsibilities === 'string' ? stripHtmlToText(job.responsibilities) : '';
        const skills =
          typeof job.skills === 'string'
            ? job.skills
            : Array.isArray(job.skills)
              ? job.skills.join(', ')
              : '';

        const sections = [
          title ? `Cargo: ${title}` : '',
          company ? `Empresa: ${company}` : '',
          desc,
          resp ? `Responsabilidades:\n${resp}` : '',
          qual ? `Requisitos:\n${qual}` : '',
          skills ? `Habilidades:\n${skills}` : ''
        ].filter(Boolean);

        const combined = sections.join('\n\n').trim();
        if (combined.length >= 150) {
          return { source: 'json-ld', text: combined, title, company };
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  // 2. Fallback to Mozilla Readability
  try {
    const dom = new JSDOM(html, { url: pageUrl });
    const reader = new Readability(dom.window.document);
    const article = reader.parse();
    const cleaned = (article?.textContent || '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (cleaned.length >= 250) {
      return {
        source: 'readability',
        text: cleaned,
        title: article?.title?.trim() || undefined
      };
    }
  } catch {
    // Fall through
  }

  // 3. Minimal visible text fallback
  $('script, style, nav, footer, header, noscript, svg').remove();
  const bodyText = $('body')
    .text()
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (bodyText.length >= 400) {
    return {
      source: 'readability',
      text: bodyText
    };
  }

  return null;
}

export function looksBlockedOrAuthWall(htmlOrText: string): boolean {
  const cleaned = /<[a-z][\s\S]*>/i.test(htmlOrText) ? stripHtmlToText(htmlOrText) : htmlOrText;
  const sample = cleaned.slice(0, 6000);
  return AUTH_OR_BOT_PATTERNS.some((rx) => rx.test(sample));
}
