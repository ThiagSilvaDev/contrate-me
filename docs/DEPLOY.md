# Deploy

The server runs in Docker Compose from `deploy/`: Postgres, the API with LibreOffice, and a Cloudflare Tunnel. You deploy by hand, with one command on the server. The web app is on Cloudflare Pages, and is sent there from your computer, also with one command.

```text
Browser ──▶ Cloudflare Pages (web app) ──/api──▶ Cloudflare Tunnel ──▶ API ──▶ Postgres
```

People only ever open the web app's address. A small function on Pages (`apps/web/functions`) forwards `/api` to the tunnel, with the visitor's address and a secret both sides share. The API refuses requests without that secret, except the health check, so the tunnel's address cannot be used to go around Pages.

## First deploy: the server

You need a Linux server, a domain on Cloudflare and an SMTP account.

1. **Docker.** [Install Docker Engine](https://docs.docker.com/engine/install/) with the Compose plugin, and `git`.
2. **Code.** `git clone https://github.com/ThiagSilvaDev/contrate-me.git && cd contrate-me`
3. **Tunnel.** In the Cloudflare dashboard, create a tunnel. Add a public hostname to it, such as `api.<your domain>`, that points to `http://api:3001`. Copy its token. Skip the command it offers to install: Compose runs the tunnel.
4. **Settings.** Create the file, then fill it in. It has the comments you need.

   ```bash
   sudo install -d -m 700 /etc/contrate-me
   sudo install -m 600 deploy/.env.example /etc/contrate-me/env
   sudo nano /etc/contrate-me/env
   ```

5. **Deploy.** `sudo deploy/deploy.sh`

The last line it prints is the health check: `"ok":true` means the API and the database work, and `pdfExport` is about LibreOffice.

To bring the data of an existing installation, start only the database (`sudo deploy/compose.sh up -d --wait postgres`) before step 5 and restore its dump as in [Restore a backup](#restore-a-backup), without the lines about the API. If the dump is from before migrations existed, deploy with `sudo deploy/deploy.sh --adopt`. Word and PDF files are not in the dump; the app can generate them again.

## First deploy: the web app

Run these on your computer, from the repository. Wrangler, Cloudflare's command line tool, opens the browser to sign in the first time.

1. **Project.** Its name is up to you; replace `<project>` with it in every command.

   ```bash
   mise exec -- npx wrangler@4 pages project create <project> --production-branch main
   ```

2. **Settings.** Each command asks for a value: the tunnel's address, such as `https://api.<your domain>`, and then the same `API_PROXY_SECRET` the server has.

   ```bash
   mise exec -- npx wrangler@4 pages secret put API_ORIGIN --project-name <project>
   mise exec -- npx wrangler@4 pages secret put API_PROXY_SECRET --project-name <project>
   ```

3. **Send the app.**

   ```bash
   mise run build
   cd apps/web && mise exec -- npx wrangler@4 pages deploy dist --project-name <project> --branch main
   ```

4. **Address.** In the Cloudflare dashboard, open the project and add your domain under **Custom domains**. It must be the same as `APP_URL` on the server. Sign-in does not work on the project's `pages.dev` address.

Then open the app and sign in with `ADMIN_EMAIL`.

A project created this way cannot be connected to GitHub later; for automatic deploys, Cloudflare asks for a new project. The free plan allows 100,000 requests to `/api` a day, and none of the app's own files count.

## Update

On the server first, so the new web app never talks to an old API:

```bash
git pull
sudo deploy/deploy.sh
```

Then repeat step 3 of [the web app](#first-deploy-the-web-app) on your computer, from the same version.

The script on the server builds the new version while the old one runs. Then the app goes offline for a few seconds, which also stops AI replies in progress, while the script:

1. Saves the database to `/var/backups/contrate-me` (the last 10 are kept).
2. Applies pending migrations.
3. Starts the new version and waits until it is healthy.

If a step fails, the script starts the previous version again. The exception is a failure after a migration was applied: the old version may not work with the new structure, so the app stays offline, answering that the server did not respond, and the script says which backup to restore.

**These backups are on the same server.** They undo a bad update, but losing the server loses them too. Copies elsewhere are not set up yet.

## Go back

To return to the version before the last deploy, when that deploy had no migration:

```bash
sudo docker tag contrate-me-api:previous contrate-me-api:current
sudo deploy/compose.sh up -d --wait api
```

If it had one, do the first command, restore the backup made before it, and then start the API.

## Restore a backup

This **replaces the whole database**: everything written after the backup is lost.

```bash
sudo deploy/compose.sh stop api
sudo deploy/compose.sh exec -T postgres dropdb -U contrate_me --force contrate_me
sudo deploy/compose.sh exec -T postgres createdb -U contrate_me contrate_me
sudo cat /var/backups/contrate-me/<file>.dump |
  sudo deploy/compose.sh exec -T postgres pg_restore -U contrate_me -d contrate_me --exit-on-error
sudo deploy/compose.sh up -d --wait api
```

## After a failed migration

Prisma refuses to try a failed migration again until it is told that it was undone. Check that it left nothing behind, then run this and deploy the fixed version:

```bash
sudo deploy/compose.sh run --rm --no-deps -w /app/apps/api api \
  node ../../node_modules/prisma/build/index.js migrate resolve --rolled-back <migration name>
```

## Settings and secrets

`deploy/compose.yaml` takes every setting from a variable and does not care where it comes from. `deploy/compose.sh` provides them from `/etc/contrate-me/env`, or from the file in `ENV_FILE`. Without a file it uses its own environment, so a secrets manager can replace the file by running the script: `<its run command> -- deploy/deploy.sh`.

- After changing a value, run `sudo deploy/compose.sh up -d`.
- Docker keeps the values of a running container on the server's disk, readable by root, whatever provided them. A secrets manager does not change that.
- Anyone who can run Docker on the server can read them. Do not add people to the `docker` group.

## Everyday commands

```bash
sudo deploy/compose.sh ps
sudo deploy/compose.sh logs -f api
sudo deploy/compose.sh exec postgres psql -U contrate_me
```

Everything starts again by itself after the server restarts. Logs are limited to 50 MB for each service.

No port is open to the internet, so the firewall only needs to allow SSH. The API answers on `127.0.0.1:3001` for checks on the server itself.

The Node version is set in both `deploy/Dockerfile` and `mise.toml`; change them together. Résumés use Calibri, which the image replaces with Carlito, a free font with the same measurements, so page counts match.

For monitoring, follow [OBSERVABILITY.md](./OBSERVABILITY.md).
