# Contrate-me agent guide

Contrate-me is a workbench for tailoring résumés with AI and interactive review (currently a single-user deployment, transitioning toward a hosted SaaS model). See [the architecture document](docs/ARCHITECTURE.md) for design decisions and pipeline diagrams.

## Workspace map

- [API](apps/api/AGENTS.md) (`@contrate-me/api`) owns HTTP endpoints, persistence, and backend workflows.
- [Web](apps/web/AGENTS.md) (`@contrate-me/web`) owns the application UI.
- [Extension](apps/extension/README.md) (`@contrate-me/extension`) is the Manifest V3 browser extension for capturing job postings directly from browser tabs.
- `packages/shared` (`@contrate-me/shared`) owns Zod schemas, shared types, and pure domain helpers. It builds to `dist/`.

## Shared conventions

- Write all documentation (`README.md`, `docs/`, `AGENTS.md`, and code comments) in English. Keep user-facing application UI copy in Brazilian Portuguese (pt-BR).
- Update `packages/shared/src/schemas/` first when changing HTTP or AI JSON contracts. Update the API and web consumers that use the affected contracts.
- Use strict TypeScript and explicit `.js` extensions in relative imports of TypeScript modules.
- Keep `.env` and `data/` out of version control. `data/` contains the local database and generated Word and PDF artifacts.

## Development and verification

Run commands from the repository root. `mise.toml` selects Node 22 and loads `.env`.

Always run `node`, `npm`, and `npx` through `mise run <task>` or `mise exec -- <command>` (for example, `mise exec -- npm run build:shared`). Never assume Node is on `PATH`: agent and script shells often do not load the user's shell profile. If `mise` itself is not on `PATH`, call it by its absolute path (for example, `~/.local/bin/mise`).

```bash
mise run install      # Install workspace dependencies
mise run dev          # Build shared, watch it, and start both development servers
mise run dev:fake     # Same app with a fake AI and its own database (no tokens spent)
mise run build        # Build all workspaces
mise run check        # Run lint, formatting, type checks, and tests
```

Run `mise run check` before finishing (`mise exec -- npm run check` is equivalent). If the full gate cannot run, run the relevant checks plus lint and formatting, and report the blocker. For direct API or web type checks and tests, run `mise exec -- npm run build:shared` first if the shared build is missing or its sources changed.

## Context and token efficiency

- **Concise command and test output:** Run build and test commands with quiet flags (`-q`, `--silent`, `--reporter=dot`), or redirect output to a log file and print only failures (for example, `mise run check > /tmp/gate.log 2>&1 && echo PASS || tail -n 40 /tmp/gate.log`). Never use `|| true` to mask failures. Inspect diffs and code in layers (`git diff --stat`, `rg -n`) before reading full files.
- **Subagent delegation for noisy logs:** Send heavy log investigations and exploratory test runs to a subagent on a smaller, faster model (`flash` or `flash_lite`). Keep noisy output isolated in the subagent context so only the final diagnosis returns to the main context.
