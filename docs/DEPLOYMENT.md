# Deployment

The whole app runs on one server with Docker Compose; 2 vCPUs and 8 GB of memory are enough. GitHub Actions tests a commit, builds its images and starts them on the server over SSH. GitHub's secrets are where the settings live: each deploy writes them to the server again.

```text
GitHub Actions ── images ─────────────────────▶ GitHub's registry (ghcr.io)
       │                                                    │
       └── settings, compose.yaml, deploy.sh (SSH) ──▶ server ◀┘

Browser ── HTTPS ──▶ web (Caddy: certificate, landing page, web app) ── /api ──▶ api ──▶ postgres
                                                                                           ▲
                                                                      backup (one a day) ──┤
                                                 alloy (optional) ──▶ Grafana Cloud        ┘
```

Only `web` is reachable from outside. At `/` it shows the landing page to visitors and the app to whoever has a session; `/landing/` always shows the page. The files are in `deploy/`: `Dockerfile`, `Caddyfile`, `compose.yaml`, `backup.sh`, and `deploy.sh`, which runs on the server.

## First time

### 1. Server

Create the VPS with an Ubuntu 24.04 template that includes Docker, and add your own SSH key. Then create the account the deploys use, with a key of its own. On your computer:

```bash
ssh-keygen -t ed25519 -N '' -C vitfolio-deploy -f ~/.ssh/vitfolio-deploy
ssh root@SERVER_IP 'adduser --disabled-password --gecos "" deploy && usermod -aG docker deploy &&
  install -d -m 700 -o deploy -g deploy /home/deploy/.ssh &&
  install -m 600 -o deploy -g deploy /dev/stdin /home/deploy/.ssh/authorized_keys' < ~/.ssh/vitfolio-deploy.pub
printf 'Host vitfolio\n  HostName SERVER_IP\n  User deploy\n  IdentityFile ~/.ssh/vitfolio-deploy\n' >> ~/.ssh/config
ssh vitfolio docker version
```

Whoever controls Docker controls the server, so treat this key like root's.

Once your own key works for `root`, refuse passwords:

```bash
ssh root@SERVER_IP 'printf "PasswordAuthentication no\nPermitRootLogin prohibit-password\n" \
  > /etc/ssh/sshd_config.d/00-keys-only.conf && systemctl restart ssh'
```

In the provider's own firewall (Hostinger: the VPS page in hPanel), allow only TCP 22, 80 and 443. Do not rely on `ufw`: ports published by Docker go around it.

### 2. Domain

Create an **A** record from the app's address to the server's IPv4 address. Leave out **AAAA**: Docker hides who connects over IPv6, and everyone there would share one sign-in limit. For the same reason, do not put a proxy such as Cloudflare's orange cloud in front. The HTTPS certificate is issued and renewed by itself.

### 3. Secrets

In the repository's **Settings > Environments**, create `production`, allow only the `main` branch to use it, and add these secrets to it:

