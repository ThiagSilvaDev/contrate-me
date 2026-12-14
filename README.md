# Contrate-me

A local-first, single-user workbench for tailoring résumés with AI. Give it a job posting (URL or pasted text) and it analyzes the requirements with the **DeepSeek API**, matches them against your structured **Master Profile**, walks you through an **interactive review** of every proposed edit, and exports a single-column **Word document** with an optional **PDF** from the same file.

Your data stays on your machine: profile and applications live in a local SQLite file, and the only outbound traffic is to the job site you point it at and the DeepSeek API.

## Features

- **Master Profile**: one place for personal info, summary, experiences (with tagged bullets), projects, education, categorized skills, certifications, and languages.
- **Cascading job extraction**: HTTP fetch with `schema.org/JobPosting` JSON-LD and Mozilla Readability, a headless Playwright fallback for JS-heavy sites, and a manual-paste prompt when a login wall or bot challenge blocks extraction.
- **Truthful AI tailoring**: `deepseek-flash` (fast and cheap) or `deepseek-v4-pro` (more capable), each with optional thinking that leaves an inspectable reasoning trace. Your résumé language is never translated, and every rewrite is tied to real profile record IDs, so no invented employers, dates, metrics, or skills.
- **Interactive review**: see the match score, select sections and bullets, refine AI proposals, and edit the résumé for this application.
- **Word and PDF**: download the editable `.docx`, inspect its extracted text, and preview or download the PDF. The layout supports normal and compact density and a configurable section order.

## Architecture at a glance

```text
Browser ── apps/web (Svelte 5, Vite) ──/api──▶ apps/api (Fastify, SQLite)
                                                 ├──▶ DeepSeek API
                                                 ├──▶ Job sites (SSRF-guarded scraper)
                                                 └──▶ LibreOffice Writer (optional local PDF export)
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
| `data/`                  | n/a                   | Local database and generated documents (git-ignored)                     |

Each app has its own README with details: [API](./apps/api/README.md), [Web](./apps/web/README.md).

## Getting started

### Prerequisites

- **Node.js** 22 and npm. [`mise`](https://mise.jdx.dev) is optional; `mise.toml` pins Node 22 and loads `.env`.
- **LibreOffice Writer** with `soffice` on PATH for PDF export. Poppler’s `pdfinfo` is optional for the page count. Word export uses Node.js.
- A **DeepSeek API key**.

### Setup

```bash
npm install
cp .env.example .env     # then set DEEPSEEK_API_KEY (or set it later in Configurações)
npm run dev              # shared build + API + web
```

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

### Configuration

All settings come from `.env` (see [`.env.example`](./.env.example)); the API README documents each variable. The UI is in Brazilian Portuguese (pt-BR).

## Typical workflow

1. **Meu Perfil**: fill in your Master Profile, or load the sample data to try things out.
2. **Modelo do currículo** (optional) sets the default section order.
3. **Nova Candidatura**: pick a model and paste a job URL or description. The app extracts the requirements and ATS keywords and compares them with your profile.
4. **Diagnóstico** lists each requirement as proven, partial, or missing, with the profile records that prove it. Choose what to highlight or ignore, update your profile for real gaps and reassess, then generate the proposal. Its **Perguntas** tab (_Perguntas para fortalecer o currículo_) is optional: it asks targeted questions about gaps and bullets without metrics, one at a time. You answer in your own words, the AI polishes the answer into a bullet (for a chosen experience or project) or a skill (for a chosen category), and you review it before adding it to the Master Profile. Then reassess.
5. **Revisão** shows the requirements next to the resume content: jump to the evidence, ask the **Assistente de IA** for targeted adjustments, see what each adjustment changed, and edit details in **Dados deste currículo**.
6. **Word & PDF** lets you download both formats and go back to the review for edits. PDF files already in history remain available. Regenerate a previous application to get a Word version from its saved review.

## Scripts

Run from the repository root (every script also exists as a `mise run` task).

| Command                               | Description                                       |
| :------------------------------------ | :------------------------------------------------ |
| `npm run dev`                         | Build shared, then run API and web together       |
| `npm run dev:api` / `npm run dev:web` | Run one side only                                 |
| `npm run build`                       | Production build of shared, API, and web          |
| `npm run lint` / `lint:fix`           | ESLint across TypeScript, `.mjs`, and Svelte      |
| `npm run format` / `format:check`     | Prettier (with Svelte and Tailwind class sorting) |
| `npm run typecheck`                   | `tsc` for API and shared, `svelte-check` for web  |
| `npm run test`                        | API and web tests                                 |
| `npm run check`                       | Full gate: lint, format check, typecheck, test    |

Run `npm run check` before sending changes.

## Security notes

- The scraper blocks non-HTTP(S) URLs and private, loopback, and link-local destinations.
- The DeepSeek key is never returned by the API; the settings endpoint exposes only presence, source, and a masked value.
- `.env` and `data/` stay out of version control.

## Contributing

Conventions for humans and coding agents are in [AGENTS.md](./AGENTS.md), with package-specific notes in [apps/api/AGENTS.md](./apps/api/AGENTS.md) and [apps/web/AGENTS.md](./apps/web/AGENTS.md). Update the Zod schemas in `packages/shared` first when changing an HTTP or AI JSON contract.
