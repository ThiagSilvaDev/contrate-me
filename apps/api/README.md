# @vitfolio/api

The backend for Vitfolio. It is a Fastify 5 server backed by PostgreSQL via Prisma ORM (Prisma 7 with `@prisma/adapter-pg` and `pg`). It owns sign-in, persistence, job-posting extraction, AI orchestration (DeepSeek and OpenAI), and résumé generation. The API writes DOCX and optionally converts it to PDF with LibreOffice Writer.

For the system-level design, see [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) and [docs/DOMAIN.md](../../docs/DOMAIN.md). Contributor rules live in [AGENTS.md](./AGENTS.md).

## Running

Run from the repository root (Node 22, via `mise` or your own install):

```bash
npm run dev:api     # build shared contracts, then start with tsx watch
```

The server listens on `127.0.0.1:3001` by default. It uses `soffice` from LibreOffice Writer for PDF export, `pdfinfo` for the optional page count, and a DeepSeek or OpenAI key for AI features.

Workspace scripts (use `-w @vitfolio/api` from the root):

| Script         | Description                                                                         |
| :------------- | :---------------------------------------------------------------------------------- |
| `db:generate`  | Generate the Prisma client into `src/generated/prisma/` from `schema.prisma`        |
| `db:migrate`   | Apply pending migrations                                                            |
| `db:migration` | Write a migration from the changes in `schema.prisma`, without applying it          |
| `db:studio`    | Open Prisma Studio on the Postgres database                                         |
| `dev`          | Generate Prisma client, then `tsx watch src/dev/server.ts` (codes in the terminal)  |
| `build`        | Generate Prisma client, then compile to `dist/` with `tsconfig.build.json`          |
| `start`        | Run the compiled server (`node dist/index.js`); needs the production settings below |
| `typecheck`    | Generate Prisma client, then `tsc --noEmit`                                         |
| `test`         | Generate Prisma client, then run Vitest once (requires Docker)                      |

From the repository root, `mise run db:up` starts local Postgres (`compose.yaml`), `mise run db:migrate` applies migrations, `mise run db:generate` regenerates the client, and `mise run db:studio` or `mise run db:psql` inspects the database. Run `npm run build:shared` first if `packages/shared` has not been built or has changed.

## Migrations

`prisma/schema.prisma` is the source of truth, and `prisma/migrations/` holds the steps that lead to it. The API refuses to start while migrations are pending and never applies them itself.

