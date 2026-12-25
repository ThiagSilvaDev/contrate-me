# Vitfolio agent guide

Vitfolio is a workbench for tailoring résumés with AI and interactive review (invite-only and multi-user, moving toward a hosted SaaS model). See [the architecture document](docs/ARCHITECTURE.md) for design decisions and pipeline diagrams, and [the domain model](docs/DOMAIN.md) for vocabulary, the application lifecycle, and business invariants. Read the domain model before changing business rules or naming a new concept.

## Workspace map

- [API](apps/api/AGENTS.md) (`@vitfolio/api`) owns HTTP endpoints, persistence, and backend workflows.
- [Web](apps/web/AGENTS.md) (`@vitfolio/web`) owns the application UI.
- [Landing page](apps/landing/README.md) (`@vitfolio/landing`) is the static page visitors see before they sign in.
- `packages/shared` (`@vitfolio/shared`) owns Zod schemas, shared types, and pure domain helpers. It builds to `dist/`.
- `deploy/` holds the production images, Compose file and scripts, and `.github/workflows/` runs the checks and the deploy ([DEPLOYMENT.md](docs/DEPLOYMENT.md)). Workflow logs are public: never print a secret or what the server says.

## Shared conventions

- Write all documentation (`README.md`, `docs/`, `AGENTS.md`, and code comments) in English. Keep user-facing application UI copy in Brazilian Portuguese (pt-BR).
- Update `packages/shared/src/schemas/` first when changing HTTP or AI JSON contracts. Update the API and web consumers that use the affected contracts.
- Use strict TypeScript and explicit `.js` extensions in relative imports of TypeScript modules.
- Everything a person stores belongs to them alone. New data needs an owner, and a new route that takes an ID needs a case in the API isolation test (see the API guide).
- Do not add scraping: never fetch, crawl, or capture content from job sites or other third-party pages (legal requirement). Job text is pasted by the user.
- Keep `.env` and `data/` out of version control. `data/` contains generated Word and PDF artifacts.

## Development and verification

Run commands from the repository root. `mise.toml` selects Node 22 and loads `.env`.

Always run `node`, `npm`, and `npx` through `mise run <task>` or `mise exec -- <command>` (for example, `mise exec -- npm run build:shared`). Never assume Node is on `PATH`: agent and script shells often do not load the user's shell profile. If `mise` itself is not on `PATH`, call it by its absolute path (for example, `~/.local/bin/mise`).

```bash
mise run install      # Install workspace dependencies
mise run dev          # Build shared, watch it, and start both development servers
mise run dev:fake     # Same app with a fake AI and its own database (no tokens spent)
mise run db:migrate   # Apply pending database migrations
mise run build        # Build all workspaces
mise run check        # Run lint, formatting, type checks, and tests
```

Run `mise run check` before finishing (`mise exec -- npm run check` is equivalent). It needs Docker running, because the API tests start PostgreSQL through Testcontainers. If the full gate cannot run, run the relevant checks plus lint and formatting, and report the blocker. For direct API or web type checks and tests, run `mise exec -- npm run build:shared` first if the shared build is missing or its sources changed.

## Git workflow

- `main` is the only long-lived branch. Keep its history linear: a short-lived branch is fine, but fast-forward `main` to it (no merge commit) and delete it afterwards.
- Commit and push only when the user asks.
- Use Conventional Commits: `feat`, `fix`, `refactor`, `test`, `docs`, `style`, or `chore`, with a scope when the change belongs to one area (`api`, `web`, `landing`, `shared`, `ai`, `agents`). Mark breaking changes with `!` (for example, `refactor!: remove job scraping`).

## Context and token efficiency

- **Concise command and test output:** Run build and test commands with quiet flags (`-q`, `--silent`, `--reporter=dot`), or redirect output to a log file and print only failures (for example, `mise run check > /tmp/gate.log 2>&1 && echo PASS || { tail -n 40 /tmp/gate.log; false; }`). Keep the failing exit code: never mask it with `|| true` or a trailing command that succeeds. Inspect diffs and code in layers (`git diff --stat`, `rg -n`) before reading full files.
- **Subagent delegation for noisy logs:** Send heavy log investigations and exploratory test runs to a subagent on a smaller, faster model. Keep noisy output isolated in the subagent context so only the final diagnosis returns to the main context.