| Secret                                        | Value                                                                                                             |
| :-------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| `VPS_HOST`                                    | The server's IPv4 address                                                                                         |
| `VPS_USER`                                    | `deploy`                                                                                                          |
| `VPS_SSH_KEY`                                 | The private key from step 1                                                                                       |
| `VPS_KNOWN_HOSTS`                             | What `ssh-keyscan -t ed25519 SERVER_IP` prints, with the same address as `VPS_HOST`                               |
| `APP_URL`                                     | `https://` and the domain, with nothing after it                                                                  |
| `ADMIN_EMAIL`                                 | Your email: the first admin, who always keeps access                                                              |
| `AUTH_SECRET`                                 | `openssl rand -base64 32`. Changing it signs everyone out                                                         |
| `POSTGRES_PASSWORD`                           | `openssl rand -hex 32`. Used when the database is created: do not change it afterwards                            |
| `SMTP_URL`                                    | `smtps://user:password@smtp.example.com:465`, with special characters of the password encoded (`@` becomes `%40`) |
| `EMAIL_FROM`                                  | `Vitfolio <login@example.com>`, an address that server may send from                                              |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`    | Optional: [Google sign-in](../README.md#running-in-production)                                                    |
| `DEEPSEEK_API_KEY`, `OPENAI_API_KEY`          | Set both for automatic mode, or one of them to use a single model                                                 |
| `GRAFANA_LOGS_URL`, `GRAFANA_LOGS_USER`       | Optional, and the next three with them: [monitoring](./OBSERVABILITY.md#setup)                                    |
| `GRAFANA_METRICS_URL`, `GRAFANA_METRICS_USER` |                                                                                                                   |
| `GRAFANA_WRITE_TOKEN`                         |                                                                                                                   |

With [`gh`](https://cli.github.com), from the repository:

```bash
gh secret set VPS_SSH_KEY --env production < ~/.ssh/vitfolio-deploy
ssh-keyscan -t ed25519 SERVER_IP | gh secret set VPS_KNOWN_HOSTS --env production
openssl rand -base64 32 | gh secret set AUTH_SECRET --env production
openssl rand -hex 32 | gh secret set POSTGRES_PASSWORD --env production
gh secret set APP_URL --env production   # asks for the value; the same for the others
```

GitHub never shows a secret again.

### 4. Before inviting anyone

1. Run the first deploy (below) and sign in with `ADMIN_EMAIL`.
2. In **Administração**, set the app's monthly AI budget and the default limit of each person. **There is no limit until you do.** Set a spending limit at DeepSeek and OpenAI too: theirs holds even if this app has a bug.
3. To bring your profile from your computer, use **Exportar perfil** there and import the file here.
4. Set up the [monitoring](./OBSERVABILITY.md#setup) and copy the [backups](#backups) somewhere else.

Whoever asks for an invite on the landing page appears in **Administração**. The app sends no email about it.

## Deploying

**Actions > Deploy > Run workflow.** It runs the tests and builds the images, then, on the server:

1. saves a backup of the database;
2. applies the pending migrations, while the current version still answers;
3. starts the new version. The site is away for a few seconds. Answers being written are interrupted, and the chat offers to send the message again;
4. returns to the previous version if the new one does not start.

The workflow's log is public, so it shows only the name of each step and why the API refused to start. The rest is on the server, in `vitfolio/deploy.log`.

**To go back**, open the run of the version you want and choose **Re-run all jobs** (GitHub allows it for 30 days). Migrations are not undone, so each one must also suit the version before it: add columns in one release and remove the old ones in a later one.

**To deploy each push to `main`** instead of by hand, add `push: { branches: [main] }` under `on:` in `.github/workflows/deploy.yml`.

**A new setting** has to be added to `deploy/compose.yaml`, `deploy/write-env.sh` and `.github/workflows/deploy.yml`.

## Backups

The `backup` service saves the database once a day in `vitfolio/backups/`, and each deploy saves one before touching it. They are kept for 14 days, which is also how long the data of someone deleted from the app survives there. Word and PDF files are left out: the app can generate them again.

They are on the same disk as the database, so losing the server loses both. Copy them to another place, encrypted, because they hold everyone's personal data:

```bash
rsync -a vitfolio:vitfolio/backups/ ~/vitfolio-backups/
```

To put one back:

```bash
ssh vitfolio
cd vitfolio/current
docker compose stop api
docker compose run --rm backup restore daily-20261224-030000.dump
docker compose run --rm api node apps/api/dist/db/migrate.js   # if it is older than the last deploy
docker compose start api
```

The database from before is kept under another name, which the command prints. When you no longer need it: `docker compose exec postgres dropdb -U vitfolio NAME`.

## On the server

```bash
ssh vitfolio
cd vitfolio/current
docker compose ps                                  # what is running
docker compose logs --tail 100 api
docker compose exec postgres psql -U vitfolio   # the database
```

If a migration fails, the current version keeps running and `vitfolio/deploy.log` says why. Prisma then refuses every later deploy until the failure is marked as solved: `docker compose run --rm -w /app/apps/api api node /app/node_modules/prisma/build/index.js migrate resolve --rolled-back MIGRATION_NAME`.

`docker compose down --volumes` deletes the database, the generated files and the certificate. There is no reason to run it here.
