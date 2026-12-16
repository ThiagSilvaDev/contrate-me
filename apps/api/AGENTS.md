# API agent guide

The API uses Fastify 5 and SQLite through Drizzle ORM and `better-sqlite3`. Its development server listens on `127.0.0.1:3001`.

## Where changes belong

- `src/routes/` validates input with shared Zod schemas, calls services, and shapes REST or SSE responses. Keep handlers thin.
- `src/services/` owns application workflows, job scraping, DeepSeek and OpenAI integration and document export. Keep workflow logic independent of Fastify request and reply objects.
- `src/repositories/` owns SQLite queries and database row mapping. Put schema definitions, migrations, and seed data in `src/db/`.

## Invariants

- In `src/services/ai/`, preserve the Master Profile's original language and tie each proposed rewrite to existing profile record IDs. Never invent employers, titles, dates, metrics, or skills.
- Preserve the checks in `src/services/scraper/url-guard.ts` that block non-HTTP(S) URLs and private, loopback, or link-local destinations. Return `MANUAL_PASTE_REQUIRED` when a login wall or anti-bot challenge blocks extraction.
- Keep `DEEPSEEK_API_KEY` and `OPENAI_API_KEY` out of API responses. `GET /api/settings` exposes only each key's source and a masked value.
- When you add an AI step, or change the prompt, input or response format of one, update its answer in `src/dev/fake-ai.ts` in the same change and cover a new step in `src/__tests__/fake-ai.test.ts`. `mise run dev:fake` must keep running the whole chat without a real provider.

## Verification

Use the route test helpers in `src/__tests__/` with in-memory SQLite and test doubles for DeepSeek, the scraper, and PDF export. When changing AI behavior, cover the deterministic guard or patcher with a regression test.

From the repository root, use `mise run dev:api` to run the API alone. For targeted checks, run `npm run typecheck -w @contrate-me/api` and `npm run test -w @contrate-me/api`.
