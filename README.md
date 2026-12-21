# Contrate-me

A workbench for tailoring résumés with AI. Give it a job posting (URL or pasted text) and it analyzes the requirements with the **DeepSeek or OpenAI API**, matches them against your structured **Master Profile**, walks you through an **interactive review** of every proposed edit, and exports a single-column **Word document** with an optional **PDF** from the same file.

> **Transition to SaaS:** Contrate-me currently runs as a single-user deployment (backed by Postgres — started with Docker Compose via `mise run dev` — with outbound traffic limited to submitted job URLs and the configured DeepSeek or OpenAI API) and is being re-architected toward a hosted Software as a Service (SaaS) model.

## Features

- **Master Profile**: one place for personal info, summary, experiences (with tagged bullets), projects, education, categorized skills, certifications, and languages.
- **Cascading job extraction**: HTTP fetch with `schema.org/JobPosting` JSON-LD and Mozilla Readability, a headless Playwright fallback for JS-heavy sites, and a manual-paste prompt when a login wall or bot challenge blocks extraction.
- **Truthful AI tailoring**: an automatic mode that uses `gpt-6.2-sol` for the fit diagnosis and the draft and `deepseek-flash` for the rest, or one model for every step with a selectable thinking level (DeepSeek also leaves an inspectable reasoning trace). Your résumé language is never translated, and every rewrite is tied to real profile record IDs, so no invented employers, dates, metrics, or skills.
- **Guided chat**: one conversation per application, with buttons for each step and text only where it matters. The AI reads the job, compares it with your profile, asks what could prove more, drafts the résumé and applies the changes you ask for, with every version kept in the history.
- **Word and PDF**: download the editable `.docx`, inspect its extracted text, and preview or download the PDF. The layout is Normal when the résumé fits on one page and switches to Compacto automatically when it passes one page; the section order is configurable.

## Architecture at a glance

```text
Browser ── apps/web (Svelte 5, Vite) ──/api──▶ apps/api (Fastify, Postgres)
                                                 ├──▶ DeepSeek / OpenAI API
                                                 ├──▶ Job sites (SSRF-guarded scraper)
                                                 └──▶ LibreOffice Writer (optional PDF export)
                     packages/shared: Zod schemas and domain helpers used by both apps
```

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for design decisions and pipeline diagrams, and [docs/DOMAIN.md](./docs/DOMAIN.md) for entities, lifecycle, and business invariants.

## Repository layout

| Path                     | Package               | Description                                                              |
| :----------------------- | :-------------------- | :----------------------------------------------------------------------- |
| [`apps/api`](./apps/api) | `@contrate-me/api`    | Fastify backend: REST + SSE, persistence, scraper, AI, and résumé export |
| [`apps/web`](./apps/web) | `@contrate-me/web`    | Svelte 5 + Tailwind v4 frontend                                          |
| `packages/shared`        | `@contrate-me/shared` | Shared Zod schemas, types, and pure domain helpers (builds to `dist/`)   |
| `docs/`                  | n/a                   | Architecture and domain documentation                                    |
| `data/`                  | n/a                   | Generated documents and fake-mode artifacts (git-ignored)                |

Each app has its own README with details: [API](./apps/api/README.md), [Web](./apps/web/README.md).

## Getting started

### Prerequisites

