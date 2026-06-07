# =============================================================================
# PWIP — Web (React + Vite) Dockerfile
# =============================================================================
# Multi-stage build for the `@pwip/web` application. Build context is the
# repository root (see docker-compose.yml `build.context: ..`).
#
# FOUNDATION ONLY — produces a static production build served via Nginx.
# =============================================================================

# ---- Base ------------------------------------------------------------------
FROM node:24-alpine AS base
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@latest --activate

# ---- Dependencies -----------------------------------------------------------
FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile

# ---- Build -------------------------------------------------------------------
FROM deps AS build
COPY . .
RUN npx nx build @pwip/web --configuration=production

# ---- Runtime (static hosting via Nginx) -------------------------------------
FROM nginx:1.27-alpine AS runtime
COPY --from=build /workspace/dist/apps/web /usr/share/nginx/html
COPY docker/nginx/web.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
