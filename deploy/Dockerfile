# The API, its database migrations and LibreOffice, for `deploy/deploy.sh`.
# The Node version must match the one in `mise.toml`.
FROM node:22-bookworm-slim AS node

FROM ubuntu:24.04 AS base
# Prisma's migration engine needs OpenSSL.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app

FROM base AS build
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
  && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
# Installing generates the Prisma client from the schema.
COPY apps/api/package.json apps/api/prisma.config.ts apps/api/
COPY apps/api/prisma apps/api/prisma
RUN npm ci --no-audit --no-fund --workspace=@contrate-me/api --workspace=@contrate-me/shared --include-workspace-root
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build:shared \
  && npm run build --workspace=@contrate-me/api \
  && npm prune --omit=dev --ignore-scripts --no-audit --no-fund --workspace=@contrate-me/api --workspace=@contrate-me/shared

FROM base
# Résumés are written in Calibri: Carlito has the same widths, so pages break where they do in Word.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    libreoffice-writer-nogui poppler-utils fonts-crosextra-carlito fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --uid 10001 --no-create-home --home-dir /tmp app \
  && install -d -o app -g app /data
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/packages/shared/package.json packages/shared/package.json
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api apps/api
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 ARTIFACTS_DIR=/data/artifacts
USER app
VOLUME /data
EXPOSE 3001
CMD ["node", "apps/api/dist/index.js"]