- **Node.js** 22 and npm. [`mise`](https://mise.jdx.dev) is optional; `mise.toml` pins Node 22 and loads `.env`.
- **Docker** (with Docker Compose) for the local PostgreSQL server (`compose.yaml`, `postgres:18-alpine`) and the API test suite (Testcontainers).
- **LibreOffice Writer** with `soffice` on PATH for PDF export. Poppler’s `pdfinfo` is optional for the page count. Word export uses Node.js.
- A **DeepSeek API key** and an **OpenAI API key** for the automatic mode, or just one of them to use a single model.

### Setup

```bash
npm install
cp .env.example .env     # then set DEEPSEEK_API_KEY or OPENAI_API_KEY (or set it later in Configurações)
mise run db:push         # start local Postgres (compose.yaml) and push the Prisma schema
mise run dev             # shared build + shared watch + API + web
```

Without `mise`, start Postgres with `docker compose up -d --wait postgres`, push the schema with `npm run db:push -w @contrate-me/api`, and run `npm run dev`.

Optional: build the browser extension to capture job descriptions directly from authenticated tabs (LinkedIn, Gupy, Workday, Indeed, Greenhouse, Lever, Ashby):

```bash
npm run build:extension
```

See [apps/extension/README.md](./apps/extension/README.md) for Chrome and Firefox installation instructions.

Optional: install Chromium for the Playwright scraping fallback (Workday, Gupy, and similar).

```bash
npx --workspace=@contrate-me/api playwright install chromium
```

| Service | URL                                            |
| :------ | :--------------------------------------------- |
| Web app | [http://localhost:5173](http://localhost:5173) |
| API     | http://127.0.0.1:3001                          |

### Testing the chat without spending tokens

`mise run dev:fake` (which starts local Postgres via `db:up`, or `npm run dev:fake` once Postgres is running) starts a second copy of the app at [http://localhost:5273](http://localhost:5273) with canned AI answers. It has its own ports, a complete fictional profile, sample applications at every stage, a dedicated `contrate_me_fake` database on the local Postgres container (auto-created, schema pushed with `prisma db push`, and seeded idempotently), and its own artifacts in `data/fake/artifacts/`, so it can run next to the real app and never touches its data. The terminal shows the model each step would have used. The first start takes about half a minute to create the sample data. To start over (or get a newer version of that data), stop the app, drop the `contrate_me_fake` database (`docker compose exec postgres dropdb -U contrate_me --if-exists contrate_me_fake`), and delete `data/fake/artifacts/`.

In **Pedir um ajuste**, "encurte o resumo", "oculte um item" and "deixe mais impressionante" change the résumé. In **Fazer uma pergunta**, the same texts show the button that applies them, and "futebol" shows a declined topic. `/erro` fails once (so you can test the retry), `/invalido` returns a broken answer and `/lento` waits ten seconds (so you can test the stop button). A job link is still fetched from the real site; paste the text to stay offline.

### Configuration

All settings come from `.env` (see [`.env.example`](./.env.example)); the API README documents each variable. The UI is in Brazilian Portuguese (pt-BR).

## Typical workflow

1. **Meu Perfil**: fill in your Master Profile, or load the sample data to try things out.
2. **Modelo do currículo** (optional) sets the default section order.
3. **Nova candidatura**: paste a job URL or description in the chat. The AI extracts the requirements, compares them with your profile (shown in the **Vaga** tab) and asks a few questions that could prove more. Answer the ones you want in the card, or go on without answering; each answer can also become a bullet or skill for your Master Profile, but only when you click to add it.
4. The AI writes the first draft, shown live in the **Currículo** tab. Use **Deixar em 1 página** or **Pedir um ajuste** ("destaque Docker"), or click a passage in the preview to change it, ask about it or fix its text. **Fazer uma pergunta** never changes the résumé. Every change lists what changed, can be undone, and is kept in **Histórico**.
5. Export with **Gerar Word e PDF**. The panel marks them as outdated when the résumé changes afterwards.

## Scripts

Run from the repository root (every script also exists as a `mise run` task).

| Command                               | Description                                             |
| :------------------------------------ | :------------------------------------------------------ |
| `npm run dev`                         | Build shared, then watch it and run API and web         |
| `npm run dev:api` / `npm run dev:web` | Run one side only                                       |
| `npm run build`                       | Production build of shared, API, web, extension         |
| `npm run lint` / `lint:fix`           | ESLint across TypeScript, `.mjs`, and Svelte            |
| `npm run format` / `format:check`     | Prettier (with Svelte and Tailwind class sorting)       |
| `npm run typecheck`                   | `tsc` for shared, API, extension; `svelte-check`        |
| `npm run test`                        | Shared, API (requires Docker), web, and extension tests |
| `npm run check`                       | Full gate: lint, format check, typecheck, test          |

Database tasks (via `mise run`): `db:up` / `db:down` (start/stop local Postgres from `compose.yaml`), `db:push` (sync `apps/api/prisma/schema.prisma` with `prisma db push`), `db:generate` (regenerate the Prisma client), `db:studio` (Prisma Studio), and `db:psql` (`psql` shell).

Run `npm run check` before sending changes.

## Security notes

- The scraper blocks non-HTTP(S) URLs and private, loopback, and link-local destinations.
- The provider keys are never returned by the API; the settings endpoint exposes only their source and a masked value.
- `.env` and `data/` stay out of version control.

## Contributing

Conventions for humans and coding agents are in [AGENTS.md](./AGENTS.md), with package-specific notes in [apps/api/AGENTS.md](./apps/api/AGENTS.md) and [apps/web/AGENTS.md](./apps/web/AGENTS.md). Update the Zod schemas in `packages/shared` first when changing an HTTP or AI JSON contract.
