import * as cheerio from 'cheerio';

export interface LinkedInPosting {
  description: string;
  title?: string;
  company?: string;
}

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

export function canonicalLinkedInJobUrl(url: URL): string | undefined {
  const jobId = linkedInJobId(url);
  if (!jobId) return undefined;
  return `https://${url.hostname.toLowerCase()}/jobs/view/${jobId}/`;
}

export function extractLinkedInHtml(html: string): LinkedInPosting | null {
  const $ = cheerio.load(html);
  const descEl = $('.show-more-less-html__markup').first();
  if (descEl.length === 0) return null;

  descEl.find('br').replaceWith('\n');
  descEl.find('p, li, div, h1, h2, h3, h4').each((_, el) => {
    $(el).prepend('\n').append('\n');
  });

  const description = descEl
    .text()
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!description) return null;

  const title =
    $('.top-card-layout__title').first().text().replace(/\s+/g, ' ').trim() || undefined;
  const company =
    $('.topcard__org-name-link').first().text().replace(/\s+/g, ' ').trim() ||
    $('.topcard__flavor:not(.topcard__flavor--bullet)')
      .first()
      .text()
      .replace(/\s+/g, ' ')
      .trim() ||
    undefined;

  return { description, title, company };
}
