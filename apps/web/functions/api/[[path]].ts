/**
 * Runs on Cloudflare Pages, which serves the web app, and forwards every `/api` request to
 * the server. The browser only ever talks to the app's own address, so session cookies,
 * downloads and the PDF preview work as in development. Setup: docs/DEPLOY.md
 */

export interface ProxyContext {
  request: Request;
  env: {
    /** Address of the server's tunnel, such as `https://api.example.com`. */
    API_ORIGIN?: string;
    /** The same `API_PROXY_SECRET` the server has. */
    API_PROXY_SECRET?: string;
  };
}

function failure(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function onRequest({ request, env }: ProxyContext): Promise<Response> {
  if (!env.API_ORIGIN || !env.API_PROXY_SECRET) {
    console.error('Set API_ORIGIN and API_PROXY_SECRET in the Pages project.');
    return failure(500, 'O app ainda não está configurado. Fale com quem administra o app.');
  }
  // Only the path and query are the visitor's: the secret must not go anywhere else.
  const { pathname, search } = new URL(request.url);
  const target = new URL(env.API_ORIGIN);
  target.pathname = pathname;
  target.search = search;
  const headers = new Headers(request.headers);
  // The API believes the visitor's address only next to the secret (routes/proxy-guard.ts).
  headers.set('X-Contrate-Me-Proxy-Secret', env.API_PROXY_SECRET);
  headers.set('X-Contrate-Me-Visitor-Ip', request.headers.get('CF-Connecting-IP') ?? '');

  // Google sign-in answers with redirects, which are for the browser to follow.
  const forwarded = new Request(new Request(target, request), {
    headers,
    redirect: 'manual'
  });
  const response = await fetch(forwarded).catch(() => null);
  // Cloudflare answers with a page of its own while the server is off, as during a deploy.
  const offline =
    !response ||
    (response.status >= 500 && !!response.headers.get('Content-Type')?.includes('text/html'));
  if (offline) return failure(503, 'O servidor não respondeu. Tente de novo em instantes.');
  return response;
}
