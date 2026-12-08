# @contrate-me/web

The frontend for Contrate-me: a Svelte 5 single-page app built with Vite and Tailwind CSS v4. It talks to [`@contrate-me/api`](../api) and shares contracts through `@contrate-me/shared`.

For the system-level design, see [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md). Contributor rules live in [AGENTS.md](./AGENTS.md).

## Running

Run from the repository root:

```bash
npm run dev:web     # build shared contracts, then start Vite
```

The dev server is at [http://localhost:5173](http://localhost:5173) and proxies `/api` to `http://127.0.0.1:3001`, so start the API too (or use `npm run dev` for both).

Workspace scripts (use `-w @contrate-me/web` from the root):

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

| Route                | Page                       | Purpose                                              |
| :------------------- | :------------------------- | :--------------------------------------------------- |
| `/`, `/applications` | `HomePage`                 | Application history and setup checklist              |
| `/applications/new`  | `ApplicationWorkspacePage` | Job input → interactive review → Word and PDF output |
| `/applications/:id`  | `ApplicationWorkspacePage` | Resume an existing application                       |
| `/analytics`         | `AnalyticsPage`            | Application metrics                                  |
| `/profile`           | `ProfilePage`              | Edit the Master Profile                              |
| `/template`          | `TemplatePage`             | Set the default résumé section order                 |
| `/settings`          | `SettingsPage`             | DeepSeek key, default model, and service health      |

## Source layout

```text
src/
├── main.ts, App.svelte   # Bootstrap and shell
├── pages/                # Route-level screens; coordinate data and actions
├── features/             # Feature-specific components and logic
│   ├── applications/     # Job input, review, output workspace, history
│   ├── profile/          # Section editors, modals, preview, dirty-state tracking
│   └── analytics/
├── components/           # Reusable UI primitives (layout, modal, toast, dialogs)
├── lib/
│   ├── api/              # Typed API client and SSE helper
│   ├── router.svelte.ts  # History API router
│   ├── unsaved-guard.svelte.ts  # Navigation protection for editable screens
│   └── *.svelte.ts       # Shared reactive state (app state, theme, toasts, confirm)
├── app.css               # Tailwind entry and theme tokens
└── __tests__/            # Vitest suites
```

## Conventions

- **Svelte 5 runes**: use `$state`, `$derived`, `$effect`, `$props`, and `$bindable`. Keep state in the component that owns it; share reactive state through existing `.svelte.ts` modules.
- **API access**: go through the typed client in `src/lib/api/`. Use its SSE helper for generation progress. Types come from `@contrate-me/shared`.
- **Unsaved changes**: when adding or changing an editable screen, keep navigation protected through `unsaved-guard.svelte.ts`.
- **Language**: all interface copy (labels, toasts, errors) is Brazilian Portuguese (pt-BR).
- **Formatting**: Prettier with Tailwind class sorting; ESLint with the Svelte plugin. Run `npm run lint` and `npm run format:check` from the root.

## Testing

```bash
npm run typecheck -w @contrate-me/web
npm run test -w @contrate-me/web
```

Tests cover pure logic (state mappers, metrics, diffing, SSE parsing, theming). Keep logic that needs testing in plain `.ts` modules rather than inside components.
