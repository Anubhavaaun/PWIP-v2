# PWIP — Deployment Guide

---

## Prerequisites

| Tool | Version |
|------|---------|
| Node.js | 24.x |
| pnpm | latest (`corepack enable`) |
| Docker + Docker Compose | 24+ / v2 |
| PostgreSQL | 16 (via Docker or managed) |

---

## Local Development (recommended)

### 1. Clone and install

```bash
git clone <repo>
cd PWIP-v2
corepack enable
pnpm install
```

### 2. Start backing services

```bash
docker compose -f docker/docker-compose.yml up -d postgres redis
```

This starts:
- PostgreSQL 16 on port `5432` (user: `pwip`, password: `pwip`, db: `pwip`)
- Redis 7 on port `6379`

### 3. Configure environment

```bash
cp .env.example .env
# Edit .env — at minimum set JWT_SECRET to a random string
```

Required variables:

| Variable | Default | Notes |
|----------|---------|-------|
| `DATABASE_URL` | `postgresql://pwip:pwip@localhost:5432/pwip?schema=public` | Full Prisma connection string |
| `JWT_SECRET` | `pwip-dev-secret-change-me` | **Must be overridden in production** |
| `JWT_EXPIRES_IN` | `8h` | Token lifetime |
| `PORT` | `3000` | API listen port |
| `REDIS_URL` | `redis://localhost:6379` | Not yet consumed by the API (infrastructure placeholder) |
| `API_PORT` | `3000` | Used in compose only |
| `WEB_PORT` | `4200` | Used in compose only |

### 4. Prepare the database

```bash
pnpm prisma:generate          # Generate Prisma client
pnpm prisma:migrate:dev       # Apply all migrations
pnpm prisma:seed              # Seed roles, permissions, feature flags, dev admin user
```

### 5. Run the platform

```bash
# In two terminals (or use a process manager):
npx nx serve api              # API on :3000
npx nx serve web              # Web on :4200 (proxies /api/* → :3000)
```

Navigate to `http://localhost:4200`. Log in as `admin` / `admin123` (seeded dev user).

---

## Production Build

### Build both apps

```bash
npx nx build @pwip/api --configuration=production
npx nx build @pwip/web --configuration=production
```

Outputs:
- API → `dist/apps/api/main.js` (webpack bundle)
- Web → `dist/apps/web/` (Vite static build)

### Run API in production

```bash
NODE_ENV=production \
  DATABASE_URL="..." \
  JWT_SECRET="<strong-random-secret>" \
  JWT_EXPIRES_IN="8h" \
  PORT=3000 \
  node dist/apps/api/main.js
```

**Note:** Prisma migrations (`prisma migrate deploy`) must be applied before starting the API. The Prisma client is bundled into `dist/apps/api/`.

---

## Docker Deployment

### Build images

```bash
# From repo root
docker build -f docker/api.Dockerfile -t pwip-api:latest .
docker build -f docker/web.Dockerfile -t pwip-web:latest .
```

### Full stack via Docker Compose

Uncomment the `api:` and `web:` services in `docker/docker-compose.yml`, then:

```bash
docker compose -f docker/docker-compose.yml up -d
```

This starts PostgreSQL, Redis, the API (port 3000), and the web server (port 80/4200).

### Environment variables in Docker

Pass via `.env` file (the compose file has `env_file: ../.env`) or inject directly:

```bash
docker run -e DATABASE_URL="..." -e JWT_SECRET="..." pwip-api:latest
```

The web container is purely static (Nginx) — no env vars needed at runtime.

### Nginx configuration

The web image uses `docker/nginx/web.conf`:
- Serves static files from `/usr/share/nginx/html`
- Falls back to `index.html` for all routes (React Router SPA support)
- Sets 30-day cache headers for static assets

**Production addition needed:** Add a reverse-proxy block to forward `/api` to the API container (or use a separate reverse proxy layer such as Nginx upstream, Traefik, or a cloud load balancer).

---

## Database Migrations

```bash
# Development — creates migration files + applies
pnpm prisma:migrate:dev

# Production — applies existing migrations only (no new files)
node_modules/.bin/prisma migrate deploy

# Validate schema without touching the DB
pnpm prisma:validate
```

---

## Seeding

```bash
pnpm prisma:seed
```

Seeds:
- 6 roles (ADMIN, CGM, DIRECTOR, PMO_HEAD, PLANNER, VIEWER)
- Full permission catalogue (34 permissions across 11 resources)
- Role-to-permission grants
- 6 feature flags with role/user overrides
- Dev admin user: username `admin`, password `admin123`

**Do not run in production without changing the admin password immediately.**

---

## Health Check

```bash
curl http://localhost:3000/api
# → { "message": "Hello API" }
```

PostgreSQL health: `pg_isready -U pwip -d pwip`

---

## Nx Cloud

The repository is connected to Nx Cloud (cache). To disable remote caching: `NX_NO_CLOUD=true npx nx ...`
