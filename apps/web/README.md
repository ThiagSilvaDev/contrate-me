# @vitfolio/web

The frontend for Vitfolio: a Svelte 5 single-page app built with Vite and Tailwind CSS v4. It talks to [`@vitfolio/api`](../api) and shares contracts through `@vitfolio/shared`.

For the system-level design, see [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md). Contributor rules live in [AGENTS.md](./AGENTS.md).

## Running

Run from the repository root:

```bash
npm run dev:web     # build shared contracts, then start Vite
```

The dev server is at [http://localhost:5173](http://localhost:5173) and proxies `/api` to `http://127.0.0.1:3001`, so start the API too (or use `npm run dev` for both). Open it at `localhost`: the API refuses requests from other addresses, `127.0.0.1` included.

Workspace scripts (use `-w @vitfolio/web` from the root):

| Script      | Description                 |
| :---------- | :-------------------------- |
| `dev`       | Start the Vite dev server   |
| `build`     | Production build to `dist/` |
| `preview`   | Serve the production build  |
| `typecheck` | `svelte-check`              |
| `test`      | Run Vitest once             |

Run `npm run build:shared` first if `packages/shared` has not been built or has changed.

## Screens

Routing uses the History API (`src/lib/router.svelte.ts`).

| Route                | Page                       | Purpose                                                            |
| :------------------- | :------------------------- | :----------------------------------------------------------------- |
| `/login`             | `LoginPage`                | Sign in with Google or an email code                               |
| `/`, `/applications` | `HomePage`                 | Application history and setup checklist                            |
| `/applications/new`  | `ApplicationWorkspacePage` | Job input → interactive review → Word and PDF output               |
| `/applications/:id`  | `ApplicationWorkspacePage` | Resume an existing application                                     |
| `/analytics`         | `AnalyticsPage`            | Application metrics                                                |
| `/profile`           | `ProfilePage`              | Edit the Master Profile                                            |
| `/template`          | `TemplatePage`             | Set the default résumé section order                               |
| `/settings/*`        | `SettingsPage`             | Preferences, usage and limit; for admins, people and provider keys |

## Source layout

```text
src/
├── main.ts, Root.svelte  # Bootstrap: the sign-in page, or the app for someone signed in
├── App.svelte            # Shell; pages are lazy-loaded, one chunk each
├── pages/                # Route-level screens: layout and wiring
├── layout/               # App shell: sidebar, mobile header, page header, page loading state
├── features/             # Feature-specific components and logic
│   ├── applications/     # Résumé preview, status menu
│   │   ├── history/      # Lists of applications
│   │   └── tracking/     # What happens after sending: next action texts, controller, dialog
│   ├── chat/             # Application chat
│   │   ├── state/        # ChatSession controller (*.svelte.ts) and pure chat model
│   │   ├── thread/       # Messages, composer, action bar, progress
│   │   ├── cards/        # Cards inside assistant messages
│   │   ├── panel/        # Side panel: preview, job analysis, fit summary
│   │   └── dialogs/      # Export check, version compare, job edit and other dialogs
│   ├── profile/          # Section editors, modals, preview, dirty-state tracking
│   ├── admin/            # People, limits, provider keys and app budget (admins only)
│   ├── settings/         # Personal settings: general, model, usage, section order, instruction skills
│   └── analytics/
├── lib/
│   ├── api/              # Typed API client (schema-validated in dev/tests) and SSE helper
│   ├── components/ui/    # Generated shadcn-svelte primitives
│   ├── components/composed/  # App-specific shared components (dialogs, alerts, model selector)
│   ├── format.ts         # Cached pt-BR number/date formatters
│   ├── session.svelte.ts # Signed-in person, sign-out and expired sessions
│   ├── private-data.ts   # What the browser keeps of a person, cleared at sign-out
│   ├── router.svelte.ts  # History API router
│   ├── unsaved-guard.svelte.ts  # Navigation protection for editable screens
│   └── *.svelte.ts       # Shared reactive state (app state, theme, toasts, confirm, lazy components)
├── app.css               # Tailwind entry and theme tokens
└── __tests__/            # Vitest suites, grouped like the source; shared fixtures.ts
```

## Conventions

- **Svelte 5 runes**: use `$state`, `$derived`, `$effect`, `$props`, and `$bindable`. Keep state in the component that owns it, and share reactive state through existing `.svelte.ts` modules. Move the logic of a large page into a controller class in its feature's `state/` folder, like `ChatSession`.
- **API access**: go through the typed client in `src/lib/api/`. Pass the response schema from `@vitfolio/shared` when one exists. Development and test builds validate responses against it. Production casts the body without parsing. Use `openStream` with the SSE reader for chat turns.
- **Unsaved changes**: when adding or changing an editable screen, keep navigation protected through `unsaved-guard.svelte.ts`.
- **Language**: all interface copy (labels, toasts, errors) is Brazilian Portuguese (pt-BR).
- **Formatting**: Prettier with Tailwind class sorting; ESLint with the Svelte plugin. Run `npm run lint` and `npm run format:check` from the root.

## Testing

```bash
npm run typecheck -w @vitfolio/web
npm run test -w @vitfolio/web
```

Tests cover pure logic (state mappers, metrics, diffing, SSE parsing, theming, formatting), the `ChatSession` controller and the main page flows. Keep logic that needs testing in plain `.ts` modules or controllers rather than inside components.
