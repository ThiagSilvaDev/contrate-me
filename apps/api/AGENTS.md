# API agent guide

The API uses Fastify 5 and Postgres through Drizzle ORM (`pg` for a server, PGlite in process for tests and `dev:fake`). `mise run db:up` starts the local server from `compose.yaml`. Its development server listens on `127.0.0.1:3001`.

## Where changes belong

- `src/routes/` validates input with shared Zod schemas, calls services, and shapes REST or SSE responses. Keep handlers thin, and never import a repository or the database from a route: add a method to the route's service instead.
- `src/services/` owns application workflows, job scraping, DeepSeek and OpenAI integration and document export. Keep workflow logic independent of Fastify request and reply objects. Build new services in `src/app.ts`, the composition root. `ApplicationService` delegates document generation and downloads to `DocumentService` and tracking moves to the pure `services/tracking.ts`. The startup sweep never deletes exports directly: it moves unreferenced files older than 24 hours to `<artifactsDir>/.trash/` (purged after 30 days) and skips entirely when the database has no applications but the folder has exports.
- `src/repositories/` owns database queries and row mapping. Put the schema and seed data in `src/db/`. Every repository function is async: await it, and keep `mise run lint` green, since it flags promises left without `await`.
- Group writes that must succeed together with `withTransaction(db, async () => …)` from `src/db/transaction.ts`. Inside it, keep passing the same `db`: queries made through it join the transaction, and a nested call joins the outer one. Lock a row you check before writing with `.for('update')` (see `findByIdForUpdate`).
- `src/services/ai/` reaches the providers only through `AiClient` (`ai-client.ts`), implemented by `AiService`. Provider quirks (request parameters, `thinking`, `reasoning_content`, output caps) belong in a `ProviderAdapter` in `provider-adapters.ts`, never in a step. Steps call `JsonCompletion.run`, which applies the explicit timeout and retry limits of `request-policy.ts` and parses answers with `parseModelJson`. Pass step inputs as one object (see `ProposeTailoringInput`) instead of adding positional parameters. Order payload fields from stable to volatile so the provider's prompt cache keeps hitting.
- Provider failures surface as `AiProviderError` (`lib/ai-errors.ts`, kinds `auth`, `quota`, `rate_limit`, `timeout`, `server`, `network`, `rejected`) and unusable answers as `InvalidAiResponseError`; `toUserError` maps both to fixed pt-BR messages. Do not throw plain `Error`s for control flow.
- `src/services/chat/` runs the chat: `ChatService` keeps the public API, the in-memory turn lock (single process by design) and the dispatch; each command lives in `commands/` and works on a `ChatTurn`. Put pt-BR chat text in `copy.ts`, card builders in `cards.ts`, and store plan changes only through `PlanStore`, which checks inside its transaction that the plan did not change while the model worked.
- `src/lib/` holds framework-free helpers (`HttpError`, `parseJsonOrNull`, `KeyedMutex`, `mapWithLimit`). Reuse them instead of writing local copies.
- Change the schema in `src/db/schema.ts`, then run `mise run db:generate` to write the SQL migration to `apps/api/drizzle/`; commit both and never edit a shipped migration. `createDatabase` applies pending migrations at startup.
- Throw `HttpError` with a pt-BR message for failures the user should read. Any other error becomes a logged 500 with a generic message, so do not rely on raw error messages reaching the client.

## Invariants

- In `src/services/ai/`, preserve the Master Profile's original language and tie each proposed rewrite to existing profile record IDs. Never invent employers, titles, dates, metrics, or skills.
- Preserve the checks in `src/services/scraper/url-guard.ts` that block non-HTTP(S) URLs and private, loopback, or link-local destinations. Return `MANUAL_PASTE_REQUIRED` when a login wall or anti-bot challenge blocks extraction.
- Keep `DEEPSEEK_API_KEY` and `OPENAI_API_KEY` out of API responses. `GET /api/settings` exposes only each key's source and a masked value.
- When you add an AI step, or change the prompt, input or response format of one, update its answer in `src/dev/fake-ai.ts` in the same change and cover a new step in `src/__tests__/ai/fake-ai.test.ts`. `mise run dev:fake` must keep running the whole chat without a real provider.

## Verification

Tests live in `src/__tests__/`, grouped into `routes/`, `services/`, `ai/`, `db/` and `lib/`; `test-helpers.ts` (in-memory Postgres through PGlite and test doubles for the AI client, the scraper, and PDF export) and `fixtures.ts` stay at its root. AI client tests share `ai/ai-fixtures.ts`. When changing AI behavior, cover the deterministic guard or patcher with a regression test.

From the repository root, use `mise run dev:api` to run the API alone. For targeted checks, run `npm run typecheck -w @contrate-me/api` and `npm run test -w @contrate-me/api`.
