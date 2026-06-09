# PWIP — API Reference

All routes are prefixed with `/api`. Authentication required unless noted. All JSON.

**Auth header:** `Authorization: Bearer <accessToken>`

---

## Auth

| Method | Path | Auth | Permission | Description |
|--------|------|------|------------|-------------|
| POST | `/api/auth/login` | Public | — | Authenticate; returns `{ accessToken, user }` |
| GET | `/api/auth/me` | JWT | — | Current user with roles and permissions |

### POST /api/auth/login

**Body:**
```json
{ "username": "admin", "password": "secret" }
```
**Response:**
```json
{
  "accessToken": "<jwt>",
  "user": { "id": "...", "username": "admin", "email": "...", "roles": ["ADMIN"], "permissions": ["project.read", ...] }
}
```

---

## Organization Backbone

### SBGs (Strategic Business Groups)

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/organization/sbgs` | `sbg.read` |
| POST | `/api/organization/sbgs` | `sbg.create` |
| GET | `/api/organization/sbgs/:id` | `sbg.read` |
| PATCH | `/api/organization/sbgs/:id` | `sbg.update` |
| POST | `/api/organization/sbgs/:id/deactivate` | `sbg.delete` |
| POST | `/api/organization/sbgs/:id/reactivate` | `sbg.update` |

### ZICs (Zonal Implementation Centers)

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/organization/zics` | `zic.read` |
| POST | `/api/organization/zics` | `zic.create` |
| GET | `/api/organization/zics/:id` | `zic.read` |
| PATCH | `/api/organization/zics/:id` | `zic.update` |
| POST | `/api/organization/zics/:id/deactivate` | `zic.delete` |
| POST | `/api/organization/zics/:id/reactivate` | `zic.update` |

Query params: `?includeInactive=true`, `?sbgId=<id>`

### Employee Pools

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/organization/employee-pools` | `employee_pool.read` |
| POST | `/api/organization/employee-pools` | `employee_pool.create` |
| GET | `/api/organization/employee-pools/:id` | `employee_pool.read` |
| PATCH | `/api/organization/employee-pools/:id` | `employee_pool.update` |
| POST | `/api/organization/employee-pools/:id/deactivate` | `employee_pool.delete` |
| POST | `/api/organization/employee-pools/:id/reactivate` | `employee_pool.update` |

Query params: `?includeInactive=true`, `?zicId=<id>`

### Grade Masters

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/organization/grade-masters` | `grade_master.read` |
| POST | `/api/organization/grade-masters` | `grade_master.create` |
| GET | `/api/organization/grade-masters/:id` | `grade_master.read` |
| PATCH | `/api/organization/grade-masters/:id` | `grade_master.update` |
| POST | `/api/organization/grade-masters/:id/deactivate` | `grade_master.delete` |
| POST | `/api/organization/grade-masters/:id/reactivate` | `grade_master.update` |

Query params: `?includeInactive=true`

### Employees

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/organization/employees` | `employee.read` |
| POST | `/api/organization/employees` | `employee.create` |
| GET | `/api/organization/employees/:id` | `employee.read` |
| PATCH | `/api/organization/employees/:id` | `employee.update` |
| POST | `/api/organization/employees/:id/deactivate` | `employee.delete` |
| POST | `/api/organization/employees/:id/reactivate` | `employee.update` |

Query params: `?includeInactive=true`, `?poolId=<id>`, `?gradeId=<id>`

### Projects

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/organization/projects` | `project.read` |
| POST | `/api/organization/projects` | `project.create` |
| GET | `/api/organization/projects/:id` | `project.read` |
| PATCH | `/api/organization/projects/:id` | `project.update` |
| POST | `/api/organization/projects/:id/deactivate` | `project.delete` |
| POST | `/api/organization/projects/:id/reactivate` | `project.update` |
| POST | `/api/organization/projects/:id/transition` | `project.update` |
| GET | `/api/organization/projects/:id/status-transitions` | `project.read` |

Query params: `?includeInactive=true`, `?zicId=<id>`, `?status=<status>`

### Project Milestones

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/organization/project-milestones` | `project.read` |
| POST | `/api/organization/project-milestones` | `project.create` |
| GET | `/api/organization/project-milestones/:id` | `project.read` |
| PATCH | `/api/organization/project-milestones/:id` | `project.update` |
| POST | `/api/organization/project-milestones/:id/transition` | `project.update` |
| GET | `/api/organization/project-milestones/:id/status-transitions` | `project.read` |

Query params: `?projectId=<id>`, `?status=<status>`

### Project Financials

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/organization/project-financials` | `project.read` |
| POST | `/api/organization/project-financials` | `project.create` |
| GET | `/api/organization/project-financials/:id` | `project.read` |
| PATCH | `/api/organization/project-financials/:id` | `project.update` |

Query params: `?projectId=<id>`, `?includeInactive=true`

