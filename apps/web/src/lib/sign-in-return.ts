export const LOGIN_PATH = '/login';

/** A path of this app to open after signing in; anything else becomes the start page. */
export function safeReturnPath(raw: string | null, origin: string): string {
  if (!raw || !raw.startsWith('/') || !URL.canParse(raw, origin)) return '/';
  const url = new URL(raw, origin);
  if (url.origin !== origin || url.pathname === LOGIN_PATH) return '/';
  // `/.//host` is a path here, but on its own `//host` is another site.
  if (url.pathname.startsWith('//')) return '/';
  return url.pathname + url.search;
}

/** The sign-in page, remembering where the person was. */
export function loginPath(from: string, error?: string): string {
  const params = new URLSearchParams();
  const next = safeReturnPath(from, window.location.origin);
  if (next !== '/') params.set('next', next);
  if (error) params.set('error', error);
  return params.size ? `${LOGIN_PATH}?${params}` : LOGIN_PATH;
}
