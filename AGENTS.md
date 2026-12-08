# Contrate-me agent guide

Contrate-me is a local-first, single-user workbench for tailoring résumés with AI and interactive review. See [the architecture document](docs/ARCHITECTURE.md) for design decisions and pipeline diagrams.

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

Run commands from the repository root. `mise.toml` selects Node 24 and loads `.env`.

```bash
mise run install      # Install workspace dependencies
mise run dev          # Build shared and start both development servers
mise run build        # Build all workspaces
mise run check        # Run lint, formatting, type checks, and tests
```

Run `mise run check` or `npm run check` as fallback before finishing. If the full gate cannot run, run the relevant checks plus lint and formatting, and report the blocker. For direct API or web type checks and tests, run `npm run build:shared` first if the shared build is missing or its sources changed.
