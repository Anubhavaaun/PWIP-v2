# =============================================================================
# PWIP — API (NestJS) Dockerfile
# =============================================================================
# Multi-stage build for the `@pwip/api` application. Build context is the
# repository root (see docker-compose.yml `build.context: ..`), so this file
# can resolve the full Nx workspace, pnpm workspace files, and Prisma schema.
#
# FOUNDATION ONLY — this Dockerfile builds the generated NestJS scaffold.
# It will evolve as the application grows (e.g. Prisma client generation
# baked into the build stage once the schema is populated).
# =============================================================================

# ---- Base ------------------------------------------------------------------
FROM node:24-alpine AS base
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@latest --activate

# ---- Dependencies -----------------------------------------------------------
FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/package.json
RUN pnpm install --frozen-lockfile

# ---- Build -------------------------------------------------------------------
FROM deps AS build
COPY . .
RUN npx nx build @pwip/api --configuration=production

# ---- Runtime -----------------------------------------------------------------
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /workspace/dist/apps/api ./
COPY --from=build /workspace/node_modules ./node_modules

EXPOSE 3000
CMD ["node", "main.js"]
