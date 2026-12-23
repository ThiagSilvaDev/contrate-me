# Contrate-me

A workbench for tailoring résumés with AI. Give it a job posting (pasted text) and it analyzes the requirements with the **DeepSeek or OpenAI API**, matches them against your structured **Master Profile**, walks you through an **interactive review** of every proposed edit, and exports a single-column **Word document** with an optional **PDF** from the same file.

> **Invite-only:** several people can use one installation. An admin invites them by email, and each person sees only their own data. The app runs on Postgres and is being prepared for hosting as a service.

## Features

- **Sign-in without passwords**: Google, or a 6-digit code sent by email, for invited people only.
- **People and limits**: an admin invites and removes people, holds the provider keys, and sets a monthly AI limit in USD for each person and for the whole app.
- **Master Profile**: one place for personal info, summary, experiences (with tagged bullets), projects, education, categorized skills, certifications, and languages.
- **Paste-only job input**: you paste the text of the posting. The app never opens job links or collects content from job sites.
- **Truthful AI tailoring**: an automatic mode that uses `gpt-6.2-sol` for the fit diagnosis and the draft and `deepseek-flash` for the rest, or one model for every step with a selectable thinking level (DeepSeek also leaves an inspectable reasoning trace). Your résumé language is never translated, and every rewrite is tied to real profile record IDs, so no invented employers, dates, metrics, or skills.
- **Guided chat**: one conversation per application, with buttons for each step and text only where it matters. The AI reads the job, compares it with your profile, asks what could prove more, drafts the résumé and applies the changes you ask for, with every version kept in the history.
- **Word and PDF**: download the editable `.docx`, inspect its extracted text, and preview or download the PDF. The layout is Normal when the résumé fits on one page and switches to Compacto automatically when it passes one page; the section order is configurable.

## Architecture at a glance

```text
Browser ── apps/web (Svelte 5, Vite) ──/api──▶ apps/api (Fastify, Postgres)
                                                 ├──▶ DeepSeek / OpenAI API
                                                 ├──▶ SMTP server and Google (sign-in)
                                                 └──▶ LibreOffice Writer (optional PDF export)
                     packages/shared: Zod schemas and domain helpers used by both apps
```

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for design decisions and pipeline diagrams, and [docs/DOMAIN.md](./docs/DOMAIN.md) for entities, lifecycle, and business invariants.

## Repository layout