### Allocations

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/organization/allocations` | `allocation.read` |
| POST | `/api/organization/allocations` | `allocation.create` |
| GET | `/api/organization/allocations/:id` | `allocation.read` |
| PATCH | `/api/organization/allocations/:id` | `allocation.update` |
| POST | `/api/organization/allocations/:id/transition` | `allocation.update` |
| GET | `/api/organization/allocations/:id/status-transitions` | `allocation.read` |

Query params: `?employeeId=<id>`, `?projectId=<id>` (via project-milestone controller)

### Transfer Requests

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/organization/transfer-requests` | `transfer.read` |
| POST | `/api/organization/transfer-requests` | `transfer.initiate` |
| GET | `/api/organization/transfer-requests/:id` | `transfer.read` |
| PATCH | `/api/organization/transfer-requests/:id` | `transfer.initiate` |
| POST | `/api/organization/transfer-requests/:id/transition` | `transfer.approve` / `transfer.reject` |
| GET | `/api/organization/transfer-requests/:id/status-transitions` | `transfer.read` |

Query params: `?employeeId=<id>`, `?sourcePoolId=<id>`, `?destinationPoolId=<id>`, `?status=<status>`

---

## Organization Query Layer

Read-optimized aggregation endpoints. All require `organization-query.read`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/organization-query/tree` | Full SBG → ZIC → Pool → Employee hierarchy |
| GET | `/api/organization-query/pool-capacity` | Per-pool capacity and utilization summary |
| GET | `/api/organization-query/project-staffing` | Per-project staffing and allocation summary |
| GET | `/api/organization-query/employee-allocation` | Per-employee allocation and overallocation summary |
| GET | `/api/organization-query/utilization` | Org-wide utilization roll-ups at SBG/ZIC/Pool level |

---

## Project Intelligence

All require `project.read`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/organization/projects/:projectId/intelligence-summary` | Composed project health, staffing, milestones |
| GET | `/api/organization/projects/:projectId/schedule-metrics` | Schedule performance metrics |

---

## Transfer Intelligence

All require `organization-query.read`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/transfer-intelligence/pipeline` | Active transfer pipeline with status breakdown |
| GET | `/api/transfer-intelligence/aging` | Pending transfers with days-in-status |
| GET | `/api/transfer-intelligence/source-destination` | Pool-to-pool transfer flow analysis |
| GET | `/api/transfer-intelligence/employees` | Employee-level transfer history and status |
| GET | `/api/transfer-intelligence/transfers` | Transfer-level detail view |

---

## Resource Gap

All require `organization-query.read`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/resource-gap/summary` | Org-wide supply/demand gap summary |
| GET | `/api/resource-gap/pools` | Per-pool gap analysis |
| GET | `/api/resource-gap/pools/:poolId` | Single pool gap detail |
| GET | `/api/resource-gap/critical` | Pools in critical gap status |

---

## Resource Planning

All require `organization-query.read`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/resource-planning/summary` | Planning intelligence summary |
| GET | `/api/resource-planning/pressure` | Allocation pressure by pool/project |
| GET | `/api/resource-planning/planning-focus-risk` | Planning focus and risk indicators |
| GET | `/api/resource-planning/balancing-opportunities` | Workforce balancing recommendations |

---

## Executive Intelligence

All require `organization-query.read`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/executive-intelligence/summary` | Cross-domain KPI summary |
| GET | `/api/executive-intelligence/alerts` | System-wide alerts and escalations |
| GET | `/api/executive-intelligence/organization-health` | Org health indicators |
| GET | `/api/executive-intelligence/planning-outlook` | Near-term planning outlook |

---

## Executive Reporting

All require `organization-query.read`.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/executive-reporting/workforce` | Workforce composition report |
| GET | `/api/executive-reporting/portfolio` | Project portfolio report |
| GET | `/api/executive-reporting/transfers` | Transfer activity report |
| GET | `/api/executive-reporting/pools` | Pool performance report |
| GET | `/api/executive-reporting/executive-summary` | Full executive summary envelope |

---

## Global Search

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/search?q=<term>` | `organization-query.read` | Grouped results across 5 domains |

**Response shape:**
```json
{
  "employees": [{ "id": "...", "type": "employee", "title": "Asha Verma", "subtitle": "EMP-1001" }],
  "projects": [...],
  "transferRequests": [...],
  "employeePools": [...],
  "milestones": [{ "id": "...", "type": "milestone", "title": "Design Freeze", "subtitle": "COMPLETED", "projectId": "..." }]
}
```

Max 8 results per category. Partial, case-insensitive matching. Blank `q` returns empty groups.

---

## Feature Flags

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/feature-flags/me` | JWT | Resolved flag map for the current user |

---

## Audit

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/audit/entity/:entityType/:entityId` | `governance.audit_view` | Audit timeline for an entity |
| GET | `/api/audit/recent` | `governance.audit_view` | Recent audit entries |

---

## Calculated Metrics

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/calculated-metrics/recalculate` | `mpp.recalculate` | Trigger metrics recalculation |

---

## Error Responses

| Status | Meaning |
|--------|---------|
| 400 | Validation failure (bad body/params) |
| 401 | Missing or invalid JWT |
| 403 | Valid JWT but insufficient permissions |
| 404 | Resource not found |
| 409 | Conflict (duplicate unique field) |
| 500 | Internal server error |
