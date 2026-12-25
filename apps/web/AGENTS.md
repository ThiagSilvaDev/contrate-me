# Web agent guide

The web app uses Svelte 5, Vite, Tailwind CSS v4 and `shadcn-svelte` (`bits-ui` + `@lucide/svelte` + `svelte-sonner`). The development server runs on `localhost:5173`.

## Where changes belong

- `src/Root.svelte` decides between the sign-in page and the app. `App.svelte` is only fetched for someone signed in, so its code can assume a user.
- `src/pages/` holds route-level screens. `src/App.svelte` lazy-loads each page through `src/lib/lazy-component.svelte.ts`, so every page is its own chunk. Register a new page there the same way, and do not import a page statically.
- Keep pages mostly layout and wiring. When a page holds a lot of logic, move its state and actions into a controller class in its feature's `state/` folder, named `*.svelte.ts` (for example, `features/chat/state/chat-session.svelte.ts`). The controller owns the `$state` and `$derived` fields and the async workflows. The page creates it, keeps DOM-only state (scroll, element refs), and passes DOM operations in through a small view interface. Controllers set up no effects of their own. The page runs `$effect`s that call controller methods, so you can unit-test a controller without mounting the page.
- `src/features/<feature>/` holds feature-specific components and logic. Group larger features into subfolders by role. The chat feature, for example, has `state/`, `thread/`, `cards/`, `panel/` and `dialogs/`. Keep pure helpers (`*-presentation.ts`, `*-model.ts`) next to the components that use them.
- `src/layout/` holds the app shell: the sidebar, the mobile header, page headers and the page loading state.
- `src/lib/components/ui/` holds generated `shadcn-svelte` primitives (`components.json`, imported via `$lib/components/ui/...`). Do not hand-edit them beyond what shadcn generates.
- `src/lib/components/composed/` holds app-specific shared components built from those primitives (`ConfirmDialog`, `ErrorAlert`, `IconButton`, `Modal`, `ModelSelector`). Import them via `$lib/components/composed/...`.
- `src/lib/` holds shared client state and utilities. `$lib/utils.js` provides `cn()`. `$lib/format.js` holds the pt-BR number and date formatters: use it instead of calling `toLocaleString`, `toLocaleDateString` or `toLocaleTimeString`, or creating `Intl` formatters (ESLint enforces this).
- `src/lib/api/` is the typed API client. `request`, `postJson`, `putJson` and `patchJson` take an optional Zod response schema from `@vitfolio/shared`. In development and tests, the client validates the body against the schema and throws on a mismatch. In production, it casts the body without parsing. Pass a schema whenever one exists for the response. Error bodies are read through `ApiErrorBodySchema` into an `ApiError`. Use `openStream` for server-sent events, so that streams fail the same way as JSON requests.

## Session and private data

- Read the signed-in person from `session` (`src/lib/session.svelte.ts`). Hide admin screens with `session.isAdmin`; the API enforces the rule.
- `http.ts` reports any 401 `UNAUTHENTICATED` to `session`, which opens the sign-in page and returns the person afterwards. Do not handle it in features.
- When something personal is kept in `localStorage` or `sessionStorage`, add its key to `src/lib/private-data.ts`, so it is cleared at sign-out and when someone else signs in.

- Error reports go to a third party. Send nothing in them that `src/lib/error-reporting/private-report.ts` does not list, and add new route segments there.

## Conventions

- Always use the `shadcn-svelte` component when one exists for the UI you need (table, dropdown menu, sidebar, dialog, tabs, and so on). If it is not installed yet, add it from `apps/web` with `mise exec -- npx shadcn-svelte@latest add <component>` and import it from `$lib/components/ui/...`. Do not hand-roll an equivalent or use raw `bits-ui` primitives for something shadcn already wraps. Fall back to `bits-ui` or custom markup only when shadcn has no matching component, and say so in the change description.
- Use Svelte 5 runes (`$state`, `$derived`, `$effect`, `$props`, and `$bindable` as needed). Keep local state in the component that owns it and reuse existing `.svelte.ts` modules for shared reactive state.
- Use the History API router in `src/lib/router.svelte.ts`. When adding or changing an editable screen, preserve navigation protection through `src/lib/unsaved-guard.svelte.ts`.
- Write interface copy, including labels, toasts, and user-visible errors, in Brazilian Portuguese (pt-BR). Use sentence case and the `…` character.

## Interface rules

- Give each view one primary button. Other actions use the `outline` or `ghost` variant.
- Design four states for everything that loads: a `Skeleton` shaped like the content, an `ErrorAlert` with a retry, an `Empty` state that says what to do next, and the content.
- Do not disable a submit button because a field is empty or invalid. Validate on submit, show the error next to the field and move the focus to it.
- Card surfaces use the `panel` utility and their headings use `section-title` (both in `src/app.css`). Keep heading levels in order.
- `success`, `warning` and `danger` mean a state. Do not use them as decoration or to tell chart series apart, and always pair them with text or an icon.
- `src/app.css` enlarges buttons and fields to 40px on touch screens through their `data-slot`, and sets the text of fields to 16px there, because iPhones zoom into smaller ones. Use the `ui/` components so that new controls get it.
- An `aria-label` must contain the visible text. To add context for screen readers, prefer an `sr-only` suffix.
- Dragging always needs an alternative with buttons.
- When you add a route, give it a title in `src/lib/page-title.ts`.

## Verification

Vitest tests live in `src/__tests__/`, in subfolders that mirror the source (`chat/`, `profile/`, `lib/`, and so on). Shared builders live in `src/__tests__/fixtures.ts`. Build test data that matches the shared schemas, because the API client validates responses during tests. From the repository root, use `mise run dev:web` to run the frontend alone. For targeted checks, run `mise exec -- npm run typecheck -w @vitfolio/web` and `mise exec -- npm run test -w @vitfolio/web`.
