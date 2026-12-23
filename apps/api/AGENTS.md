# API agent guide

The API uses Fastify 5 and PostgreSQL through Prisma 7 (`@prisma/adapter-pg`). Its development server listens on `127.0.0.1:3001`. This guide holds the rules. For how and why each part works, see [ARCHITECTURE.md](../../docs/ARCHITECTURE.md) (sections are cited below as §).

## Where changes belong

### Layers (§1.1)

- `src/routes/` validates input with shared Zod schemas, calls services, and shapes REST or SSE responses. Keep handlers thin.
- Never import a repository or the database from a route (ESLint enforces this). Add a method to the route's service instead.
- `src/services/` owns application workflows, AI integration, and document export. Keep it independent of Fastify request and reply objects.
- Build new services in `src/app.ts`, the composition root. A service that touches a person's data takes a `userId` and reaches its routes as a `ForUser` factory (`services/for-user.ts`).
- `src/dev/` holds the development servers and their sign-in shortcuts. It is left out of the build: never import it from outside `src/dev/` and the tests.
- `ApplicationService` delegates tracking moves to the pure `services/tracking.ts`. Keep it free of I/O.
- `src/repositories/` owns Prisma queries and row mapping.
- `src/db/` holds client setup, migrations, and transaction helpers.
- `src/lib/` holds framework-free helpers (`HttpError`, `StartupError`, `parseJsonOrNull`, `KeyedMutex`, `KeyedLimiter`, `mapWithLimit`). Reuse them instead of writing local copies.

### Access and ownership (§3.1)

- Every route requires a session unless it is listed in `PUBLIC_ROUTES` (`routes/access-guard.ts`). Keep that list short.
- Put admin-only routes under `/api/admin/`; the guard blocks everyone else there.
- Read the user with `userOf(request)`, never from the body or the query.
- Filter every query on a person's data by `userId` in the repository. Another person's record is a 404, never a 403.
- Cover every new route that takes an ID in `routes/isolation.routes.test.ts`. The suite fails while a registered route has no case.
- Run AI calls inside `withAiContext({ userId })`. A call without a user is refused, because it would escape every limit.
- Better Auth endpoints answer only when listed in `ENDPOINTS` (`auth-service.ts`).

### Database (§3)

- Define the schema in `prisma/schema.prisma`, the single source of truth, and keep `prisma/migrations/` matching it.
- After a schema change, write its migration with `mise run db:migration -- --name what_changed`, review the SQL, and apply it with `mise run db:migrate`. `mise run db:generate` regenerates the client. Inspect data with `mise run db:studio` or `mise run db:psql`.
- Never edit a migration that may have been applied. A deploy applies it while the previous version still answers, so it must suit both. Wrap one that also moves data in `BEGIN`/`COMMIT`, because Prisma does not.
- The API checks migrations when it starts and never applies them.
- Every repository function is async: await it. ESLint flags promises left without `await`.
- Group writes that must succeed together with `withTransaction(db, async () => …)` from `src/db/transaction.ts`. Keep passing the same `db` inside it: its queries join the transaction, and nested calls join the outer one.
- Lock a row you check before writing with a parameterized `SELECT … FOR UPDATE` through `db.$queryRaw`, inside a transaction (see `findByIdForUpdate`).

### Document files (ADR-08)

- `DocumentService` owns document generation and downloads.
- Never make the startup sweep delete exports directly. It moves unreferenced files to `<artifactsDir>/.trash/`; keep its safety checks (file age, empty database).

### AI (`src/services/ai/`, §4.3)

- Reach the providers only through `AiClient` (`ai-client.ts`), implemented by `AiService`.
- Put provider quirks (request parameters, `thinking`, `reasoning_content`, output caps) in a `ProviderAdapter` in `provider-adapters.ts`, never in a step.
- Steps call `JsonCompletion.run`, which applies the timeout and retry limits of `request-policy.ts` and parses answers with `parseModelJson`.
- Pass step inputs as one object (see `ProposeTailoringInput`) instead of adding positional parameters.
- Order payload fields from stable to volatile, so the provider's prompt cache keeps hitting.

### Chat (`src/services/chat/`, §4.5)

- `ChatService` keeps the public API, the turn lock, and the dispatch. Each command lives in `commands/` and works on a `ChatTurn`.
- The turn lock is in memory: the API is a single process by design.
- Put pt-BR chat text in `copy.ts` and card builders in `cards.ts`.
- Store plan changes only through `PlanStore`, which checks inside its transaction that the plan did not change while the model worked.

### Errors

- Throw `HttpError` with a pt-BR message for failures the user should read. Any other error becomes a logged 500 with a generic message, so do not rely on raw error messages reaching the client.
- Provider failures surface as `AiProviderError` (`lib/ai-errors.ts`) and unusable answers as `InvalidAiResponseError`. `toUserError` maps both to fixed pt-BR messages.
- Do not throw plain `Error`s for control flow.

## Invariants

- In `src/services/ai/`, preserve the Master Profile's original language and tie each proposed rewrite to existing profile record IDs. Never invent employers, titles, dates, metrics, or skills.
- Never fetch job links or other third-party pages. `assertJobText` rejects a bare link and asks for the pasted text.
- Keep `DEEPSEEK_API_KEY` and `OPENAI_API_KEY` out of API responses. `GET /api/admin/settings` exposes only each key's source and a masked value; `GET /api/settings` only whether each one is set.
- Never log sign-in codes, cookies or tokens outside `src/dev/`.
- Production logs leave the server. Log only IDs, codes, counts and fixed text, never what a person wrote or an error's message. A new field reaches Grafana only after it is added to `deploy/observability/config.alloy` (see [OBSERVABILITY.md](../../docs/OBSERVABILITY.md)).
- A new setting also goes in `.env.example`, the README, `deploy/compose.yaml`, `deploy/write-env.sh` and `.github/workflows/deploy.yml`.
- When you add an AI step, or change the prompt, input or response format of one, update its answer in `src/dev/fake-ai.ts` in the same change and cover a new step in `src/__tests__/ai/fake-ai.test.ts`. `mise run dev:fake` must keep running the whole chat without a real provider.

## Verification (§8)

- Tests live in `src/__tests__/`, grouped into `routes/`, `services/`, `ai/`, `db/` and `lib/`. They need Docker running (Testcontainers).
- `createTestApp()` returns `app`, a client already signed in as the admin; `signInAs(email)` adds another person.
- Reuse `test-helpers.ts` (isolated per-test databases, test doubles for the AI client and PDF export), `fixtures.ts`, and `ai/ai-fixtures.ts`.
- When changing AI behavior, cover the deterministic guard or patcher with a regression test.
- From the repository root, use `mise run dev:api` to run the API alone. For targeted checks, run `mise exec -- npm run typecheck -w @contrate-me/api` and `mise exec -- npm run test -w @contrate-me/api`.
