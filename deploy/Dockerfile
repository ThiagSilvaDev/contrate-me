# syntax=docker/dockerfile:1
# The two images of the production server, built from the repository root:
#   docker build -f deploy/Dockerfile --target api .
#   docker build -f deploy/Dockerfile --target web .

FROM node:22-trixie-slim AS packages
WORKDIR /app
# Prisma downloads the engine that fits the OpenSSL it finds.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/prisma.config.ts apps/api/
COPY apps/api/prisma apps/api/prisma
COPY apps/web/package.json apps/web/
COPY apps/landing/package.json apps/landing/

FROM packages AS build
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build:shared

FROM build AS api-build
RUN npm run build -w @vitfolio/api

FROM build AS web-build
# Where browsers send error reports (docs/OBSERVABILITY.md). Empty sends nothing.
ARG VITE_FARO_URL
RUN npm run build -w @vitfolio/web

FROM build AS landing-build
RUN npm run build -w @vitfolio/landing

FROM packages AS api-packages
# Of all the install scripts, only Prisma's matters: it downloads the engine for migrations.
RUN npm ci --no-audit --no-fund --ignore-scripts --omit=dev --omit=optional --omit=peer \
    -w @vitfolio/api -w @vitfolio/shared \
  && npm rebuild @prisma/engines

FROM node:22-trixie-slim AS api
LABEL org.opencontainers.image.source=https://github.com/ThiagSilvaDev/vitfolio
# LibreOffice makes the PDFs and pdfinfo counts their pages. Carlito has the same widths as
# Calibri, the font of the résumés, so lines and pages break where they do in Word.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates openssl \
    libreoffice-writer-nogui poppler-utils \
    fonts-crosextra-carlito fonts-dejavu-core fonts-liberation \
  && rm -rf /var/lib/apt/lists/* \
  && install -d -o node -g node /data
WORKDIR /app
COPY --from=api-packages /app ./
COPY --from=api-build /app/packages/shared/dist packages/shared/dist
COPY --from=api-build /app/apps/api/dist apps/api/dist
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 ARTIFACTS_DIR=/data/artifacts CHECKPOINT_DISABLE=1
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=1s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3001/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# With source maps, the positions in the logs are the ones of the TypeScript files.
CMD ["node", "--enable-source-maps", "apps/api/dist/index.js"]

FROM caddy:2-alpine AS web
LABEL org.opencontainers.image.source=https://github.com/ThiagSilvaDev/vitfolio
ARG VITE_FARO_URL
# The page's security policy allows this address.
ENV FARO_URL=$VITE_FARO_URL
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /app/apps/web/dist /srv
COPY --from=landing-build /app/apps/landing/dist /srv/landing
