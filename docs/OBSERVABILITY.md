# Observability

Production logs, metrics and browser errors go to one [Grafana Cloud](https://grafana.com/pricing/) stack, on its free plan. Grafana also checks the site from outside and sends the alerts. The app works the same without any of this.

```text
Browser ── uncaught errors ─────────────────────────▶ Frontend Observability ┐
API ── stdout ──▶ Alloy ── selected log fields ─────▶ Loki                   ├─▶ dashboard,
Server, Postgres ──▶ Alloy ── selected metrics ─────▶ Prometheus             │   alerts by email
Grafana's own locations ── GET /api/health ─────────▶ Synthetic Monitoring   ┘
```

AI usage and cost are not repeated here: they are in **Configurações > Uso de IA**, from `ai_calls`.

## What never leaves the server

Résumés, profiles, job texts, chat messages, emails and sign-in codes. Two separate steps keep them out of the logs:

1. **The API does not write them** (`apps/api/src/logging.ts`). A request is logged by its route pattern, never its address. An error is logged by type, code and stack positions, **never its message**, because Prisma, V8 and the AI providers quote data in theirs.
2. **Alloy rebuilds each line** from the fields listed in `deploy/observability/config.alloy`. A new field stays on the server until it is added there. Lines that are not log entries are replaced with a notice.

In the browser, `apps/web/src/lib/error-reporting/private-report.ts` rebuilds each report the same way: error type, a fixed text in place of the message, positions in the app's own files, route pattern, browser name and a random ID per tab. The browser contacts Grafana directly, so Grafana's servers see its IP address; Grafana [says it does not store it](https://grafana.com/docs/grafana-cloud/observe-and-act/monitor-applications/frontend-observability/settings-and-policies/data-privacy.md). Location tracking is off.

When adding a log line, put only IDs, codes, counts and fixed text in it.

## Alerts

Defined in `deploy/observability/alerts.mjs`, sent by email, and repeated every 12 hours while they last.

| Alert                     | Fires when                                                           |
| :------------------------ | :------------------------------------------------------------------- |
| Site fora do ar           | No location got a 2xx from `/api/health` for about 4 minutes         |
| Banco de dados fora do ar | Postgres is down, or the server sent no metrics, for 3 minutes       |
| Disco quase cheio         | Less than 15% of the server's disk is free for 10 minutes            |
| Erros na API              | The API logged an unexpected error in the last 5 minutes             |
| Chamadas de IA falhando   | Two or more AI calls failed in 15 minutes (balance, key or provider) |

`/api/health` answers 503 while the database does not respond. A missing PDF converter does not change the status, because the app still works without it.

## Setup

1. **Stack.** Create a Grafana Cloud account and choose the region when creating the stack.
2. **Settings.** Copy `deploy/observability/.env.example` to `deploy/observability/.env`. On grafana.com, open the stack's details: Loki and Prometheus each show a URL and a user number. Create an access policy token with only `logs:write` and `metrics:write`.
3. **Postgres user.** Create it with a password of your own (letters and numbers only), and put the password in `POSTGRES_MONITOR_URL`:

   ```bash
   sudo deploy/compose.sh exec -T postgres psql -U contrate_me -d contrate_me \
     -v password="'a-long-password'" < deploy/observability/postgres-monitor.sql
   ```

4. **API container.** Nothing to do with the server from [DEPLOY.md](./DEPLOY.md). In another setup, give the container the label `contrate-me.logs=api`, and set `APP_NETWORK` to the Docker network Postgres is on.
5. **Alloy.** Start it from the repository root:

   ```bash
   docker compose --env-file deploy/observability/.env -f deploy/observability/compose.yaml up -d
   ```

6. **Uptime check.** In Grafana, under **Testing & synthetics > Synthetics**, add an HTTP check with the job name `contrate-me` (the alert looks for it), the target `https://<your domain>/api/health`, every 60 seconds, from **two** locations. That is about 86,000 checks a month; a third location would pass the free 100,000.
7. **Dashboard and alerts.** Create a service account token with the Admin role, set the last three values of `.env`, and run:

   ```bash
   node --env-file=deploy/observability/.env deploy/observability/apply.mjs
   ```

   Run it again after changing `alerts.mjs` or `dashboard.mjs`: it replaces what is there. Delete the token when done. The "Site fora do ar" alert fires until step 6 is done.

8. **Browser errors.** Under **Observability > Frontend**, create an app that allows only the site's address, and set its collector URL as `VITE_FARO_URL` when building the web app (in Cloudflare Pages, an environment variable). The URL is public by design. Without it, the reporting code is not even downloaded.

## Known limits

- The free plan keeps 14 days of data and allows 3 users.
- Error messages are lost, not only withheld from Grafana. The type, code and stack say where to look.
- Browser stack positions refer to the built files. Uploading source maps to Grafana would make them readable.
- Alloy reads the Docker socket, which gives it full access to the server. It opens no port, and its image version is pinned.
- There are no traces: with one API and one database, request and AI call durations answer the same questions.
