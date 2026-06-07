# PWIP — Project Workforce Intelligence Platform

This is the foundation repository for **PWIP**, built as an **Nx integrated monorepo** following the frozen PWIP MVP Architecture.

> **Status**: Repository foundation only. No business modules, screens, database tables, or authentication have been implemented yet — this workspace establishes the structural scaffold for Phase 0 implementation.

---

## Technology Stack

| Layer            | Technology                          |
|------------------|-------------------------------------|
| Monorepo         | Nx (integrated `apps/` + `libs/`)   |
| Package manager  | pnpm (workspaces)                   |
| Frontend         | React 19 + TypeScript + Vite        |
| Backend          | NestJS                              |
| Database         | PostgreSQL                          |
| ORM              | Prisma (multi-file schema folder)   |
| Cache / Queue    | Redis                               |
| Component docs   | Storybook (`@storybook/react-vite`) |
| Containerization | Docker / Docker Compose             |

---

## Repository Structure

```
PWIP-v2/
├── apps/
│   ├── web/            React (Vite) frontend — @pwip/web
│   ├── api/            NestJS backend — @pwip/api
│   └── api-e2e/        End-to-end test project for the API
│
├── libs/
│   ├── shared-types/         Cross-cutting TypeScript types — @pwip/shared-types
│   ├── shared-constants/     Cross-cutting constants — @pwip/shared-constants
│   ├── design-tokens/        PWIP design system tokens — @pwip/design-tokens
│   └── command-components/   Reusable "Command Component" UI library
│                             (Storybook-enabled) — @pwip/command-components
│
├── prisma/
│   └── schema/         Multi-file Prisma schema (one file per domain)
│       ├── schema.prisma                    Generator + datasource declaration
│       ├── organizational-backbone.prisma
│       ├── workforce-deployment.prisma
│       ├── project-financial-core.prisma
│       ├── configuration-masters.prisma
│       ├── calculated-metrics.prisma
│       ├── transfer-recommendation.prisma
│       ├── governance-audit-access.prisma
│       └── data-integration-quality.prisma
│
├── docker/
│   ├── docker-compose.yml    PostgreSQL + Redis (+ optional app services)
│   ├── api.Dockerfile        Multi-stage build for @pwip/api
│   ├── web.Dockerfile        Multi-stage build for @pwip/web (Nginx runtime)
│   ├── nginx/web.conf        Static hosting config for the web build
│   ├── postgres/init/        SQL init scripts mounted into the Postgres container
│   └── .dockerignore
│
├── prisma.config.ts    Prisma CLI configuration (schema path, datasource, migrations)
├── .env.example        Template for required environment variables
├── nx.json
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

---

## Prerequisites

- **Node.js** ≥ 24 (this workspace was created and validated against `v24.16.0`)
- **pnpm** (workspace package manager)
- **Docker** + **Docker Compose** (for PostgreSQL and Redis locally)

---

## Getting Started

### 1. Install dependencies

```sh
pnpm install
```

### 2. Configure environment variables

```sh
cp .env.example .env
```

Edit `.env` to match your local setup. The default values match the services defined in `docker/docker-compose.yml`.

### 3. Start supporting services (PostgreSQL + Redis)

```sh
docker compose -f docker/docker-compose.yml up -d postgres redis
```

### 4. Generate the Prisma Client

```sh
pnpm prisma:generate
```

> The Prisma schema is organized as **multiple files under `prisma/schema/`**, one per domain area, per the frozen PWIP database architecture (8 domains). These currently contain placeholder declarations only — domain models will be added during their respective implementation phases.

### 5. Run the applications

```sh
# Frontend (React + Vite)
npx nx serve @pwip/web

# Backend (NestJS)
npx nx serve @pwip/api
```

### 6. Run Storybook for the Command Components library

```sh
npx nx storybook @pwip/command-components
```

---

## Useful Commands

| Purpose                              | Command                                              |
|--------------------------------------|------------------------------------------------------|
| List all Nx projects                 | `npx nx show projects`                               |
| Visualize the project graph          | `npx nx graph`                                       |
| Lint a project                       | `npx nx lint <project>`                              |
| Lint everything                      | `npx nx run-many -t lint --all`                      |
| Run tests for a project              | `npx nx test <project>`                              |
| Run all tests                        | `npx nx run-many -t test --all`                      |
| Build a project                      | `npx nx build <project>`                             |
| Build everything                     | `npx nx run-many -t build --all`                     |
| Run the full validation gate         | `npx nx run-many -t lint build test --all`           |
| Validate Prisma schema               | `pnpm prisma:validate`                               |
| Format Prisma schema                 | `pnpm prisma:format`                                 |
| Open Prisma Studio                   | `pnpm prisma:studio`                                 |
| Run a dev migration (once schema is populated) | `pnpm prisma:migrate:dev`                  |

---

## Architecture Notes

- This workspace follows the **integrated monorepo** convention (`apps/` + `libs/`), as approved in the PWIP Technical Architecture and Phase 0 setup blueprint — *not* the package-based (`packages/*`) convention.
- The Prisma schema uses **folder-based multi-file organization**, with one file per database domain, mirroring the 8-domain database architecture established at architecture freeze.
- `command-components` is the home for PWIP's reusable "Command Component" instruments (per the approved design system) and is Storybook-enabled for isolated component development and visual review.
- Application services in `docker/docker-compose.yml` are commented out by default; local development runs `web` and `api` directly via Nx for fast iteration. The containerized definitions exist for container-parity testing and pilot deployment rehearsal.
- **Linting** is provided by `@nx/eslint` using ESLint's flat-config format. The root `eslint.config.mjs` defines the workspace baseline (TypeScript + JavaScript rule sets and Nx's `@nx/enforce-module-boundaries` rule); every `app`/`lib` has its own `eslint.config.mjs` that extends the root config and layers on framework-specific rules (e.g. the React rule set for `web` and `command-components`). The `lint` target is inferred automatically via `@nx/eslint/plugin` — run `npx nx lint <project>` or `npx nx run-many -t lint --all`.

---

## What's *Not* Here Yet

Per the scoping for this foundation phase, the following are intentionally **not** implemented:

- Business modules / feature screens
- Database tables (Prisma schema files are placeholders)
- Authentication / authorization
- RBAC, audit, feature flag, or data-integration runtime logic

These will be built out across the phases defined in the PWIP Implementation Execution Plan, beginning with Phase 0 foundational work on top of this scaffold.
