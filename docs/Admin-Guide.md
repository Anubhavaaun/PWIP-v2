# PWIP — Admin Guide

---

## Roles and Permissions

### Roles

| Code | Name | Description |
|------|------|-------------|
| `ADMIN` | Admin | Full administrative access — all permissions |
| `CGM` | CGM | Chief General Manager — senior cross-domain oversight, override authority |
| `DIRECTOR` | Director | Directorate-level oversight and approval authority |
| `PMO_HEAD` | PMO Head | Project Management Office — operational project/MPP management |
| `PLANNER` | Planner | Day-to-day workforce planning and allocation |
| `VIEWER` | Viewer | Read-only access across all domains |

### Role-Permission Matrix

| Permission | ADMIN | CGM | DIRECTOR | PMO_HEAD | PLANNER | VIEWER |
|------------|:-----:|:---:|:--------:|:--------:|:-------:|:------:|
| `project.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `project.create` | ✓ | | | ✓ | | |
| `project.update` | ✓ | | | ✓ | ✓ | |
| `project.delete` | ✓ | | | | | |
| `project.approve` | ✓ | ✓ | ✓ | | | |
| `employee.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `employee.create` | ✓ | | | ✓ | | |
| `employee.update` | ✓ | | | ✓ | ✓ | |
| `employee.delete` | ✓ | | | | | |
| `sbg.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `sbg.create` | ✓ | | | ✓ | | |
| `sbg.update` | ✓ | | | ✓ | | |
| `sbg.delete` | ✓ | | | | | |
| `zic.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `zic.create` | ✓ | | | ✓ | | |
| `zic.update` | ✓ | | | ✓ | | |
| `zic.delete` | ✓ | | | | | |
| `employee_pool.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `employee_pool.create` | ✓ | | | ✓ | | |
| `employee_pool.update` | ✓ | | | ✓ | | |
| `employee_pool.delete` | ✓ | | | | | |
| `grade_master.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `grade_master.create` | ✓ | | | ✓ | | |
| `grade_master.update` | ✓ | | | ✓ | | |
| `grade_master.delete` | ✓ | | | | | |
| `allocation.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `allocation.create` | ✓ | | | ✓ | ✓ | |
| `allocation.update` | ✓ | | | ✓ | ✓ | |
| `organization-query.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `transfer.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `transfer.initiate` | ✓ | | | ✓ | ✓ | |
| `transfer.approve` | ✓ | ✓ | ✓ | | | |
| `transfer.reject` | ✓ | ✓ | ✓ | | | |
| `mpp.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `mpp.recalculate` | ✓ | | | | ✓ | |
| `mpp.publish` | ✓ | | | ✓ | | |
| `governance.read` | ✓ | ✓ | ✓ | ✓ | | ✓ |
| `governance.override` | ✓ | ✓ | | | | |
| `governance.audit_view` | ✓ | ✓ | | | | |

---

## Feature Flags

Feature flags control module-level visibility in the frontend. Managed in the database via the `FeatureFlag` and `FeatureFlagAssignment` models.

### Current Flags

| Code | Name | Global State | Early Access |
|------|------|:---:|---|
| `governance` | Governance | ON | — |
| `project-intelligence` | Project Intelligence | ON | — |
| `employee-intelligence` | Employee Intelligence | OFF | PLANNER, PMO_HEAD roles |
| `transfer-hub` | Transfer Hub | OFF | ADMIN, CGM, DIRECTOR roles |
| `resource-gap` | Resource Gap Engine | OFF | `admin` user only |
| `mpp-intelligence` | MPP Intelligence | OFF | None |

### Resolution Order

1. **User-level override** (highest priority)
2. **Role-level override**
3. **Global flag state** (fallback)

### Modifying Feature Flags

Currently via Prisma Studio or direct SQL. There is no admin UI for flag management in this release.

```bash
# Open Prisma Studio
pnpm prisma:studio
# Navigate to FeatureFlag / FeatureFlagAssignment tables
```

---

## User Management

Currently via Prisma Studio or direct SQL — no admin UI in this release.

### Create a user (SQL)

```sql
-- Hash the password first using bcrypt (rounds=10)
INSERT INTO "User" (id, username, email, "passwordHash", "isActive", "createdAt", "updatedAt")
VALUES (gen_random_uuid(), 'newuser', 'email@example.com', '<bcrypt-hash>', true, now(), now());
```

### Assign a role

```sql
INSERT INTO "UserRole" ("userId", "roleId")
SELECT u.id, r.id FROM "User" u, "Role" r
WHERE u.username = 'newuser' AND r.code = 'PLANNER';
```

### Dev admin credentials

- Username: `admin`
- Password: `admin123`
- Role: ADMIN

**Change immediately in any shared or production environment.**

---

## Audit Log

All write operations (creates, updates, status transitions, logins) are recorded in `AuditLog`.

### View audit history

```
GET /api/audit/entity/:entityType/:entityId
GET /api/audit/recent
```

Requires `governance.audit_view` permission (ADMIN and CGM roles).

### Audit actions recorded

- `USER_LOGIN`
- `EMPLOYEE_CREATED`, `EMPLOYEE_UPDATED`, `EMPLOYEE_DEACTIVATED`
- `PROJECT_CREATED`, `PROJECT_UPDATED`, `PROJECT_STATUS_TRANSITIONED`
- `ALLOCATION_CREATED`, `ALLOCATION_UPDATED`, `ALLOCATION_STATUS_TRANSITIONED`
- `TRANSFER_CREATED`, `TRANSFER_STATUS_TRANSITIONED`
- (and equivalents for SBG, ZIC, Pool, Grade, Milestone, Financial records)

---

## Database Maintenance

### Prisma Studio (GUI)

```bash
pnpm prisma:studio
# Opens at http://localhost:5555
```

### Schema validation

```bash
pnpm prisma:validate
```

### Generate Prisma client after schema changes

```bash
pnpm prisma:generate
```

---

## Startup Sequence

1. PostgreSQL must be healthy (`pg_isready`) before the API starts.
2. `prisma migrate deploy` (production) or `prisma:migrate:dev` (development) must complete successfully.
3. `pnpm prisma:seed` seeds roles/permissions/feature flags (idempotent — safe to re-run).
4. Start the API: `node dist/apps/api/main.js` (or `npx nx serve api`).
5. Start the web server (or rely on Nginx container).
