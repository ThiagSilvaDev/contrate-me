/** Formats a free-text date range such as "Jan 2022 – Atual". */
export function formatPeriod(start: string, end: string, isCurrent = false): string {
  const finish = isCurrent ? 'Atual' : end.trim();
  return [start.trim(), finish].filter(Boolean).join(' – ');
}

/** Returns an absolute href for a user-typed URL, or null when it cannot be linked safely. */
export function externalHref(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const candidate = /^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Short label for a URL: host and path without protocol, "www." or trailing slash. */
export function displayUrl(value: string): string {
  return value
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '');
}
