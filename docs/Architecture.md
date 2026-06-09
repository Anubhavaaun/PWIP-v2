# PWIP — Architecture

**Pool Workforce Intelligence Platform** — read-optimized workforce analytics and planning.

---

## Overview

PWIP is an Nx monorepo containing two deployable applications:

| App | Stack | Port |
|-----|-------|------|
| `@pwip/api` | NestJS 11, TypeScript, Prisma ORM, PostgreSQL | 3000 |
| `@pwip/web` | React 18, Vite, React Router v6, TypeScript | 4200 |

A shared library `@pwip/command-components` provides the design-system component library (StatusBadge, DataTable, chart wrappers, etc.).

---

## Repository Layout

```
PWIP-v2/
├── apps/
│   ├── api/               # NestJS backend
│   │   └── src/
│   │       ├── app/       # AppModule, AppController
│   │       ├── modules/   # Feature modules
│   │       └── prisma/    # PrismaModule + PrismaService
│   └── web/               # React frontend
│       └── src/app/       # Pages, contexts, layout
├── libs/
│   └── command-components/ # Shared UI library
├── prisma/
│   └── schema/            # Split schema files
├── docker/                # Dockerfiles + compose
└── docs/                  # This directory
```

---

## Backend Architecture

### Module Graph

```
AppModule
├── PrismaModule (global — one connection pool)
├── AuthModule
├── FeatureFlagsModule
├── AuditModule
├── OrganizationModule          → SBG / ZIC / Employee / Pool / Grade /
│                                  Allocation / Project / Milestone /
│                                  Financial / Transfer / WorkflowModule
├── OrganizationQueryModule     → read-optimized aggregation layer
├── CalculatedMetricsModule
├── ProjectIntelligenceQueryModule
├── TransferIntelligenceQueryModule
├── ResourceGapModule
├── ResourcePlanningModule
├── ExecutiveIntelligenceModule
├── ExecutiveReportingModule
└── GlobalSearchModule
```

### Module Triad Pattern

Every feature module follows: **Repository → Service → Controller**

- **Repository** — thin Prisma wrappers; no business logic.
- **Service** — orchestration, calculation, shape normalization.
- **Controller** — HTTP boundary; guards + permission decorators only.

### Authentication & Authorization

- **JWT Bearer** tokens issued at `POST /api/auth/login`, validated by `JwtStrategy` (Passport).
- `JwtAuthGuard` validates token signature and re-resolves the user from the DB (deactivated accounts lose access immediately).
- `PermissionsGuard` + `@RequirePermissions('resource.action')` decorator enforces RBAC per route.
- `AuditInterceptor` records writes to `AuditLog` automatically via `@AuditAction()` decorator.

### Global API Settings (`main.ts`)

- Global prefix: `/api`
- CORS allowed origins: `localhost:4200`, `127.0.0.1:4200`, `localhost:4173`, `127.0.0.1:4173`
- `ValidationPipe` with `whitelist: true, transform: true` — strips unknown fields, validates DTOs globally.

---

## Frontend Architecture

### Provider Tree (`main.tsx`)

```
AuthProvider
  └── PermissionProvider
        └── FeatureFlagProvider
              └── AuditProvider
                    └── OrganizationQueryProvider
                          └── ProjectIntelligenceProvider
                                └── TransferIntelligenceProvider
                                      └── ResourceGapProvider
                                            └── ResourcePlanningProvider
                                                  └── ExecutiveIntelligenceProvider
                                                        └── ExecutiveReportingProvider
                                                              └── App (route table)
```

Each provider is a **thin, stateless API-access layer** exposing typed `fetchX(): Promise<T>` callbacks. Pages own their own `(loading, error, data)` lifecycle via `useQueryResource`.

### Route Protection

All routes under `<AppShell>` are wrapped in `<ProtectedRoute>` (redirects to `/login` if unauthenticated) and individually in `<RequirePermission permission="...">`.

### Dev Proxy

Vite proxies `/api/*` → `http://localhost:3000` so the browser sees a single origin. No CORS issues during development.

---

## Database

- **PostgreSQL 16** via Prisma ORM.
- Schema is split across 9 `.prisma` files in `prisma/schema/` (Prisma multi-file schema feature).
- 21 models covering the full domain (see [API-Reference.md](API-Reference.md) for model list).
- No raw SQL — all queries go through Prisma's type-safe client.

### Data Models Summary

| Schema file | Models |
|---|---|
| `organizational-backbone.prisma` | SBG, ZIC, EmployeePool, Employee, GradeMaster, Project, ProjectMilestone, ProjectStatusTransition, Allocation |
| `transfer-recommendation.prisma` | TransferRequest, TransferStatusTransition |
| `project-financial-core.prisma` | ProjectFinancial, ProjectScheduleMetric |
| `governance-audit-access.prisma` | User, Role, Permission, UserRole, RolePermission, AuditLog, FeatureFlag, FeatureFlagAssignment |

---

## Design System

`@pwip/command-components` exports:
- Primitives: `StatusBadge`, `TrendBadge`, `SummaryCard`, `DataTable`, `EmptyState`, `LoadingState`, `ErrorState`
- Intelligence: `ExecutiveKpiCard`, `HealthIndicator`, `AlertCard`, `InsightCard`
- Charts: `LineTrendChart`, `BarComparisonChart`, `DonutChart`, `HealthGauge`, `HeatmapGrid`, `AnalyticsSection`

All components use `var(--command-color-*)` CSS custom properties — dark-mode ready.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 24 |
| Package manager | pnpm (workspace) |
| Build orchestration | Nx 21 |
| API framework | NestJS 11 |
| ORM | Prisma 6 |
| Database | PostgreSQL 16 |
| Auth | Passport.js + JWT (`@nestjs/passport`, `passport-jwt`) |
| Frontend | React 18, React Router v6, Vite 8 |
| Charts | Recharts 2 |
| Testing | Jest (API), Vitest + @testing-library/react (Web) |
| Containerization | Docker (multi-stage), Docker Compose |
| Static serving | Nginx 1.27 |
