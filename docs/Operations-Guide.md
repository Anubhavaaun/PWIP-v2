# PWIP — Operations Guide

---

## Service Inventory

| Service | Port | Technology | Required |
|---------|------|------------|---------|
| API | 3000 | Node.js / NestJS | Yes |
| Web | 4200 (dev) / 80 (prod) | Vite / Nginx | Yes |
| PostgreSQL | 5432 | Postgres 16 | Yes |
| Redis | 6379 | Redis 7 | No (placeholder) |

---

## Startup Sequence

```
1. PostgreSQL (must be healthy)
2. prisma migrate deploy   ← apply pending migrations
3. API process starts
4. Web server / Nginx
```

### Readiness checks

```bash
# PostgreSQL
pg_isready -U pwip -d pwip -h localhost

# API health
curl -s http://localhost:3000/api | jq .
# → { "message": "Hello API" }

# Web
curl -s -o /dev/null -w "%{http_code}" http://localhost:4200/
# → 200
```

---

## Logs

### API logs

NestJS writes structured logs to stdout. In Docker:

```bash
docker logs pwip-api -f
```

Key log events:
- `🚀 Application is running on: http://localhost:3000/api` — startup complete
- JWT validation failures appear as `401` in request logs
- `PrismaClientKnownRequestError` — database constraint violations

### Nginx logs (web)

```bash
docker logs pwip-web -f
# Access log: /var/log/nginx/access.log
# Error log:  /var/log/nginx/error.log
```

---

## Backup & Restore

### PostgreSQL backup

```bash
# Full database dump (plain SQL)
docker exec pwip-postgres pg_dump -U pwip -d pwip > backup-$(date +%Y%m%d-%H%M%S).sql

# Custom format (compressed, faster restore)
docker exec pwip-postgres pg_dump -U pwip -d pwip -Fc > backup-$(date +%Y%m%d-%H%M%S).dump
```

### PostgreSQL restore

```bash
# From plain SQL
docker exec -i pwip-postgres psql -U pwip -d pwip < backup-20260601-120000.sql

# From custom format
docker exec -i pwip-postgres pg_restore -U pwip -d pwip backup-20260601-120000.dump
```

### Volume backup (Docker)

The named volume `pwip_postgres_data` holds all PostgreSQL data.

```bash
docker run --rm \
  -v pwip_postgres_data:/data \
  -v $(pwd):/backup \
  alpine tar czf /backup/pwip-postgres-$(date +%Y%m%d).tar.gz -C /data .
```

---

## Backup Schedule (recommended)

| Frequency | Type | Retention |
|-----------|------|-----------|
| Daily | `pg_dump -Fc` | 7 days |
| Weekly | Full volume snapshot | 4 weeks |
| Monthly | Full volume snapshot | 6 months |

Store backups off-host (S3, GCS, NFS, or equivalent).

---

## Monitoring Recommendations

The current release has no built-in APM or metrics. Recommended additions:

### Application health

- Expose a `/api/health` endpoint (not yet implemented) returning DB connectivity and basic stats.
- Use an uptime monitor (e.g. UptimeRobot, Pingdom, or a cloud health check) against `GET /api`.

### Infrastructure metrics

| Metric | Recommended tool |
|--------|-----------------|
| CPU / memory / disk | Prometheus + Node Exporter |
| PostgreSQL | `pg_stat_*` views + Prometheus Postgres exporter |
| Container health | Docker healthcheck (already configured in compose) |

### Alerting thresholds (suggested)

| Metric | Warning | Critical |
|--------|---------|---------|
| API response p95 | > 500ms | > 2s |
| DB connection pool | > 80% used | > 95% used |
| Disk usage | > 70% | > 90% |
| Failed logins | > 10/min | > 50/min |

---

## Logging Recommendations

Current state: stdout only (NestJS Logger).

Recommended additions:
1. **Structured JSON logging** — replace `Logger` with `pino` or `winston` JSON transport.
2. **Request ID tracing** — add a `X-Request-Id` middleware so correlated log lines can be found quickly.
3. **Log aggregation** — ship to ELK, Loki, or CloudWatch Logs.
4. **Log retention** — 30 days hot, 90 days cold minimum.

---

## Environment Variables Reference

| Variable | Required | Default | Description |
|----------|:--------:|---------|-------------|
| `DATABASE_URL` | ✓ | — | Full Prisma PostgreSQL connection string |
| `JWT_SECRET` | ✓ | `pwip-dev-secret-change-me` | **Must be overridden in prod** |
| `JWT_EXPIRES_IN` | | `8h` | Token lifetime (e.g. `8h`, `1d`) |
| `PORT` | | `3000` | API listen port |
| `REDIS_URL` | | `redis://localhost:6379` | Reserved — not yet consumed |
| `API_PORT` | | `3000` | Docker Compose only |
| `WEB_PORT` | | `4200` | Docker Compose only |

---

## Scaling Notes

- The API is stateless (JWT, no server-side session) — horizontal scaling is straightforward behind a load balancer.
- PostgreSQL is the single source of truth; connection pooling (PgBouncer) is recommended at scale.
- Redis is wired in the compose file but not yet consumed by the application — reserved for future caching/queue work.

---

## Runbook: Restart Services

```bash
# Restart API (Docker)
docker restart pwip-api

# Restart all services
docker compose -f docker/docker-compose.yml restart

# Full stop and start
docker compose -f docker/docker-compose.yml down
docker compose -f docker/docker-compose.yml up -d
```

## Runbook: Apply Database Migration

```bash
# Production migration (no new migration files)
node_modules/.bin/prisma migrate deploy

# Verify applied migrations
node_modules/.bin/prisma migrate status
```

## Runbook: Emergency DB Access

```bash
docker exec -it pwip-postgres psql -U pwip -d pwip
```