| Path                     | Package               | Description                                                            |
| :----------------------- | :-------------------- | :--------------------------------------------------------------------- |
| [`apps/api`](./apps/api) | `@contrate-me/api`    | Fastify backend: REST + SSE, persistence, AI, and résumé export        |
| [`apps/web`](./apps/web) | `@contrate-me/web`    | Svelte 5 + Tailwind v4 frontend                                        |
| `packages/shared`        | `@contrate-me/shared` | Shared Zod schemas, types, and pure domain helpers (builds to `dist/`) |
| `docs/`                  | n/a                   | Architecture and domain documentation                                  |
| `data/`                  | n/a                   | Generated documents and fake-mode artifacts (git-ignored)              |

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
cp .env.example .env     # then set ADMIN_EMAIL to your email, and DEEPSEEK_API_KEY or OPENAI_API_KEY
mise run db:migrate      # start local Postgres (compose.yaml) and create or update the tables
mise run dev             # shared build + shared watch + API + web
```

Without `mise`, start Postgres with `docker compose up -d --wait postgres`, create the tables with `npm run db:migrate -w @contrate-me/api`, and run `npm run dev`.

Open the web app, enter the `ADMIN_EMAIL` address and type the 6-digit code that appears in the terminal. Invite other people in **Configurações > Pessoas e limites**; the provider keys can also be set there, in **Chaves e orçamento**.

| Service | URL                                            |
| :------ | :--------------------------------------------- |
| Web app | [http://localhost:5173](http://localhost:5173) |
| API     | http://127.0.0.1:3001                          |

Open the app at `localhost`, not `127.0.0.1`: requests from any address other than `APP_URL` are refused.

### Updating a database from before login

The API refuses to start on a database that is missing migrations, and never changes one by itself. A database created with `prisma db push`, before migrations existed, needs one extra step:

1. Back it up: `docker compose exec -T postgres pg_dump -U contrate_me -Fc contrate_me > backup.dump`. Keep the file out of the repository.
2. Set `ADMIN_EMAIL` in `.env`, and check the spelling: the first start gives all the existing data to that address.
3. Run `mise run db:migrate -- --adopt`. It first compares the database with the baseline migration and stops, changing nothing, if they differ.
4. Start the app and sign in with `ADMIN_EMAIL`. Everything that was in the database belongs to that account.

Step 3 can be tried first on a restored copy, by setting `DATABASE_URL` to it. If a migration fails, it leaves the data as it was; [the API README](./apps/api/README.md#migrations) says how to run it again.

### Testing the chat without spending tokens

`mise run dev:fake` (which starts local Postgres via `db:up`, or `npm run dev:fake` once Postgres is running) starts a second copy of the app at [http://localhost:5273](http://localhost:5273) with canned AI answers. It has its own ports, a complete fictional profile, sample applications at every stage, a dedicated `contrate_me_fake` database on the local Postgres container (created, migrated and filled with samples automatically), and its own artifacts in `data/fake/artifacts/`, so it can run next to the real app and never touches its data. Sign in as `admin@example.com` (admin, with the samples) or `ana@example.com` (member, empty); the code appears in the terminal, and neither Google nor an email server is needed. The terminal also shows the model each step would have used. The first start takes about half a minute to create the sample data. To start over (or get a newer version of that data), stop the app, drop the `contrate_me_fake` database (`docker compose exec postgres dropdb -U contrate_me --if-exists contrate_me_fake`), and delete `data/fake/artifacts/`.

In **Pedir um ajuste**, "encurte o resumo", "oculte um item" and "deixe mais impressionante" change the résumé. In **Fazer uma pergunta**, the same texts show the button that applies them, and "futebol" shows a declined topic. `/erro` fails once (so you can test the retry), `/invalido` returns a broken answer and `/lento` waits ten seconds (so you can test the stop button).

### Configuration

All settings come from `.env` (see [`.env.example`](./.env.example)); the API README documents each variable. The UI is in Brazilian Portuguese (pt-BR).

### Running in production

To run it on a server with Docker, follow [docs/DEPLOY.md](./docs/DEPLOY.md). Without Docker:

`npm run build`, `npm run db:migrate -w @contrate-me/api`, then `npm start -w @contrate-me/api`. Serve `apps/web/dist` and forward `/api` to the API from the same HTTPS address, with a reverse proxy that answers `index.html` for unknown paths.

The API does not start without `AUTH_SECRET`, `SMTP_URL`, `EMAIL_FROM` and an HTTPS `APP_URL`. Set `TRUSTED_PROXIES` to the proxy's address (or share `API_PROXY_SECRET` with it, as the Docker setup does), or every client will share the proxy's sign-in rate limit. Run one API process: chat turns and locks live in its memory.

To monitor it with Grafana Cloud (logs, metrics, browser errors and alerts), follow [docs/OBSERVABILITY.md](./docs/OBSERVABILITY.md).

To offer Google sign-in, create an OAuth client of type **Web application** in the [Google Cloud console](https://console.cloud.google.com/auth/clients) with `<APP_URL>/api/auth/callback/google` as an authorized redirect URI, and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

## Typical workflow

1. **Meu Perfil**: fill in your Master Profile. A new account starts empty.
2. **Modelo do currículo** (optional) sets the default section order.
3. **Nova candidatura**: paste the job description in the chat. The AI extracts the requirements, compares them with your profile (shown in the **Vaga** tab) and asks a few questions that could prove more. Answer the ones you want in the card, or go on without answering; each answer can also become a bullet or skill for your Master Profile, but only when you click to add it.
4. The AI writes the first draft, shown live in the **Currículo** tab. Use **Deixar em 1 página** or **Pedir um ajuste** ("destaque Docker"), or click a passage in the preview to change it, ask about it or fix its text. **Fazer uma pergunta** never changes the résumé. Every change lists what changed, can be undone, and is kept in **Histórico**.
5. Export with **Gerar Word e PDF**. The panel marks them as outdated when the résumé changes afterwards.

## Scripts

Run from the repository root (every script also exists as a `mise run` task).

| Command                               | Description                                       |
| :------------------------------------ | :------------------------------------------------ |
| `npm run dev`                         | Build shared, then watch it and run API and web   |
| `npm run dev:api` / `npm run dev:web` | Run one side only                                 |
| `npm run build`                       | Production build of shared, API, web              |
| `npm run lint` / `lint:fix`           | ESLint across TypeScript, `.mjs`, and Svelte      |
| `npm run format` / `format:check`     | Prettier (with Svelte and Tailwind class sorting) |
| `npm run typecheck`                   | `tsc` for shared, API; `svelte-check`             |
| `npm run test`                        | Shared, API (requires Docker), and web tests      |
| `npm run check`                       | Full gate: lint, format check, typecheck, test    |

Database tasks (via `mise run`): `db:up` / `db:down` (start/stop local Postgres from `compose.yaml`), `db:migrate` (apply pending migrations), `db:migration -- --name <change>` (write a new migration from the changes in `apps/api/prisma/schema.prisma`), `db:generate` (regenerate the Prisma client), `db:studio` (Prisma Studio), and `db:psql` (`psql` shell).

Run `npm run check` before sending changes.

## Security notes

- The API never fetches third-party pages; a bare link sent as a job is rejected with a request to paste the text.
- Every API route requires a session, except health and sign-in. Another person's record answers 404, as if it did not exist.
- Only invited emails can sign in, with either method. Removing someone ends their sessions at once and keeps their data.
- The provider keys are never returned by the API; admins see only their source and a masked value, and other people only whether each one is set.
- `.env` and `data/` stay out of version control.

## Contributing

Conventions for humans and coding agents are in [AGENTS.md](./AGENTS.md), with package-specific notes in [apps/api/AGENTS.md](./apps/api/AGENTS.md) and [apps/web/AGENTS.md](./apps/web/AGENTS.md). Update the Zod schemas in `packages/shared` first when changing an HTTP or AI JSON contract.