- **Change the schema**: edit `schema.prisma`, run `mise run db:migration -- --name what_changed`, review the SQL, then run `mise run db:migrate`.
- **Production**: each deploy applies the pending ones while the previous version still answers, so a migration must suit both versions (see [DEPLOYMENT.md](../../docs/DEPLOYMENT.md#deploying)).
- **Retry a failed migration**: Prisma refuses to continue after a failure. If the migration is one transaction, the data did not change: fix the cause, run `npx prisma migrate resolve --rolled-back <migration name>` in `apps/api`, and run `db:migrate` again.

## Configuration

Settings are read from the repository-root `.env` (see [`.env.example`](../../.env.example)). Relative paths resolve against the repository root.

| Variable                                    | Default                     | Purpose                                                                                                           |
| :------------------------------------------ | :-------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| `PORT`                                      | `3001`                      | HTTP port                                                                                                         |
| `HOST`                                      | `127.0.0.1`                 | Bind address                                                                                                      |
| `DATABASE_URL`                              | local Docker Postgres       | PostgreSQL connection string (`postgres://…`); local Docker Postgres comes from `compose.yaml` (`mise run db:up`) |
| `ARTIFACTS_DIR`                             | `./data/artifacts`          | Generated Word and PDF storage                                                                                    |
| `ADMIN_EMAIL`                               | _(empty)_                   | First admin; always keeps access. Required until an admin exists                                                  |
| `APP_URL`                                   | `http://localhost:5173`     | Address of the web app, without a path; the only origin accepted                                                  |
| `AUTH_SECRET`                               | _(empty)_                   | Signs session cookies, 32 characters or more. Required in production                                              |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | _(empty)_                   | Google sign-in; hidden while empty                                                                                |
| `SMTP_URL` / `EMAIL_FROM`                   | _(empty)_                   | Email server and sender of the codes. Required in production                                                      |
| `TRUSTED_PROXIES`                           | _(empty)_                   | Proxy addresses or CIDR ranges allowed to set `X-Forwarded-For`. Required when `APP_URL` is HTTPS                 |
| `DEEPSEEK_API_KEY`                          | _(empty)_                   | DeepSeek API key                                                                                                  |
| `DEEPSEEK_BASE_URL`                         | `https://api.deepseek.com`  | OpenAI-compatible endpoint                                                                                        |
| `DEEPSEEK_DEFAULT_MODEL`                    | `auto`                      | `auto`, `deepseek-flash` or `gpt-6.2-sol`                                                                         |
| `DEEPSEEK_DEFAULT_REASONING`                | `off`                       | `off`, `low`, `high`, `max`; Sol: `medium`, `high`                                                                |
| `OPENAI_API_KEY`                            | _(empty)_                   | OpenAI API key                                                                                                    |
| `OPENAI_BASE_URL`                           | `https://api.openai.com/v1` | OpenAI endpoint                                                                                                   |

The build (`npm start`) stops when `AUTH_SECRET` is shorter than 32 characters, email is not configured, `APP_URL` is not HTTPS (except on this computer), or it is HTTPS and `TRUSTED_PROXIES` is empty. `npm run dev` runs `src/dev/server.ts` instead, which prints sign-in codes in the terminal while `SMTP_URL` is empty; it is not part of the build and refuses `NODE_ENV=production`.

The API never returns a provider key; `/api/settings` exposes only whether each provider is configured.

## Source layout

```text
prisma/
├── schema.prisma       # Single source of truth for the PostgreSQL schema
└── migrations/         # Steps applied by `mise run db:migrate`
prisma.config.ts        # Prisma 7 CLI configuration (loads repo-root `.env`)
src/
├── index.ts            # Entry point: load config, open DB, listen
├── app.ts              # Fastify app factory, wiring of routes and services
├── config.ts           # Environment loading
├── logging.ts          # Production logger, which keeps personal content out
├── routes/             # Thin HTTP/SSE handlers: validate with shared Zod schemas, call services
│   └── access-guard.ts         # Session, admin and same-origin checks for every route
├── services/
│   ├── auth-service.ts         # Sign-in and sessions, over Better Auth
│   ├── admin-service.ts        # Invites, limits and budget
│   ├── invite-request-service.ts  # Invites asked for on the landing page
│   ├── email/                  # Email sender interface and its SMTP implementation
│   ├── application-service.ts  # Workflow orchestration (analyze → propose → generate)
│   ├── ai/                     # AI client and provider adapters, prompts, evidence guard, plan patcher, requirement scoring
│   ├── chat/                   # Chat service, commands, plan store and chat copy
│   ├── documents/              # DOCX rendering, text extraction, and PDF export
│   └── artifact-storage.ts
├── repositories/       # Prisma queries, raw FOR UPDATE locks, and row mapping
├── db/                 # Prisma client (`pg.Pool` + `PrismaPg`), migrations, transaction helper
├── dev/                # Development servers, fake AI and sample data (not in the build)
├── generated/prisma/   # Generated Prisma client (git-ignored; created by `mise run db:generate`)
├── lib/                # HTTP errors, SSE helpers
└── __tests__/          # Vitest suites: routes/, services/, ai/, db/, lib/
```

Layering: routes call services, services call repositories. Services do not touch Fastify request/reply objects.

## HTTP API

All endpoints are under `/api`. Every one requires a session cookie, except `/api/health`, `/api/auth/options`, `/api/invite-requests` and the sign-in endpoints; without one they answer `401 UNAUTHENTICATED`. Requests that change something must come from `APP_URL` (`403 CROSS_SITE`). A record of another person answers `404`. Request and response contracts are defined by the Zod schemas in `packages/shared/src/schemas/`; update those first when a contract changes.

| Method             | Path                                                                  | Description                                                        |
| :----------------- | :-------------------------------------------------------------------- | :----------------------------------------------------------------- |
| `GET`              | `/api/health`                                                         | API, database, and PDF exporter availability; 503 without database |
| `GET`              | `/api/session`                                                        | The signed-in person and their role                                |
| `GET`              | `/api/auth/options`                                                   | Whether Google sign-in is offered (public)                         |
| `POST`             | `/api/auth/email-otp/send-verification-otp`                           | Send a 6-digit code (public; same answer for uninvited emails)     |
| `POST`             | `/api/auth/sign-in/{email-otp,social}`                                | Sign in with a code, or start Google sign-in (public)              |
| `GET`              | `/api/auth/callback/google`                                           | Return from Google (public)                                        |
| `POST`             | `/api/auth/sign-out`                                                  | End the session                                                    |
| `GET` / `PUT`      | `/api/admin/settings`                                                 | App budget and default user limit (admin)                          |
| `GET` / `POST`     | `/api/admin/invites`                                                  | List people with their spend, or invite an email (admin)           |
| `PATCH` / `DELETE` | `/api/admin/invites/:id`                                              | Change a role or limit, or remove access (admin)                   |
| `POST`             | `/api/admin/invites/:id/email`                                        | Send the invite email again (admin)                                |
| `DELETE`           | `/api/admin/invites/:id/data`                                         | Delete everything of someone already removed (admin)               |
| `POST`             | `/api/invite-requests`                                                | Ask for an invite (public; same answer for everyone)               |
| `GET`              | `/api/admin/invite-requests`                                          | List who asked for an invite (admin)                               |
| `DELETE`           | `/api/admin/invite-requests/:id`                                      | Discard a request (admin)                                          |
| `GET` / `PUT`      | `/api/settings`                                                       | Read or update the person's own preferences                        |
| `GET` / `PUT`      | `/api/profile`                                                        | Read or update the basic Master Profile                            |
| `POST`             | `/api/profile/{section}`                                              | Create an item                                                     |
| `PUT` / `DELETE`   | `/api/profile/{section}/:id`                                          | Update or delete an item                                           |
| `GET` / `POST`     | `/api/instruction-skills`                                             | List or import instruction skills (`SKILL.md`)                     |
| `PATCH`            | `/api/instruction-skills/:id`                                         | Update `enabled` and/or `name`                                     |
| `DELETE`           | `/api/instruction-skills/:id`                                         | Delete a saved skill (applications keep their copy)                |
| `GET` / `POST`     | `/api/applications`                                                   | List or create applications (optional `instructionSkillIds`)       |
| `GET` / `DELETE`   | `/api/applications/:id`                                               | Fetch or delete one application                                    |
| `POST`             | `/api/applications/chat`                                              | Start an application from its job posting (SSE)                    |
| `GET` / `POST`     | `/api/applications/:id/chat`                                          | Read the conversation or run one turn (SSE)                        |
| `POST`             | `/api/applications/:id/chat/{restore,undo,manual-edit}`               | Change the plan; each one adds a checkpoint                        |
| `GET`              | `/api/applications/:id/chat/compare`                                  | Compare two versions (`?from=&to=`)                                |
| `POST`             | `/api/applications/:id/evidence-questions/:questionId/add-to-profile` | Append the user's edited text to the profile as a bullet or skill  |
| `GET`              | `/api/applications/:id/download/docx`                                 | Download the Word document                                         |
| `GET`              | `/api/applications/:id/download/pdf`                                  | Download or inline-view the PDF (`?inline=`)                       |

`{section}` is one of `experiences`, `projects`, `educations`, `skills`, `certifications`, `languages`.

### Instruction skills (`/api/instruction-skills`)

Not to be confused with résumé skills (`/api/profile/skills`). An instruction skill is a writing preference imported from a `SKILL.md` file ("Skills de IA" in the UI); see `docs/DOMAIN.md` §2.4 and §4.8.

- `POST /api/instruction-skills` takes JSON `{ fileName?, content }` and returns `201` with the saved skill, including non-blocking `warnings` (tools, bundled files, shell/Python code blocks, relative links, truncated name or description). It returns `400` for content over 10 000 characters, a frontmatter without its closing `---`, an empty body, a missing name, or when 30 skills are already saved.
- `POST /api/applications` accepts `instructionSkillIds`: absent uses the enabled skills (at most 3), `[]` uses none, and an unknown id or more than 3 ids returns `400`. The chosen skills are copied into the application; later edits or deletions do not change it. `ApplicationDetail.appliedInstructionSkills` lists their `{id, name}`.

## Invariants

- **Truthfulness**: AI output keeps the profile's original language and every rewrite points at existing profile record IDs. Nothing is invented. The evidence guard and plan patcher in `services/ai/` enforce this.
- **No scraping**: job text is always pasted by the user. The API never opens job links, and a bare link sent as job text returns `400`.
- **Answers enter the profile only by user action**: evidence questions are suggestions. `add-to-profile` stores only the text in its request body, and nothing reruns the diagnosis or proposal afterwards.
- **Skills never authorize facts**: instruction skills reach only the proposal and chat edit prompts, as `instructionSkills`, and may change only tone, emphasis and format. Their content is never executed. Rewrites that obey a skill still pass the same evidence guard and plan patcher, so invented numbers, terms or ids are dropped.
- **Secrets**: the provider keys never appear in API responses.

## Testing

Tests run against PostgreSQL via Testcontainers (`@testcontainers/postgresql` with `postgres:18-alpine`, matching `compose.yaml`), so Docker must be running. Vitest's `globalSetup` starts one container per run and applies the migrations once to a template database (`vitfolio_template`); each test clones an isolated database from that template and drops it on cleanup. External dependencies use test doubles for the AI client and the PDF exporter (see `src/__tests__/test-helpers.ts`). `src/dev/` is the fake provider behind `mise run dev:fake` (which uses a dedicated `vitfolio_fake` database on the local Postgres container and artifacts under `data/fake/artifacts`); a new AI step or prompt needs an answer in `src/dev/fake-ai.ts`.

```bash
npm run typecheck -w @vitfolio/api
npm run test -w @vitfolio/api
```

When changing AI behavior, add a regression test for the affected guard or patcher.
