# @contrate-me/api

The backend for Contrate-me. It is a Fastify 5 server backed by PostgreSQL via Prisma ORM (Prisma 7 with `@prisma/adapter-pg` and `pg`). It owns persistence, job-posting extraction, AI orchestration (DeepSeek and OpenAI), and résumé generation. The API writes DOCX and optionally converts it to PDF with LibreOffice Writer.

For the system-level design, see [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) and [docs/DOMAIN.md](../../docs/DOMAIN.md). Contributor rules live in [AGENTS.md](./AGENTS.md).

## Running

Run from the repository root (Node 22, via `mise` or your own install):

```bash
npm run dev:api     # build shared contracts, then start with tsx watch
```

The server listens on `127.0.0.1:3001` by default. It uses `soffice` from LibreOffice Writer for PDF export, `pdfinfo` for the optional page count, and a DeepSeek or OpenAI key for AI features.

Workspace scripts (use `-w @contrate-me/api` from the root):

| Script        | Description                                                                  |
| :------------ | :--------------------------------------------------------------------------- |
| `db:generate` | Generate the Prisma client into `src/generated/prisma/` from `schema.prisma` |
| `db:push`     | Push `prisma/schema.prisma` to Postgres (`prisma db push`)                   |
| `db:studio`   | Open Prisma Studio on the Postgres database                                  |
| `dev`         | Generate Prisma client, then `tsx watch src/index.ts`                        |
| `build`       | Generate Prisma client, then compile to `dist/` with `tsconfig.build.json`   |
| `start`       | Run the compiled server (`node dist/index.js`)                               |
| `typecheck`   | Generate Prisma client, then `tsc --noEmit`                                  |
| `test`        | Generate Prisma client, then run Vitest once (requires Docker)               |

From the repository root, `mise run db:up` starts local Postgres (`compose.yaml`), `mise run db:push` syncs the schema, `mise run db:generate` regenerates the client, and `mise run db:studio` or `mise run db:psql` inspects the database. Run `npm run build:shared` first if `packages/shared` has not been built or has changed.

### LinkedIn job descriptions

Public LinkedIn job URLs are parsed in-process with `cheerio` (`src/services/scraper/linkedin.ts`), with no external Python dependency. For logged-in LinkedIn views and other dynamic/authenticated job boards, use the browser extension in [`apps/extension`](../extension/README.md), which sends the rendered description directly to `POST /api/applications`.

## Configuration

Settings are read from the repository-root `.env` (see [`.env.example`](../../.env.example)). Relative paths resolve against the repository root.

| Variable                     | Default                     | Purpose                                                                                                           |
| :--------------------------- | :-------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| `PORT`                       | `3001`                      | HTTP port                                                                                                         |
| `HOST`                       | `127.0.0.1`                 | Bind address                                                                                                      |
| `DATABASE_URL`               | local Docker Postgres       | PostgreSQL connection string (`postgres://…`); local Docker Postgres comes from `compose.yaml` (`mise run db:up`) |
| `ARTIFACTS_DIR`              | `./data/artifacts`          | Generated Word and PDF storage                                                                                    |
| `DEEPSEEK_API_KEY`           | _(empty)_                   | DeepSeek key; can also be set in-app                                                                              |
| `DEEPSEEK_BASE_URL`          | `https://api.deepseek.com`  | OpenAI-compatible endpoint                                                                                        |
| `DEEPSEEK_DEFAULT_MODEL`     | `auto`                      | `auto`, `deepseek-flash` or `gpt-6.2-sol`                                                                         |
| `DEEPSEEK_DEFAULT_REASONING` | `off`                       | `off`, `low`, `high`, `max`; Sol: `medium`, `high`                                                                |
| `OPENAI_API_KEY`             | _(empty)_                   | OpenAI key; can also be set in-app                                                                                |
| `OPENAI_BASE_URL`            | `https://api.openai.com/v1` | OpenAI endpoint                                                                                                   |

`GET /api/settings` never returns the key itself, only whether it is present, where it came from, and a masked value.

## Source layout

```text
prisma/
└── schema.prisma       # Single source of truth for the PostgreSQL schema (synced via `prisma db push`)
prisma.config.ts        # Prisma 7 CLI configuration (loads repo-root `.env`)
src/
├── index.ts            # Entry point: load config, open DB, listen
├── app.ts              # Fastify app factory, wiring of routes and services
├── config.ts           # Environment loading
├── routes/             # Thin HTTP/SSE handlers: validate with shared Zod schemas, call services
├── services/
│   ├── application-service.ts  # Workflow orchestration (scrape → analyze → propose → generate)
│   ├── ai/                     # AI client and provider adapters, prompts, evidence guard, plan patcher, requirement scoring
│   ├── chat/                   # Chat service, commands, plan store and chat copy
│   ├── scraper/                # URL guard, HTTP + JSON-LD + Readability extraction, Playwright fallback
│   ├── documents/              # DOCX rendering, text extraction, and PDF export
│   └── artifact-storage.ts
├── repositories/       # Prisma queries, raw FOR UPDATE locks, and row mapping
├── db/                 # Prisma client (`pg.Pool` + `PrismaPg`), transaction helper, default-record seeding
├── generated/prisma/   # Generated Prisma client (git-ignored; created by `mise run db:generate`)
├── lib/                # HTTP errors, SSE helpers
└── __tests__/          # Vitest suites: routes/, services/, ai/, db/, lib/
```

