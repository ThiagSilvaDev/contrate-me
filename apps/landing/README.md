# @vitfolio/landing

The page visitors see before they sign in: what Vitfolio does, an example résumé that changes with the job, and a form to ask for an invite. Svelte 5 components and Tailwind CSS v4 become one static HTML file when the page is built, so Svelte itself never reaches the browser.

## Running

Run from the repository root:

```bash
npm run dev:landing     # http://localhost:5174/landing/
```

The form needs the API: `npm run dev` starts it. With the sample data of `dev:fake`, point the page at that one:

```bash
API_PROXY_TARGET=http://127.0.0.1:3101 APP_ORIGIN=http://localhost:5273 npm run dev:landing
```

The links to the app (`/login`) work only in production, where Caddy serves both from one address: this page at `/` for whoever has no session cookie, and at `/landing/` for everyone (`deploy/Caddyfile`).

## Where things are

| Path                     | What it holds                                                                 |
| :----------------------- | :---------------------------------------------------------------------------- |
| `index.html`             | Title, description and what a shared link shows                               |
| `src/Page.svelte`        | The sections in order; each one is in `src/sections/`                         |
| `src/content/example.ts` | The fictional person, their profile and the résumé for each of the three jobs |
| `src/content/`           | The questions, and the highlighting of words                                  |
| `src/behavior/`          | The only scripts of the page: sending the form and animating the job switch   |
| `plugins/static-page.ts` | Writes the components into `index.html`, in development and in the build      |
| `public/og.png`          | The picture of a shared link (1200 × 630), drawn by hand                      |

## Rules

- **Promise only what the app does.** Check a claim against [the domain model](../../docs/DOMAIN.md) before writing it: no invented numbers, testimonials or guarantees.
- **The example follows the app's own rule.** A line written for a job says only what its item in the example profile says. The tests compare the words and numbers of both.
- **No inline scripts or styles, and nothing from other sites.** The security policy in `deploy/Caddyfile` refuses them, and the tests look for them.
- **The page works without JavaScript**, except for sending the form.
- `{{env …}}` in `index.html` is filled in by Caddy, because only the server knows its address. In development it shows as it is.
