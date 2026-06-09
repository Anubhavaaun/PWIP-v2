# PWIP — Production Readiness Checklist

Status key: ✅ Done · ⚠️ Needs action · ❌ Not implemented · 📋 Recommended

---

## Security

| Item | Status | Action Required |
|------|:------:|-----------------|
| Passwords hashed (bcrypt) | ✅ | — |
| JWT authentication on all protected routes | ✅ | — |
| RBAC enforced per route | ✅ | — |
| Input validation (ValidationPipe + DTOs) | ✅ | — |
| No SQL injection vectors (Prisma parameterized) | ✅ | — |
| `.env` git-ignored | ✅ | — |
| CORS restricted to known origins | ✅ | — |
| **JWT_SECRET overridden with strong random value** | ⚠️ | Set before first deployment |
| **Admin password changed from default** | ⚠️ | Change `admin123` immediately |
| **CORS production domain added** | ⚠️ | Add real domain to `main.ts` `enableCors` |
| **HTTPS / TLS at reverse proxy** | ⚠️ | Terminate TLS at Nginx/LB |
| Rate limiting on login endpoint | ❌ | Add `@nestjs/throttler` |
| HTTP security headers (helmet) | ❌ | Add `helmet` middleware |
| Token revocation / refresh tokens | ❌ | Implement for production UX |
| Account lockout after failed logins | ❌ | Add brute-force protection |
| Docker image runs as non-root user | ❌ | Add `USER node` to Dockerfile |

---

## Infrastructure

| Item | Status | Action Required |
|------|:------:|-----------------|
| PostgreSQL via Docker Compose | ✅ | — |
| Docker healthchecks on services | ✅ | — |
| Multi-stage Dockerfiles (api + web) | ✅ | — |
| Nginx SPA fallback config | ✅ | — |
| `.env.example` template | ✅ | — |
| **Managed PostgreSQL (RDS, Cloud SQL, etc.)** | 📋 | Recommended for production |
| **Automated database backups** | ⚠️ | Set up daily `pg_dump` with off-host storage |
| **Database connection pooling (PgBouncer)** | 📋 | Recommended at > 10 concurrent users |
| Redis deployed (currently not consumed) | ⚠️ | Wire up when caching/queue added |
| **Load balancer / reverse proxy** | ⚠️ | Required for TLS and production routing |

---

## Reliability

| Item | Status | Action Required |
|------|:------:|-----------------|
| Prisma migration system | ✅ | — |
| Idempotent seed script | ✅ | — |
| DB-side validation (re-fetches user on each JWT) | ✅ | — |
| **Health check endpoint** (`/api/health`) | ❌ | Add for load balancer / monitoring |
| **Graceful shutdown** | 📋 | Handle `SIGTERM` in `main.ts` |
| **Process manager** (PM2, systemd, k8s) | ⚠️ | Required for restart-on-crash |
| **Container restart policy** (`unless-stopped`) | ✅ | Already in compose |

---

## Observability

| Item | Status | Action Required |
|------|:------:|-----------------|
| Audit log for write operations | ✅ | — |
| Structured JSON logging | ❌ | Replace `Logger` with `pino`/`winston` |
| Request ID middleware | ❌ | Add `X-Request-Id` header |
| Log aggregation (ELK, Loki, CloudWatch) | ❌ | Required for production ops |
| Application metrics (Prometheus) | ❌ | Add `@willsoto/nestjs-prometheus` |
| Uptime monitoring | ❌ | Configure external health-check ping |
| Error tracking (Sentry) | 📋 | Recommended |

---

## Testing

| Item | Status | Notes |
|------|:------:|-------|
| API unit tests (Jest) | ✅ | 487 tests, all passing |
| Frontend component tests (Vitest) | ✅ | 9 tests, all passing |
| Service layer coverage | ✅ | All services have spec files |
| Controller layer coverage | ✅ | App controller + GlobalSearch controller |
| **E2E / integration tests** | ❌ | Only scaffold `api-e2e` exists |
| **Load testing** | ❌ | No load tests exist |
| CI pipeline (GitHub Actions / GitLab CI) | ❌ | Not configured |

---

## Documentation

| Item | Status |
|------|:------:|
| Architecture.md | ✅ |
| API-Reference.md | ✅ |
| Deployment-Guide.md | ✅ |
| Admin-Guide.md | ✅ |
| User-Guide.md | ✅ |
| Operations-Guide.md | ✅ |
| Security-Review.md | ✅ |
| Production-Readiness-Checklist.md | ✅ |
| OpenAPI / Swagger spec | ❌ |
| Changelog / release notes | ❌ |

---

## Known Limitations

1. **No refresh tokens** — users are logged out after 8h with no silent re-auth.
2. **No admin UI** — user/role/flag management requires Prisma Studio or SQL.
3. **Redis not consumed** — wired in compose but unused; caching layer is not implemented.
4. **No E2E tests** — the `api-e2e` project is a scaffold only.
5. **No OpenAPI spec** — `@nestjs/swagger` is not installed; no auto-generated docs.
6. **No CI/CD pipeline** — no GitHub Actions / GitLab CI configuration exists.
7. **Single-region only** — no multi-region or high-availability configuration.
8. **No password reset** — users who forget passwords require admin SQL intervention.

---

## Pre-Launch Checklist (quick reference)

```
[ ] Set JWT_SECRET to a 48+ character random hex string
[ ] Change admin password from admin123
[ ] Add production domain to CORS allow-list in main.ts
[ ] Enable HTTPS at the reverse proxy / load balancer
[ ] Configure automated daily PostgreSQL backups
[ ] Set up uptime monitoring on GET /api
[ ] Deploy behind a process manager (PM2 / k8s / systemd)
[ ] Run pnpm audit and resolve critical/high vulnerabilities
[ ] Add rate limiting (nestjs/throttler) to auth routes
[ ] Add helmet security headers
```
