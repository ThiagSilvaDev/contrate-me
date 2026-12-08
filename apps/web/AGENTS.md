# Web agent guide

The web app uses Svelte 5, Vite, Tailwind CSS v4 and `shadcn-svelte` (`bits-ui` + `@lucide/svelte` + `svelte-sonner`). The development server runs on `localhost:5173`.

## Where changes belong

- `src/pages/` composes route-level screens and coordinates their data and actions.
- `src/features/` holds feature-specific components and logic.
- `src/lib/components/ui/` holds generated `shadcn-svelte` primitives (`components.json`, imported via `$lib/components/ui/...`). Put app-specific shared UI wrappers and layout components in `src/components/`.
- `src/lib/` holds shared client state and utilities (`$lib/utils.js` provides `cn()`). Use the typed client in `src/lib/api/` for API requests and its SSE helper for generation progress.

## Conventions

- Always use the `shadcn-svelte` component when one exists for the UI you need (table, dropdown menu, sidebar, dialog, tabs, and so on). If it is not installed yet, add it from `apps/web` with `npx shadcn-svelte@latest add <component>` and import it from `$lib/components/ui/...`. Do not hand-roll an equivalent or use raw `bits-ui` primitives for something shadcn already wraps. Fall back to `bits-ui` or custom markup only when shadcn has no matching component, and say so in the change description.
- Use Svelte 5 runes (`$state`, `$derived`, `$effect`, `$props`, and `$bindable` as needed). Keep local state in the component that owns it and reuse existing `.svelte.ts` modules for shared reactive state.
- Use the History API router in `src/lib/router.svelte.ts`. When adding or changing an editable screen, preserve navigation protection through `src/lib/unsaved-guard.svelte.ts`.
- Write interface copy, including labels, toasts, and user-visible errors, in Brazilian Portuguese (pt-BR).

## Verification

Vitest tests live in `src/__tests__/`. From the repository root, use `mise run dev:web` to run the frontend alone. For targeted checks, run `npm run typecheck -w @contrate-me/web` and `npm run test -w @contrate-me/web`.
