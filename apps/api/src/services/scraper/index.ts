import dns from 'node:dns/promises';
import { MAX_JOB_TEXT_LENGTH, MIN_JOB_TEXT_LENGTH } from '@contrate-me/shared';
import { extractFromHtml, looksBlockedOrAuthWall } from './html-extractor.js';
import { canonicalLinkedInJobUrl, extractLinkedInHtml, linkedInJobId } from './linkedin.js';
import { defaultPlaywrightFetch } from './playwright-fetcher.js';
import { isPrivateOrReservedIp, validatePublicUrl, type DnsLookupFn } from './url-guard.js';

export { canonicalLinkedInJobUrl, extractFromHtml, isPrivateOrReservedIp };

const MAX_HTML_BYTES = 2 * 1024 * 1024;

export type ScrapeResult =
  | {
      ok: true;
      text: string;
      source: 'json-ld' | 'readability' | 'playwright' | 'linkedin';
      title?: string;
      company?: string;
    }
  | {
      ok: false;
      code: 'INVALID_URL' | 'BLOCKED_PRIVATE_HOST' | 'MANUAL_PASTE_REQUIRED';
      reason: string;
    };

export interface JobScraperDeps {
  fetchImpl?: typeof fetch;
  dnsLookup?: DnsLookupFn;
  playwrightFetch?: (url: string) => Promise<string>;
}

function isSupportedContentType(contentType: string | null): boolean {
  if (!contentType) return true;
  const mime = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  return mime === 'text/html' || mime === 'application/xhtml+xml' || mime === 'text/plain';
}

async function readBoundedText(res: Response, maxBytes: number): Promise<string> {
  const declaredLen = Number(res.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    return '';
  }

  if (!res.body) {
    const text = await res.text();
    return Buffer.byteLength(text) <= maxBytes ? text : text.slice(0, maxBytes);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > maxBytes) {
        chunks.push(value.subarray(0, maxBytes - total));
        total = maxBytes;
        await reader.cancel();
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, total).toString('utf8');
}

export class JobScraperService {
  private readonly fetchImpl: typeof fetch;
  private readonly dnsLookup: DnsLookupFn;
  private readonly playwrightFetch: (url: string) => Promise<string>;

  constructor(deps: JobScraperDeps = {}) {
    this.fetchImpl = deps.fetchImpl ?? fetch;
    this.dnsLookup = deps.dnsLookup ?? ((hostname: string) => dns.lookup(hostname, { all: true }));
    this.playwrightFetch = deps.playwrightFetch ?? defaultPlaywrightFetch;
  }

  async scrapeUrl(rawUrl: string): Promise<ScrapeResult> {
    const validated = await validatePublicUrl(rawUrl, this.dnsLookup);
    if (!validated.ok) {
      return validated;
    }

    const urlStr = canonicalLinkedInJobUrl(validated.url) ?? validated.url.toString();

    // Tier 1: Fast HTTP fetch
    let httpHtml = '';
    let jobId = linkedInJobId(validated.url);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      const res = await this.fetchImpl(urlStr, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7'
        },
        signal: controller.signal
      }).finally(() => clearTimeout(timer));

      if (res.status === 401 || res.status === 403 || res.status === 429) {
        return {
          ok: false,
          code: 'MANUAL_PASTE_REQUIRED',
          reason: `O portal retornou acesso restrito (HTTP ${res.status}). Use a extensão do navegador ou cole a descrição da vaga manualmente.`
        };
      }

      if (res.ok && isSupportedContentType(res.headers.get('content-type'))) {
        if (jobId && res.url && linkedInJobId(new URL(res.url)) !== jobId) jobId = undefined;
        httpHtml = await readBoundedText(res, MAX_HTML_BYTES);
      }
    } catch {
      // Proceed to Playwright fallback or manual paste
    }

    if (httpHtml) {
      if (jobId) {
        const posting = extractLinkedInHtml(httpHtml);
        const description = posting?.description.trim();
        if (
          description &&
          description.length >= MIN_JOB_TEXT_LENGTH &&
          !looksBlockedOrAuthWall(description)
        ) {
          const title = posting?.title?.trim() || undefined;
          const company = posting?.company?.trim() || undefined;
          const text = [title && `Cargo: ${title}`, company && `Empresa: ${company}`, description]
            .filter(Boolean)
            .join('\n\n')
            .slice(0, MAX_JOB_TEXT_LENGTH);
          return { ok: true, source: 'linkedin', text, title, company };
        }
      }

      const extracted = extractFromHtml(httpHtml, urlStr);
      if (extracted && extracted.text.length >= 400 && !looksBlockedOrAuthWall(extracted.text)) {
        return {
          ok: true,
          source: extracted.source,
          text: extracted.text.slice(0, MAX_JOB_TEXT_LENGTH),
          title: extracted.title,
          company: extracted.company
        };
      }

      if (looksBlockedOrAuthWall(httpHtml)) {
        return {
          ok: false,
          code: 'MANUAL_PASTE_REQUIRED',
          reason:
            'A página exige login ou verificação anti-bot (ex.: LinkedIn / Cloudflare). Use a extensão do navegador ou cole o texto da vaga manualmente.'
        };
      }
    }

    // Tier 2: Headless Playwright for JS SPAs
    try {
      const renderedHtml = await this.playwrightFetch(urlStr);
      if (looksBlockedOrAuthWall(renderedHtml)) {
        return {
          ok: false,
          code: 'MANUAL_PASTE_REQUIRED',
          reason:
            'A vaga está protegida por login ou verificação anti-bot. Use a extensão do navegador ou cole a descrição manualmente.'
        };
      }

      const extracted = extractFromHtml(renderedHtml, urlStr);
      if (extracted && extracted.text.length >= 250) {
        return {
          ok: true,
          source: 'playwright',
          text: extracted.text.slice(0, MAX_JOB_TEXT_LENGTH),
          title: extracted.title,
          company: extracted.company
        };
      }
    } catch {
      // Graceful degradation if Chromium binary isn't installed or page timed out
    }

    return {
      ok: false,
      code: 'MANUAL_PASTE_REQUIRED',
      reason:
        'Não foi possível extrair conteúdo suficiente da URL (site dinâmico ou protegido). Use a extensão do navegador ou cole o texto completo da vaga abaixo.'
    };
  }
}
