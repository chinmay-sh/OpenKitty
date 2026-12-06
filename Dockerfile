# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Build stage: install the whole pnpm workspace, compile the server and export
# the web client.
# ---------------------------------------------------------------------------
# The build output is plain JavaScript, so it runs natively even when the image targets another CPU.
FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build

# Same version as package.json "packageManager".
RUN npm install -g pnpm@11.19.0

WORKDIR /app

# Workspace manifests first so the dependency layer caches independently of
# source edits. pnpm needs every workspace project's package.json (plus the
# patch referenced by pnpm-workspace.yaml) to validate the lockfile.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY patches/ patches/
COPY apps/mobile/package.json apps/mobile/package.json
COPY apps/worker/package.json apps/worker/package.json

# Full workspace install (API + mobile + worker deps plus dev tooling).
# pnpm 11 only runs dependency lifecycle scripts approved in pnpm-workspace.yaml
# (allowBuilds), so Playwright's browser download is skipped here; the browser
# worker image ships its own matching Chromium.
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# Sources. node_modules are excluded by .dockerignore, so the installed
# dependencies from the layer above survive this copy.
COPY . .

RUN pnpm build:server && pnpm build:web

# ---------------------------------------------------------------------------
# Runtime stage: production dependencies for the API only.
#
# The server is the root workspace project ("openkitty"), so a filtered
# `pnpm install --prod --frozen-lockfile` installs exactly its runtime
# dependencies. apps/mobile (bundled into static web output) and apps/worker
# (separate Playwright image) contribute nothing at runtime, and packages/*
# have no package.json: they are compiled into dist/ by tsconfig.build.json.
# ---------------------------------------------------------------------------
FROM node:24-bookworm-slim AS runtime

# Docker CLI for the optional Linux computer (compose profile "computer"); unused otherwise.
COPY --from=docker:27-cli /usr/local/bin/docker /usr/local/bin/docker

# Bitwarden CLI: used only when BW_CLIENTID, BW_CLIENTSECRET and BW_PASSWORD are set.
RUN npm install -g pnpm@11.19.0 @bitwarden/cli@2026.11.1 \
    && groupadd --gid 10001 openkitty \
    && useradd --uid 10001 --gid openkitty --create-home --shell /usr/sbin/nologin openkitty \
    && mkdir /data \
    && chown openkitty:openkitty /data

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY patches/ patches/
COPY apps/mobile/package.json apps/mobile/package.json
COPY apps/worker/package.json apps/worker/package.json

RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm --filter openkitty install --frozen-lockfile --prod \
    && npm uninstall -g pnpm

# Compiled API + packages, and the exported web client served by the API.
COPY --from=build /app/dist ./dist
COPY --from=build /app/apps/mobile/dist/web ./web

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    DATA_DIR=/data \
    WEB_DIR=/app/web

USER openkitty
VOLUME /data
EXPOSE 8787

# GET /api/health returns 200 {"ok":true} once the API accepts requests.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "dist/apps/server/src/index.js"]