Layering: routes call services, services call repositories. Services do not touch Fastify request/reply objects.

## HTTP API

All endpoints are under `/api`. Request and response contracts are defined by the Zod schemas in `packages/shared/src/schemas/`; update those first when a contract changes.

| Method           | Path                                                                  | Description                                                       |
| :--------------- | :-------------------------------------------------------------------- | :---------------------------------------------------------------- |
| `GET`            | `/api/health`                                                         | API, database, and PDF exporter availability                      |
| `GET` / `PUT`    | `/api/settings`                                                       | Read or update settings (key is masked)                           |
| `GET` / `PUT`    | `/api/profile`                                                        | Read or update the basic Master Profile                           |
| `POST`           | `/api/profile/{section}`                                              | Create an item                                                    |
| `PUT` / `DELETE` | `/api/profile/{section}/:id`                                          | Update or delete an item                                          |
| `GET` / `POST`   | `/api/instruction-skills`                                             | List or import instruction skills (`SKILL.md`)                    |
| `PATCH`          | `/api/instruction-skills/:id`                                         | Update `enabled` and/or `name`                                    |
| `DELETE`         | `/api/instruction-skills/:id`                                         | Delete a saved skill (applications keep their copy)               |
| `GET` / `POST`   | `/api/applications`                                                   | List or create applications (optional `instructionSkillIds`)      |
| `GET` / `DELETE` | `/api/applications/:id`                                               | Fetch or delete one application                                   |
| `POST`           | `/api/applications/chat`                                              | Start an application from its job posting (SSE)                   |
| `GET` / `POST`   | `/api/applications/:id/chat`                                          | Read the conversation or run one turn (SSE)                       |
| `POST`           | `/api/applications/:id/chat/{restore,undo,manual-edit}`               | Change the plan; each one adds a checkpoint                       |
| `GET`            | `/api/applications/:id/chat/compare`                                  | Compare two versions (`?from=&to=`)                               |
| `POST`           | `/api/applications/:id/evidence-questions/:questionId/add-to-profile` | Append the user's edited text to the profile as a bullet or skill |
| `GET`            | `/api/applications/:id/download/docx`                                 | Download the Word document                                        |
| `GET`            | `/api/applications/:id/download/pdf`                                  | Download or inline-view the PDF (`?inline=`)                      |

`{section}` is one of `experiences`, `projects`, `educations`, `skills`, `certifications`, `languages`.

### Instruction skills (`/api/instruction-skills`)

Not to be confused with résumé skills (`/api/profile/skills`). An instruction skill is a writing preference imported from a `SKILL.md` file ("Skills de IA" in the UI); see `docs/DOMAIN.md` §2.4 and §4.8.

- `POST /api/instruction-skills` takes JSON `{ fileName?, content }` and returns `201` with the saved skill, including non-blocking `warnings` (tools, bundled files, shell/Python code blocks, relative links, truncated name or description). It returns `400` for content over 10 000 characters, a frontmatter without its closing `---`, an empty body, a missing name, or when 30 skills are already saved.
- `POST /api/applications` accepts `instructionSkillIds`: absent uses the enabled skills (at most 3), `[]` uses none, and an unknown id or more than 3 ids returns `400`. The chosen skills are copied into the application; later edits or deletions do not change it. `ApplicationDetail.appliedInstructionSkills` lists their `{id, name}`.

## Invariants

- **Truthfulness**: AI output keeps the profile's original language and every rewrite points at existing profile record IDs. Nothing is invented. The evidence guard and plan patcher in `services/ai/` enforce this.
- **SSRF protection**: `services/scraper/url-guard.ts` rejects non-HTTP(S) and private, loopback, or link-local targets. A login wall or bot challenge yields `MANUAL_PASTE_REQUIRED`.
- **Answers enter the profile only by user action**: evidence questions are suggestions. `add-to-profile` stores only the text in its request body, and nothing reruns the diagnosis or proposal afterwards.
- **Skills never authorize facts**: instruction skills reach only the proposal and chat edit prompts, as `instructionSkills`, and may change only tone, emphasis and format. Their content is never executed. Rewrites that obey a skill still pass the same evidence guard and plan patcher, so invented numbers, terms or ids are dropped.
- **Secrets**: the provider keys never appear in API responses.

## Testing

Tests run against PostgreSQL via Testcontainers (`@testcontainers/postgresql` with `postgres:18-alpine`, matching `compose.yaml`), so Docker must be running. Vitest's `globalSetup` starts one container per run and pushes the Prisma schema once into a template database (`contrate_me_template`); each test clones an isolated database from that template and drops it on cleanup. External dependencies use test doubles for the AI client, the scraper, and the PDF exporter (see `src/__tests__/test-helpers.ts`). `src/dev/` is the fake provider behind `mise run dev:fake` (which uses a dedicated `contrate_me_fake` database on the local Postgres container and artifacts under `data/fake/artifacts`); a new AI step or prompt needs an answer in `src/dev/fake-ai.ts`.

```bash
npm run typecheck -w @contrate-me/api
npm run test -w @contrate-me/api
```

When changing AI behavior, add a regression test for the affected guard or patcher.
