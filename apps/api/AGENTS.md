# API agent guide

The API uses Fastify 5 and PostgreSQL through Prisma ORM (Prisma 7 with `@prisma/adapter-pg` and `pg`). `mise run db:up` starts the local Postgres server from `compose.yaml` (`postgres:18-alpine`), and `mise run db:push` syncs the schema. Its development server listens on `127.0.0.1:3001`.

## Where changes belong

- `src/routes/` validates input with shared Zod schemas, calls services, and shapes REST or SSE responses. Keep handlers thin, and never import a repository or the database from a route: add a method to the route's service instead.
- `src/services/` owns application workflows, DeepSeek and OpenAI integration and document export. Keep workflow logic independent of Fastify request and reply objects. Build new services in `src/app.ts`, the composition root. `ApplicationService` delegates document generation and downloads to `DocumentService` and tracking moves to the pure `services/tracking.ts`. The startup sweep never deletes exports directly: it moves unreferenced files older than 24 hours to `<artifactsDir>/.trash/` (purged after 30 days) and skips entirely when the database has no applications but the folder has exports.
- `src/repositories/` owns Prisma queries and row mapping. Put client setup, transaction helpers, and seed data in `src/db/`, and define the database schema in `prisma/schema.prisma`. Every repository function is async: await it, and keep `mise run lint` green, since it flags promises left without `await`.
- Group writes that must succeed together with `withTransaction(db, async () => …)` from `src/db/transaction.ts` (`AsyncLocalStorage` + `Proxy` wrapping `PrismaClient` / `Prisma.TransactionClient`). Inside it, keep passing the same `db`: queries made through it join the transaction, and a nested call joins the outer one. Lock a row you check before writing with a parameterized `db.$queryRaw` `SELECT … FOR UPDATE` inside a transaction (see `findByIdForUpdate`, chat sequence locking, and profile bullet/skill appends).
- `src/services/ai/` reaches the providers only through `AiClient` (`ai-client.ts`), implemented by `AiService`. Provider quirks (request parameters, `thinking`, `reasoning_content`, output caps) belong in a `ProviderAdapter` in `provider-adapters.ts`, never in a step. Steps call `JsonCompletion.run`, which applies the explicit timeout and retry limits of `request-policy.ts` and parses answers with `parseModelJson`. Pass step inputs as one object (see `ProposeTailoringInput`) instead of adding positional parameters. Order payload fields from stable to volatile so the provider's prompt cache keeps hitting.
- Provider failures surface as `AiProviderError` (`lib/ai-errors.ts`, kinds `auth`, `quota`, `rate_limit`, `timeout`, `server`, `network`, `rejected`) and unusable answers as `InvalidAiResponseError`; `toUserError` maps both to fixed pt-BR messages. Do not throw plain `Error`s for control flow.
- `src/services/chat/` runs the chat: `ChatService` keeps the public API, the in-memory turn lock (single process by design) and the dispatch; each command lives in `commands/` and works on a `ChatTurn`. Put pt-BR chat text in `copy.ts`, card builders in `cards.ts`, and store plan changes only through `PlanStore`, which checks inside its transaction that the plan did not change while the model worked.
- `src/lib/` holds framework-free helpers (`HttpError`, `parseJsonOrNull`, `KeyedMutex`, `mapWithLimit`). Reuse them instead of writing local copies.
- Change the schema in `apps/api/prisma/schema.prisma` (pre-launch single source of truth; no `prisma/migrations/` history yet). Run `mise run db:generate` to regenerate the Prisma client into `apps/api/src/generated/prisma/` (also wired into build, lint, typecheck, and test) and `mise run db:push` to sync Postgres; inspect data with `mise run db:studio` or `mise run db:psql`. `createDatabase` connects via `pg.Pool` + `PrismaPg` and runs idempotent `ensureDefaultRecords(db)` — it does not run migrations at startup.
- Throw `HttpError` with a pt-BR message for failures the user should read. Any other error becomes a logged 500 with a generic message, so do not rely on raw error messages reaching the client.

## Invariants

- In `src/services/ai/`, preserve the Master Profile's original language and tie each proposed rewrite to existing profile record IDs. Never invent employers, titles, dates, metrics, or skills.
- Never fetch job links or other third-party pages. `assertJobText` rejects a bare link and asks for the pasted text.
- Keep `DEEPSEEK_API_KEY` and `OPENAI_API_KEY` out of API responses. `GET /api/settings` exposes only each key's source and a masked value.
- When you add an AI step, or change the prompt, input or response format of one, update its answer in `src/dev/fake-ai.ts` in the same change and cover a new step in `src/__tests__/ai/fake-ai.test.ts`. `mise run dev:fake` must keep running the whole chat without a real provider.

## Verification

Tests live in `src/__tests__/`, grouped into `routes/`, `services/`, `ai/`, `db/` and `lib/`; `test-helpers.ts` (isolated per-test PostgreSQL databases cloned from a Testcontainers `contrate_me_template` database pushed once in Vitest `globalSetup`, plus test doubles for the AI client and PDF export) and `fixtures.ts` stay at its root. API tests require Docker running (`@testcontainers/postgresql` with `postgres:18-alpine`, matching `compose.yaml`). AI client tests share `ai/ai-fixtures.ts`. When changing AI behavior, cover the deterministic guard or patcher with a regression test.

From the repository root, use `mise run dev:api` to run the API alone. For targeted checks, run `npm run typecheck -w @contrate-me/api` and `npm run test -w @contrate-me/api`.
