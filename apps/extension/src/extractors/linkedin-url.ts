/** LinkedIn job URL helpers. DOM-free, so the background worker can use them cheaply. */

const LINKEDIN_HOST_RE = /^(?:www\.|[a-z]{2}\.)?linkedin\.com$/i;

export function isLinkedInHost(url: URL): boolean {
  return LINKEDIN_HOST_RE.test(url.hostname);
}

export function linkedInJobId(url: URL): string | undefined {
  if (!isLinkedInHost(url) || url.port || url.username || url.password) {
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
