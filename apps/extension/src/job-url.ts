import { canonicalLinkedInUrl } from './extractors/linkedin-url.js';

// Query parameters that only track where a click came from. Everything else is kept, because
// many job boards identify the posting in the query string (Indeed `jk`, Greenhouse `gh_jid`).
const TRACKING_PARAM_RE =
  /^(?:utm_.*|fbclid|gclid|msclkid|mc_cid|mc_eid|_hs\w*|ref|refid|referer|referrer|trk|trackingid|lipi|from|tk|src|source)$/i;

function indeedJobId(url: URL): string | undefined {
  if (!/(?:^|\.)indeed\.[a-z.]+$/i.test(url.hostname)) return undefined;
  const id = url.searchParams.get('jk') ?? url.searchParams.get('vjk');
  return id?.trim() || undefined;
}

/**
 * Builds a comparison key for job URLs: same posting → same key, different postings → different
 * keys. Drops the fragment, trailing slashes and tracking parameters, and sorts the rest.
 */
export function jobUrlKey(rawUrl: string): string {
  const canonical = canonicalLinkedInUrl(rawUrl.trim());
  let parsed: URL;
  try {
    parsed = new URL(canonical);
  } catch {
    return canonical;
  }

  const indeedId = indeedJobId(parsed);
  if (indeedId) {
    return `${parsed.origin}/viewjob?jk=${encodeURIComponent(indeedId)}`;
  }

  const params = Array.from(parsed.searchParams.entries())
    .filter(([name]) => !TRACKING_PARAM_RE.test(name))
    .sort(([a], [b]) => a.localeCompare(b));
  const query = new URLSearchParams(params).toString();
  const path = parsed.pathname.replace(/\/+$/, '');

  return `${parsed.origin}${path}${query ? `?${query}` : ''}`;
}
