/**
 * PWIP — Database Seed Script
 * =============================================================================
 * Phase 0.2 — Authentication Foundation
 * Phase 0.3 — Authorization & RBAC Foundation
 * Phase 0.4 — Feature Flag Foundation
 * Phase 0.5 — Audit Foundation
 * Phase 1   — Organization Backbone
 *
 * Loads the minimum data required for the auth + authorization + feature-flag
 * + audit foundations to be usable end to end:
 *   1. The six baseline roles (Admin, CGM, Director, PMO Head, Planner, Viewer)
 *   2. One development Admin user, assigned the Admin role
 *   3. A representative permission catalogue across five domains
 *      (project, employee, transfer, mpp, governance)
 *   4. Representative role → permission grants, exercising the full
 *      User → UserRole → Role → RolePermission → Permission chain
 *   5. Six example feature flags — one per future business module
 *      (employee-intelligence, project-intelligence, resource-gap,
 *      transfer-hub, mpp-intelligence, governance) — with a deliberately
 *      varied spread of global/role/user states (see FEATURE_FLAG_CATALOGUE's
 *      header comment) that exercises every tier of
 *      `FeatureFlagResolutionService`'s evaluation logic end to end
 *   6. A representative spread of `AuditLog` entries — spanning `User`,
 *      `Project`, and `Transfer` entity types, including a genuine
 *      multi-event timeline for one sample transfer (`TRANSFER_REQUESTED`
 *      → `TRANSFER_APPROVED`, `{ fromStatus, toStatus }` metadata — updated
 *      in Phase 3.1 to match the real `TransferRequest` lifecycle vocabulary
 *      `WORKFLOW_DEFINITIONS.TransferRequest`/`TransferRequestService.
 *      transition` actually emit, reconciling a pre-existing discrepancy:
 *      these Phase 0.5 illustrative fixtures predated the real domain model
 *      and had modelled a transfer as a project-to-project move
 *      (`{ fromProjectId, toProjectId }`) — a shape the approved Phase 3.1
 *      design review's pool-to-pool `TransferRequest` schema does not use)
 *      — so `GET /audit/recent` and
 *      `GET /audit/entity/:type/:id` both have something real to return
 *      (see `seedAuditLog`'s header comment for the full rationale)
 *   7. The full Phase 1 Organization Backbone: SBGs, ZICs, EmployeePools,
 *      GradeMasters, Employees, Projects, and Allocations — deliberately
 *      shaped to make every "must prove" data point from the FINAL Phase 1
 *      Schema Specification's §9 Validation Strategy concretely present and
 *      queryable (see each `seed*` function's header comment for exactly
 *      which point it satisfies and why):
 *        - a SHARED employee pool (`EmployeePool.zicId === null`)
 *        - a multi-project allocation (one employee, two concurrent
 *          allocations summing to ≤ 100%)
 *        - planning-grade coverage spanning both inside AND outside the
 *          S3-E6 focus band, with `isPlanningFocus` set accordingly and
 *          real `Employee` rows referencing both subsets
 *        - a DRAFT project carrying a mandatory, non-null `projectValue`
 *          (AMENDMENT 1's prescribed pre-financial-approval representation)
 *        - four distinct `allocationType` values and a COMPLETED allocation
 *          with a populated `effectiveTo` (AMENDMENT 2's effective-dating
 *          shape exercised on real, terminated history)
 *        - `Project.projectValue` spanning multiple orders of magnitude —
 *          believable material for the service-layer value-band derivation
 *   8. Phase 3.1 — Transfer Hub Foundation: four `TransferRequest` rows
 *      (`seedTransferRequests`) exercising EVERY reachable terminal path
 *      through `WORKFLOW_DEFINITIONS.TransferRequest`'s five-state machine —
 *      bare `DRAFT`, `DRAFT → SUBMITTED → APPROVED`, `→ REJECTED`, and
 *      `→ CANCELLED` — each with a fully-populated `TransferStatusTransition`
 *      trail and (for the two decision outcomes) real `decidedBy*`/
 *      `decidedAt`/`decisionRemarks` values, proving the mandatory Phase 3.1
 *      "decision fields" rename is populated data end to end. Every fixture
 *      also carries a genuine future `effectiveTransferDate` — the field the
 *      first mandatory Phase 3.1 adjustment introduced specifically for
 *      future forecasting modules to query (see `TRANSFER_REQUEST_CATALOGUE`'s
 *      header for the full per-fixture rationale).
 *
 * Idempotent by design — every write uses `upsert` keyed on a unique field
 * (`Role.code` / `User.username` / `Permission.code` / `FeatureFlag.code` /
 * the `RolePermission`/`FeatureFlagAssignment` composite-unique keys), so
 * running this script multiple times (e.g. after `prisma migrate reset`)
 * converges to the same state rather than erroring on duplicates or piling
 * up redundant rows. `seedAuditLog` is the one deliberate exception — see
 * its header comment for why an append-only model needs a different
 * idempotency strategy than `upsert`.
 *
 * Run via: `pnpm prisma:seed` (wired to `prisma.config.ts` → migrations.seed,
 * so `prisma migrate dev` / `prisma migrate reset` invoke it automatically).
 *
 * Password hashing intentionally mirrors `AuthService.hashPassword` (bcrypt,
 * 10 salt rounds), and `buildPermissionCode` mirrors
 * `PermissionService.buildPermissionCode` (same `resource.action` derivation),
 * rather than importing either — the seed script runs outside the Nest
 * dependency-injection container, and duplicating a couple of lines here
 * avoids coupling the database seed to the API's module graph. Both
 * conventions MUST stay identical to their API-side counterparts; that
 * invariant is exactly what the hybrid model's "single derivation rule"
 * (see the Phase 0.3 design review) is meant to make easy to keep.
 * =============================================================================
 */

import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

// Prisma 7's "client" engine type requires a driver adapter at construction
// time (see apps/api/src/prisma/prisma.service.ts for the same pattern).
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const SALT_ROUNDS = 10;

/** Mirrors `PermissionService.buildPermissionCode` — see the file header for why this is duplicated rather than imported. */
function buildPermissionCode(resource: string, action: string): string {
  return `${resource}.${action}`;
}

/**
 * The six baseline roles named explicitly in the Phase 0.2 spec.
 * `code` is the stable, machine-readable identifier (used in JWT-derived
 * authorization checks in later phases); `name` is the human-readable label.
 */
const BASELINE_ROLES: { code: string; name: string; description: string }[] = [
  {
    code: 'ADMIN',
    name: 'Admin',
    description: 'Full administrative access to the PWIP platform.',
  },
  {
    code: 'CGM',
    name: 'CGM',
    description: 'Chief General Manager — senior organizational oversight role.',
  },
  {
    code: 'DIRECTOR',
    name: 'Director',
    description: 'Directorate-level oversight and approval authority.',
  },
  {
    code: 'PMO_HEAD',
    name: 'PMO Head',
    description: 'Head of the Project Management Office.',
  },
  {
    code: 'PLANNER',
    name: 'Planner',
    description: 'Plans and manages workforce deployment across projects.',
  },
  {
    code: 'VIEWER',
    name: 'Viewer',
    description: 'Read-only access to PWIP dashboards and reports.',
  },
];

/**
 * Representative permission catalogue (Phase 0.3 spec — "Create
 * representative permissions for: project, employee, transfer, mpp,
 * governance"). Deliberately illustrative rather than exhaustive: enough per
 * domain to (a) prove the hybrid resource/action/code model end to end and
 * (b) give every baseline role something meaningful to be granted, without
 * pre-empting the real permission taxonomy each business module will define
 * when it is actually built (per the "do not implement business modules"
 * boundary that has applied throughout Phases 0.2–0.3).
 *
 * Note the verb mix by design: `project`/`employee` use conventional CRUD
 * verbs, while `transfer`/`mpp`/`governance` use workflow-shaped verbs
 * (`approve`, `recalculate`, `override`, ...) — exactly the heterogeneity the
 * Phase 0.3 design review identified as the reason `resource`/`action` must
 * stay free-form strings rather than CRUD-constrained enums.
 */
const PERMISSION_CATALOGUE: { resource: string; action: string; name: string; description: string }[] = [
  // --- project ---------------------------------------------------------
  { resource: 'project', action: 'read', name: 'View Projects', description: 'View project records and details.' },
  { resource: 'project', action: 'create', name: 'Create Projects', description: 'Create new project records.' },
  { resource: 'project', action: 'update', name: 'Update Projects', description: 'Modify existing project records.' },
  { resource: 'project', action: 'delete', name: 'Delete Projects', description: 'Remove project records.' },
  { resource: 'project', action: 'approve', name: 'Approve Projects', description: 'Grant approval/sign-off on projects.' },

  // --- employee --------------------------------------------------------
  { resource: 'employee', action: 'read', name: 'View Employees', description: 'View employee records and details.' },
  { resource: 'employee', action: 'create', name: 'Create Employees', description: 'Create new employee records.' },
  { resource: 'employee', action: 'update', name: 'Update Employees', description: 'Modify existing employee records.' },
  { resource: 'employee', action: 'delete', name: 'Delete Employees', description: 'Remove employee records.' },

  // --- sbg / zic / employee_pool / grade_master / allocation ------------
  // Phase 1.2 additions — the Organization Backbone Services spec calls for
  // CRUD APIs across every Phase 1.1 entity, "protected with permissions"
  // via the existing RBAC foundation. `project`/`employee` were already
  // anticipated here in Phase 0.3; these five close the remaining gap using
  // the identical `resource.action` shape (`buildPermissionCode`) and the
  // same illustrative `{read, create, update, delete}` action spread —
  // except `allocation`, which has no `delete`: per its model's header
  // comment, ending an allocation is a STATUS TRANSITION plus an
  // `effectiveTo`, never an in-place deletion or a parallel soft-delete
  // flag (the entity carries no `isActive` column at all — see
  // `AllocationController`'s header for the full rationale), so there is no
  // "delete" action for this resource to ever need gating.
  { resource: 'sbg', action: 'read', name: 'View SBGs', description: 'View Strategic Business Group records and details.' },
  { resource: 'sbg', action: 'create', name: 'Create SBGs', description: 'Create new Strategic Business Group records.' },
  { resource: 'sbg', action: 'update', name: 'Update SBGs', description: 'Modify existing Strategic Business Group records.' },
  { resource: 'sbg', action: 'delete', name: 'Delete SBGs', description: 'Deactivate (soft-delete) Strategic Business Group records.' },

  { resource: 'zic', action: 'read', name: 'View ZICs', description: 'View Zonal/Implementation Center records and details.' },
  { resource: 'zic', action: 'create', name: 'Create ZICs', description: 'Create new Zonal/Implementation Center records.' },
  { resource: 'zic', action: 'update', name: 'Update ZICs', description: 'Modify existing Zonal/Implementation Center records.' },
  { resource: 'zic', action: 'delete', name: 'Delete ZICs', description: 'Deactivate (soft-delete) Zonal/Implementation Center records.' },

  { resource: 'employee_pool', action: 'read', name: 'View Employee Pools', description: 'View employee pool records and details.' },
  { resource: 'employee_pool', action: 'create', name: 'Create Employee Pools', description: 'Create new employee pool records.' },
  { resource: 'employee_pool', action: 'update', name: 'Update Employee Pools', description: 'Modify existing employee pool records.' },
  { resource: 'employee_pool', action: 'delete', name: 'Delete Employee Pools', description: 'Deactivate (soft-delete) employee pool records.' },

  { resource: 'grade_master', action: 'read', name: 'View Grade Masters', description: 'View grade catalogue records and details.' },
  { resource: 'grade_master', action: 'create', name: 'Create Grade Masters', description: 'Create new grade catalogue records.' },
  { resource: 'grade_master', action: 'update', name: 'Update Grade Masters', description: 'Modify existing grade catalogue records.' },
  { resource: 'grade_master', action: 'delete', name: 'Delete Grade Masters', description: 'Deactivate (soft-delete) grade catalogue records.' },

  { resource: 'allocation', action: 'read', name: 'View Allocations', description: 'View employee-to-project allocation records and details.' },
  { resource: 'allocation', action: 'create', name: 'Create Allocations', description: 'Create new employee-to-project allocation records.' },
  { resource: 'allocation', action: 'update', name: 'Update Allocations', description: 'Modify existing allocation records, including ending an engagement via status transition.' },

  // --- organization-query (read-optimized aggregation layer; Phase 1.3) ---
  // A single permission gates all five queries (tree, pool capacity, project
  // staffing, employee allocation, utilization) — they are five views over
  // one read-only layer, not five independently-governed resources. See
  // `OrganizationQueryController`'s header for the "one permission, five
  // routes" rationale.
  { resource: 'organization-query', action: 'read', name: 'View Organization Query Reports', description: 'View read-optimized organizational reports — hierarchy, pool capacity, project staffing, employee allocation, and utilization summaries.' },

  // --- transfer (workflow-shaped) --------------------------------------
  { resource: 'transfer', action: 'read', name: 'View Transfers', description: 'View transfer requests and their status.' },
  { resource: 'transfer', action: 'initiate', name: 'Initiate Transfers', description: 'Start a new transfer request.' },
  { resource: 'transfer', action: 'approve', name: 'Approve Transfers', description: 'Approve a pending transfer request.' },
  { resource: 'transfer', action: 'reject', name: 'Reject Transfers', description: 'Reject a pending transfer request.' },

  // --- mpp / Manpower Planning (workflow-shaped) ------------------------
  { resource: 'mpp', action: 'read', name: 'View MPP', description: 'View manpower planning data and projections.' },
  { resource: 'mpp', action: 'recalculate', name: 'Recalculate MPP', description: 'Trigger manpower planning recalculation.' },
  { resource: 'mpp', action: 'publish', name: 'Publish MPP', description: 'Publish a manpower plan for organizational use.' },

  // --- governance (workflow/oversight-shaped) ---------------------------
  { resource: 'governance', action: 'read', name: 'View Governance Records', description: 'View governance and compliance records.' },
  { resource: 'governance', action: 'override', name: 'Override Governance Decisions', description: 'Override a standard governance decision or workflow gate.' },
  { resource: 'governance', action: 'audit_view', name: 'View Audit Trails', description: 'View audit trail records for governance review.' },
];

/**
 * Representative role → permission grants (Phase 0.3 spec — "Assign
 * permissions to roles"). Codes are derived via `buildPermissionCode`,
 * matching `PERMISSION_CATALOGUE` entries above — the same single-derivation
 * convention `PermissionService` uses, so a typo here would surface as a
 * "permission not found" failure rather than a silent mismatch.
 *
 * These groupings are illustrative — they demonstrate a believable spread
 * (full access, senior-oversight-with-override, approval authority,
 * operational planning, read-only) across the six baseline roles, proving
 * the chain end to end. The authoritative permission policy per role will be
 * refined when each business module defines its real capability set.
 */
const ROLE_PERMISSION_ASSIGNMENTS: Record<string, string[]> = {
  // Admin: every permission in the catalogue — full administrative access.
  ADMIN: PERMISSION_CATALOGUE.map((p) => buildPermissionCode(p.resource, p.action)),

  // CGM: senior cross-domain oversight, with override authority.
  //
  // Phase 3.1 fix: 'transfer.reject' was catalogued (see PERMISSION_CATALOGUE
  // — "Reject a pending transfer request") but never assigned to ANY role —
  // a seed-data gap surfaced during the Transfer Hub Foundation design review
  // (the approved review's §6: "nobody could reject a transfer even though
  // the permission exists"). Approving and rejecting are the same
  // decision-making act for the same actor (the brief itself names
  // 'TRANSFER_APPROVED'/'TRANSFER_REJECTED' as siblings); CGM/DIRECTOR — the
  // two roles already carrying 'transfer.approve' — are the obvious, minimal
  // correction. This is a corrective EDIT to an existing role's assignment
  // list, not the creation of a new permission — Architectural Rule 4
  // ("reuse existing RBAC... do not create permissions without justification")
  // is honoured by fixing what already exists rather than adding to it.
  CGM: [
    'project.read', 'project.approve',
    'employee.read',
    'sbg.read', 'zic.read', 'employee_pool.read', 'grade_master.read', 'allocation.read', 'organization-query.read',
    'transfer.read', 'transfer.approve', 'transfer.reject',
    'mpp.read',
    'governance.read', 'governance.override', 'governance.audit_view',
  ],

  // Director: directorate-level oversight and approval — read + approve, no override.
  // (Phase 3.1: 'transfer.reject' added alongside 'transfer.approve' — see
  // the CGM comment immediately above for the full rationale; the same
  // pre-existing seed-data gap applied here too.)
  DIRECTOR: [
    'project.read', 'project.approve',
    'employee.read',
    'sbg.read', 'zic.read', 'employee_pool.read', 'grade_master.read', 'allocation.read', 'organization-query.read',
    'transfer.read', 'transfer.approve', 'transfer.reject',
    'mpp.read',
    'governance.read',
  ],

  // PMO Head: operational management of projects/MPP, plus transfer initiation —
  // and, correspondingly, full read/write reach across the organization
  // backbone the MPP/transfer workflows are staffed and costed against.
  PMO_HEAD: [
    'project.read', 'project.create', 'project.update',
    'employee.read', 'employee.create', 'employee.update',
    'sbg.read', 'sbg.create', 'sbg.update',
    'zic.read', 'zic.create', 'zic.update',
    'employee_pool.read', 'employee_pool.create', 'employee_pool.update',
    'grade_master.read', 'grade_master.create', 'grade_master.update',
    'allocation.read', 'allocation.create', 'allocation.update', 'organization-query.read',
    'transfer.read', 'transfer.initiate',
    'mpp.read', 'mpp.publish',
    'governance.read',
  ],

  // Planner: day-to-day workforce planning — update employees/projects, run
  // MPP, initiate transfers — and the operational backbone work that staffing
  // plans are actually built from: creating/updating allocations, and reading
  // (but not restructuring) the SBG/ZIC/pool/grade catalogues those
  // allocations and employees are scoped against.
  PLANNER: [
    'project.read', 'project.update',
    'employee.read', 'employee.update',
    'sbg.read', 'zic.read', 'employee_pool.read', 'grade_master.read',
    'allocation.read', 'allocation.create', 'allocation.update', 'organization-query.read',
    'transfer.read', 'transfer.initiate',
    'mpp.read', 'mpp.recalculate',
  ],

  // Viewer: read-only across every domain — no mutating or workflow actions.
  VIEWER: [
    'project.read',
    'employee.read',
    'sbg.read', 'zic.read', 'employee_pool.read', 'grade_master.read', 'allocation.read', 'organization-query.read',
    'transfer.read',
    'mpp.read',
    'governance.read',
  ],
};

/**
 * The six example feature flags named explicitly in the Phase 0.4 spec — one
 * per future business module. Deliberately spread across every state
 * `FeatureFlagResolutionService` can resolve, so the seeded database
 * exercises (and the validation report can point at) all three evaluation
 * tiers without writing a single line of fixture-only test code:
 *
 *   - governance              → globally ON   (foundational; available to everyone from day one)
 *   - project-intelligence    → globally ON   (broadly available)
 *   - employee-intelligence   → globally OFF, role-overridden  (early access: PLANNER, PMO_HEAD — "role overrides work")
 *   - transfer-hub            → globally OFF, role-overridden  (early access: ADMIN, CGM, DIRECTOR — senior-role rollout)
 *   - resource-gap            → globally OFF, user-overridden  (early access: the dev Admin user only — "user overrides work")
 *   - mpp-intelligence        → globally OFF, no overrides     (fully gated — "global disable works", nobody sees it yet)
 *
 * `roleAssignments`/`userAssignments` are role *codes* / usernames — resolved
 * to IDs at seed time via the maps `seedRoles`/`seedDevAdmin` already build,
 * exactly like `ROLE_PERMISSION_ASSIGNMENTS` resolves permission codes.
 */
const FEATURE_FLAG_CATALOGUE: {
  code: string;
  name: string;
  description: string;
  isEnabled: boolean;
  roleAssignments?: string[];
  userAssignments?: string[];
}[] = [
  {
    code: 'governance',
    name: 'Governance',
    description: 'Governance, compliance, and audit-trail review module.',
    isEnabled: true,
  },
  {
    code: 'project-intelligence',
    name: 'Project Intelligence',
    description: 'Project-level analytics, health, and oversight dashboards.',
    isEnabled: true,
  },
  {
    code: 'employee-intelligence',
    name: 'Employee Intelligence',
    description: 'Employee analytics, skills, and deployment insight dashboards.',
    isEnabled: false,
    roleAssignments: ['PLANNER', 'PMO_HEAD'],
  },
  {
    code: 'transfer-hub',
    name: 'Transfer Hub',
    description: 'End-to-end employee transfer request workflow and approvals.',
    isEnabled: false,
    roleAssignments: ['ADMIN', 'CGM', 'DIRECTOR'],
  },
  {
    code: 'resource-gap',
    name: 'Resource Gap Engine',
    description: 'Workforce supply/demand gap detection and recommendations.',
    isEnabled: false,
    userAssignments: ['admin'],
  },
  {
    code: 'mpp-intelligence',
    name: 'MPP Intelligence',
    description: 'Manpower planning analytics, projections, and publication workflow.',
    isEnabled: false,
  },
];

/** The single development Admin account created by this seed. */
const DEV_ADMIN = {
  username: 'admin',
  email: 'admin@pwip.local',
  // Development-only credential. MUST be rotated before any non-local use —
  // this value exists solely so Phase 0.2 login can be exercised locally.
  password: 'Admin@123',
};

async function seedRoles(): Promise<Map<string, { id: string }>> {
  const rolesByCode = new Map<string, { id: string }>();

  for (const role of BASELINE_ROLES) {
    const record = await prisma.role.upsert({
      where: { code: role.code },
      update: { name: role.name, description: role.description },
      create: role,
    });
    rolesByCode.set(role.code, record);
    console.log(`  ✔ Role ready: ${role.code} (${role.name})`);
  }

  return rolesByCode;
}

/** Upserts every entry in `PERMISSION_CATALOGUE`, keyed on the derived `code` — mirrors `PermissionService.define`. */
async function seedPermissions(): Promise<Map<string, { id: string }>> {
  const permissionsByCode = new Map<string, { id: string }>();

  for (const permission of PERMISSION_CATALOGUE) {
    const code = buildPermissionCode(permission.resource, permission.action);

    const record = await prisma.permission.upsert({
      where: { code },
      update: { name: permission.name, description: permission.description },
      create: {
        resource: permission.resource,
        action: permission.action,
        code,
        name: permission.name,
        description: permission.description,
      },
    });
    permissionsByCode.set(code, record);
    console.log(`  ✔ Permission ready: ${code} (${permission.name})`);
  }

  return permissionsByCode;
}

/**
 * Grants each role in `ROLE_PERMISSION_ASSIGNMENTS` its listed permissions
 * via `RolePermission` upserts — exercising the full
 * Role → RolePermission → Permission chain the same way `UserRole` exercises
 * User → UserRole → Role.
 */
async function seedRolePermissionGrants(
  rolesByCode: Map<string, { id: string }>,
  permissionsByCode: Map<string, { id: string }>,
): Promise<void> {
  for (const [roleCode, permissionCodes] of Object.entries(ROLE_PERMISSION_ASSIGNMENTS)) {
    const role = rolesByCode.get(roleCode);
    if (!role) {
      throw new Error(`Role '${roleCode}' was not seeded — cannot grant its permissions.`);
    }

    for (const permissionCode of permissionCodes) {
      const permission = permissionsByCode.get(permissionCode);
      if (!permission) {
        throw new Error(
          `Permission '${permissionCode}' (assigned to role '${roleCode}') is not in PERMISSION_CATALOGUE — check for a typo.`,
        );
      }

      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }

    console.log(`  ✔ Role grants ready: ${roleCode} → ${permissionCodes.length} permission(s)`);
  }
}

/**
 * Upserts every entry in `FEATURE_FLAG_CATALOGUE`, then grants the declared
 * role-/user-level early-access overrides via `FeatureFlagAssignment`
 * upserts (keyed on the schema's `@@unique([featureFlagId, roleId])` /
 * `@@unique([featureFlagId, userId])` constraints — see the Phase 0.4 header
 * comment in `governance-audit-access.prisma` for why those are sufficient
 * without a CHECK constraint). Exercises the full
 * FeatureFlag → FeatureFlagAssignment chain end to end, and — transitively —
 * every tier `FeatureFlagResolutionService` evaluates (global / role-override
 * / user-override), exactly the spread the Phase 0.4 validation checklist
 * needs to demonstrate "Global enable/disable works" / "Role overrides work"
 * / "User overrides work" against real seeded data.
 *
 * Resolves role codes via the same `rolesByCode` map `seedRoles` builds
 * (mirroring `seedRolePermissionGrants`'s lookup pattern); resolves usernames
 * by direct lookup, since `seedDevAdmin` does not need to return its user
 * record for any other purpose and re-querying here keeps that function's
 * contract minimal.
 */
async function seedFeatureFlags(rolesByCode: Map<string, { id: string }>): Promise<void> {
  for (const flag of FEATURE_FLAG_CATALOGUE) {
    const record = await prisma.featureFlag.upsert({
      where: { code: flag.code },
      update: {
        name: flag.name,
        description: flag.description,
        isEnabled: flag.isEnabled,
      },
      create: {
        code: flag.code,
        name: flag.name,
        description: flag.description,
        isEnabled: flag.isEnabled,
      },
    });
    console.log(`  ✔ Feature flag ready: ${flag.code} (globally ${flag.isEnabled ? 'ON' : 'off'})`);

    for (const roleCode of flag.roleAssignments ?? []) {
      const role = rolesByCode.get(roleCode);
      if (!role) {
        throw new Error(
          `Role '${roleCode}' (assigned to feature flag '${flag.code}') was not seeded — check for a typo.`,
        );
      }

      await prisma.featureFlagAssignment.upsert({
        where: { featureFlagId_roleId: { featureFlagId: record.id, roleId: role.id } },
        update: {},
        create: { featureFlagId: record.id, roleId: role.id, userId: null },
      });
      console.log(`    ↳ Role override granted: ${flag.code} → ${roleCode}`);
    }

    for (const username of flag.userAssignments ?? []) {
      const user = await prisma.user.findUnique({ where: { username } });
      if (!user) {
        throw new Error(
          `User '${username}' (assigned to feature flag '${flag.code}') was not seeded — check for a typo.`,
        );
      }

      await prisma.featureFlagAssignment.upsert({
        where: { featureFlagId_userId: { featureFlagId: record.id, userId: user.id } },
        update: {},
        create: { featureFlagId: record.id, userId: user.id, roleId: null },
      });
      console.log(`    ↳ User override granted: ${flag.code} → ${username}`);
    }
  }
}

/**
 * Returns `{ id, username }` (rather than `void`, as in Phases 0.2-0.4) —
 * Phase 0.5's `seedAuditLog` needs a *real* user to act as the actor behind
 * its sample entries, and the dev Admin is the only user this script is
 * guaranteed to have created. Returning the minimal `{ id, username }` shape
 * (rather than the full `user` record) keeps the seam narrow and makes the
 * new dependency obvious at every call site — `main` has to thread a real
 * value through, not just "whatever `seedDevAdmin` happens to return."
 */
async function seedDevAdmin(adminRoleId: string): Promise<{ id: string; username: string }> {
  const passwordHash = await bcrypt.hash(DEV_ADMIN.password, SALT_ROUNDS);

  const user = await prisma.user.upsert({
    where: { username: DEV_ADMIN.username },
    update: {
      email: DEV_ADMIN.email,
      passwordHash,
      isActive: true,
    },
    create: {
      username: DEV_ADMIN.username,
      email: DEV_ADMIN.email,
      passwordHash,
      isActive: true,
    },
  });
  console.log(`  ✔ User ready: ${user.username} <${user.email}>`);

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: adminRoleId } },
    update: {},
    create: { userId: user.id, roleId: adminRoleId },
  });
  console.log(`  ✔ Role assignment ready: ${user.username} → ADMIN`);

  return { id: user.id, username: user.username };
}

/** Hours-ago helper — produces a `Date` staggered relative to "now," so seeded entries read as a believable, chronologically-ordered history rather than a pile of identical timestamps. Safe here (unlike in a Workflow script) because `seed.ts` is a plain ts-node script, not a resumable Workflow body — see the Workflow tool's documented `Date.now()` restriction, which does not apply to this file. */
function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * 60 * 60 * 1000);
}

/**
 * The forward-looking sibling of `hoursAgo` — used exclusively for
 * `TransferRequest.effectiveTransferDate` (see `TRANSFER_REQUEST_CATALOGUE`'s
 * header for why every fixture populates it with a genuine future date: it is
 * the literal field the user's first mandatory Phase 3.1 adjustment added so
 * future forecasting modules have something real to query).
 */
function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

/**
 * Representative sample audit entries — the **SEED DATA** the Phase 0.5 spec
 * asks for ("Create representative sample audit entries"). Deliberately
 * spans all three entity-type families a real audit trail will need to
 * describe in the foundations this unlocks:
 *
 *   - `User`     → `USER_LOGIN`, mirroring the genuine `@AuditAction('USER_LOGIN')`
 *                  now wired onto `AuthController.login` (see its header comment) —
 *                  proof the seed reflects real, in-situ recording behaviour,
 *                  not just a foundation-internal fixture
 *   - `Project`  → `PROJECT_UPDATE`, the canonical "something about a managed
 *                  entity changed" shape future business modules will record
 *   - `Transfer` → TWO entries sharing the *same* `(entityType, entityId)`
 *                  pair — `TRANSFER_REQUESTED` then `TRANSFER_APPROVED` —
 *                  deliberately chosen to give `GET /audit/entity/Transfer/...`
 *                  a genuine multi-event timeline to return, not just a
 *                  single isolated record. This is the one entity in the
 *                  sample set that demonstrates what "entity timeline
 *                  retrieval" is actually *for*.
 *
 *                  RECONCILED in Phase 3.1: these two entries originally read
 *                  `TRANSFER_INITIATED`/`TRANSFER_APPROVED` with
 *                  `{ fromProjectId, toProjectId }` metadata — a project-to-
 *                  project shape that predated, and conflicted with, the real
 *                  `TransferRequest` domain model the Transfer Hub Foundation
 *                  introduced (pool-to-pool, `{ fromStatus, toStatus, reason }`
 *                  — see `TransferRequestService.transition`). Updated here to
 *                  `TRANSFER_REQUESTED`/`TRANSFER_APPROVED` with
 *                  `{ fromStatus, toStatus }` metadata so this illustrative
 *                  Phase 0.5 fixture now matches the vocabulary the real
 *                  domain actually emits — exactly the discrepancy the
 *                  approved Phase 3.1 design review flagged as "almost
 *                  certainly placeholder/illustrative demo data written
 *                  before the real domain model existed... a one-line seed
 *                  fix, not a design blocker."
 *
 * Ordered oldest-first by `hoursAgo(...)` offset — `AuditService.getEntityTimeline`
 * sorts ascending, so seeding in chronological order means the data already
 * matches the shape the API will hand back, with no surprises when eyeballing it.
 */
const SAMPLE_AUDIT_ENTRIES: Array<{
  entityType: string;
  entityId: string;
  action: string;
  hoursAgoOffset: number;
  metadataJson?: Record<string, unknown>;
}> = [
  {
    entityType: 'Project',
    entityId: 'sample-project-0001',
    action: 'PROJECT_UPDATE',
    hoursAgoOffset: 96,
    metadataJson: { field: 'status', from: 'PLANNING', to: 'ACTIVE' },
  },
  {
    entityType: 'Transfer',
    entityId: 'sample-transfer-0001',
    action: 'TRANSFER_REQUESTED',
    hoursAgoOffset: 72,
    metadataJson: { fromStatus: 'DRAFT', toStatus: 'SUBMITTED' },
  },
  {
    entityType: 'Transfer',
    entityId: 'sample-transfer-0001',
    action: 'TRANSFER_APPROVED',
    hoursAgoOffset: 48,
    metadataJson: { fromStatus: 'SUBMITTED', toStatus: 'APPROVED' },
  },
  {
    entityType: 'User',
    entityId: 'sample-user-0002',
    action: 'USER_LOGIN',
    hoursAgoOffset: 24,
  },
  {
    entityType: 'Project',
    entityId: 'sample-project-0002',
    action: 'PROJECT_UPDATE',
    hoursAgoOffset: 6,
    metadataJson: { field: 'pmoHead', from: null, to: 'sample-user-0002' },
  },
];

/**
 * Seeds `SAMPLE_AUDIT_ENTRIES`, attributed to the dev Admin (`actor`) so the
 * data reflects a believable single-operator history rather than fictional
 * user IDs that would dangle (the audit model's FK-less, denormalized-actor
 * design — see `governance-audit-access.prisma`'s header comment — makes
 * dangling references *harmless*, but a seed script should still model
 * realistic data, not lean on that tolerance).
 *
 * --- Why this function is the one deliberate exception to the
 *     upsert-everywhere idempotency convention ---
 * Every other `seed*` function in this script is naturally idempotent: each
 * target model has a real unique key to `upsert` on (`Role.code`,
 * `User.username`, the `RolePermission`/`FeatureFlagAssignment` composite
 * keys, ...). `AuditLog` deliberately has *none* — see its Prisma model
 * comment: "an audit trail that can be edited after the fact is not an audit
 * trail," which extends naturally to "a row that can be `upsert`-matched and
 * silently overwritten is not append-only either." So instead of trying to
 * force an inappropriate `upsert` shape onto an append-only model, this
 * function checks `prisma.auditLog.count()` once up front and skips entirely
 * if *anything* is already present — re-running the seed converges to "at
 * least the sample data exists" without ever mutating or duplicating rows,
 * which is the correct idempotency contract for a model whose entire purpose
 * is "what is written here is permanent."
 */
async function seedAuditLog(actor: { id: string; username: string }): Promise<void> {
  const existingCount = await prisma.auditLog.count();
  if (existingCount > 0) {
    console.log(`  ↳ Skipped: ${existingCount} audit log entr${existingCount === 1 ? 'y' : 'ies'} already present (append-only — not re-seeding)`);
    return;
  }

  for (const entry of SAMPLE_AUDIT_ENTRIES) {
    await prisma.auditLog.create({
      data: {
        entityType: entry.entityType,
        entityId: entry.entityId,
        action: entry.action,
        actorUserId: actor.id,
        actorUsername: actor.username,
        timestamp: hoursAgo(entry.hoursAgoOffset),
        // `Prisma.InputJsonValue` is a recursive structural union that
        // TypeScript cannot match a plain `Record<string, unknown>` against
        // (it structurally resembles the `readonly InputJsonValue[]` arm of
        // the union and TS picks that branch to report against) — the
        // standard, narrowly-scoped fix Prisma's own docs recommend is this
        // explicit cast at the call site. Pre-existing latent type error
        // (present before Phase 1; surfaced here because `seedAllocations`'s
        // genuine end-to-end seed run is the first time this file has been
        // compiled all the way through by `ts-node` rather than only by the
        // looser project-level `tsc`).
        metadataJson: (entry.metadataJson ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
    console.log(`  ✔ Audit entry recorded: ${entry.action} → ${entry.entityType}/${entry.entityId}`);
  }
}

// =============================================================================
// Phase 1 — Organization Backbone seed data
// =============================================================================
// Seven catalogues, one per model, in the dependency order the FINAL Phase 1
// Schema Specification's "Seed Strategy" (§9) prescribes: SBG → ZIC →
// EmployeePool → GradeMaster → Employee → Project → Allocation. Each
// catalogue is deliberately small (3-8 rows) but shaped to make every
// "must prove" data point real, queryable seed data — not a documentation
// promise. The per-row commentary below names exactly which point each row
// (or pair of rows) exists to satisfy.

/** Two SBGs — enough to give `ZIC.sbgId` a real fan-out to seed against. */
const SBG_CATALOGUE: { code: string; name: string; description: string }[] = [
  {
    code: 'SBG-INFRA',
    name: 'Infrastructure SBG',
    description: 'Strategic Business Group covering highway, bridge, and transit infrastructure portfolios.',
  },
  {
    code: 'SBG-HOUSING',
    name: 'Building & Housing SBG',
    description: 'Strategic Business Group covering residential, institutional, and urban-housing portfolios.',
  },
];

/** Three ZICs spanning both SBGs — gives `EmployeePool`/`Project` real owners to reference, and `SBG.zics` a genuine fan-out to traverse. */
const ZIC_CATALOGUE: { code: string; name: string; description: string; sbgCode: string }[] = [
  {
    code: 'ZIC-NORTH',
    name: 'North Zone ZIC',
    description: 'Zonal Implementation Centre for northern-region infrastructure projects.',
    sbgCode: 'SBG-INFRA',
  },
  {
    code: 'ZIC-SOUTH',
    name: 'South Zone ZIC',
    description: 'Zonal Implementation Centre for southern-region infrastructure projects.',
    sbgCode: 'SBG-INFRA',
  },
  {
    code: 'ZIC-METRO-HOUSING',
    name: 'Metro Housing ZIC',
    description: 'Zonal Implementation Centre for metropolitan housing and institutional-building projects.',
    sbgCode: 'SBG-HOUSING',
  },
];

/**
 * Four pools — THREE locally owned (one per ZIC, `zicId` non-null) and ONE
 * deliberately **shared** (`zicCode: null` → seeded with `zicId: null`).
 *
 * `POOL-SHARED-SPECIALISTS` is the literal "shared pool example" the spec's
 * §9 Validation Strategy calls for: a pool that is organization-wide rather
 * than zonally scoped — the exact case `EmployeePool.zicId`'s nullability was
 * designed to represent (see the schema's `EmployeePool` doc-comment, which
 * names this precise scenario). `EMP-SPEC-0001` (seeded below, and the
 * employee at the centre of the multi-project allocation example) is drawn
 * from this pool — a specialist shared across zones is exactly the kind of
 * person multi-project concurrent allocation exists to describe.
 */
const EMPLOYEE_POOL_CATALOGUE: { code: string; name: string; description: string; zicCode: string | null }[] = [
  {
    code: 'POOL-NORTH-ENG',
    name: 'North Zone Engineering Pool',
    description: 'Engineering and site-execution staff deployed under ZIC-NORTH.',
    zicCode: 'ZIC-NORTH',
  },
  {
    code: 'POOL-SOUTH-ENG',
    name: 'South Zone Engineering Pool',
    description: 'Engineering and site-execution staff deployed under ZIC-SOUTH.',
    zicCode: 'ZIC-SOUTH',
  },
  {
    code: 'POOL-METRO-HOUSING',
    name: 'Metro Housing Pool',
    description: 'Project staff deployed under ZIC-METRO-HOUSING.',
    zicCode: 'ZIC-METRO-HOUSING',
  },
  {
    code: 'POOL-SHARED-SPECIALISTS',
    name: 'Shared Specialist Pool',
    description:
      'Organization-wide pool of specialists (no fixed ZIC) who are deployed across zones on an as-needed basis — the canonical "shared pool" the Phase 1 design review’s "shared pools vs. ZIC ownership" tension was resolved for.',
    zicCode: null,
  },
];

/**
 * Eight grades on a single comparable `sequence` axis, spanning BOTH sides of
 * the approved "S3-E6 planning focus" band — the literal "planning-grade
 * examples" the spec's §9 calls for. `S3` (sequence 3) through `E6`
 * (sequence 6) are marked `isPlanningFocus: true`; everything outside that
 * inclusive range (`S1`, `S2`, `E7`, `E9`) is `false`. This operationalizes
 * the schema's `GradeMaster` doc-comment directly as data: the WHOLE grade
 * spectrum is represented, and "what we focus planning on" is queryable
 * (`WHERE "isPlanningFocus" = true`), not a hardcoded range check anywhere.
 * `EMPLOYEE_CATALOGUE` below deliberately includes employees on grades from
 * BOTH subsets, so the distinction is provably real, not just catalogued.
 */
const GRADE_MASTER_CATALOGUE: { code: string; name: string; sequence: number; isPlanningFocus: boolean }[] = [
  { code: 'S1', name: 'Supervisor Grade 1', sequence: 1, isPlanningFocus: false },
  { code: 'S2', name: 'Supervisor Grade 2', sequence: 2, isPlanningFocus: false },
  { code: 'S3', name: 'Supervisor Grade 3', sequence: 3, isPlanningFocus: true },
  { code: 'E1', name: 'Executive Grade 1', sequence: 4, isPlanningFocus: true },
  { code: 'E3', name: 'Executive Grade 3', sequence: 5, isPlanningFocus: true },
  { code: 'E6', name: 'Executive Grade 6', sequence: 6, isPlanningFocus: true },
  { code: 'E7', name: 'Executive Grade 7', sequence: 7, isPlanningFocus: false },
  { code: 'E9', name: 'Executive Grade 9 (Senior Management)', sequence: 8, isPlanningFocus: false },
];

/**
 * Six employees spread across all four pools (including the shared one) and
 * across BOTH sides of the planning-focus boundary — `EMP-1001`/`EMP-1002`/
 * `EMP-SPEC-0001` sit on in-focus grades (`S3`/`E6`/`E3`); `EMP-1003`/
 * `EMP-1004`/`EMP-1005` sit on out-of-focus grades (`S1`/`E9`/`S2`). This is
 * what makes the planning-grade distinction queryable against real people,
 * not just the `GradeMaster` catalogue in isolation.
 *
 * `EMP-SPEC-0001` ("Imran Sheikh") is drawn from the shared specialist pool
 * and is the employee at the centre of `ALLOCATION_CATALOGUE`'s multi-project
 * concurrent-allocation example below — deliberately: a cross-zone specialist
 * is exactly the kind of person who legitimately splits time across projects.
 */
const EMPLOYEE_CATALOGUE: {
  employeeCode: string;
  name: string;
  designation: string;
  poolCode: string;
  gradeCode: string;
  dateOfJoining: Date;
}[] = [
  {
    employeeCode: 'EMP-1001',
    name: 'Asha Verma',
    designation: 'Project Engineer',
    poolCode: 'POOL-NORTH-ENG',
    gradeCode: 'S3',
    dateOfJoining: new Date('2021-04-12T00:00:00.000Z'),
  },
  {
    employeeCode: 'EMP-1002',
    name: 'Rohit Singh',
    designation: 'Senior Project Manager',
    poolCode: 'POOL-NORTH-ENG',
    gradeCode: 'E6',
    dateOfJoining: new Date('2018-07-01T00:00:00.000Z'),
  },
  {
    employeeCode: 'EMP-1003',
    name: 'Karan Mehta',
    designation: 'Site Supervisor',
    poolCode: 'POOL-SOUTH-ENG',
    gradeCode: 'S1',
    dateOfJoining: new Date('2023-01-09T00:00:00.000Z'),
  },
  {
    employeeCode: 'EMP-1004',
    name: 'Divya Nair',
    designation: 'General Manager',
    poolCode: 'POOL-METRO-HOUSING',
    gradeCode: 'E9',
    dateOfJoining: new Date('2015-11-23T00:00:00.000Z'),
  },
  {
    employeeCode: 'EMP-1005',
    name: 'Leela Krishnan',
    designation: 'Assistant Engineer',
    poolCode: 'POOL-SOUTH-ENG',
    gradeCode: 'S2',
    dateOfJoining: new Date('2024-06-17T00:00:00.000Z'),
  },
  {
    employeeCode: 'EMP-SPEC-0001',
    name: 'Imran Sheikh',
    designation: 'Specialist Consultant — Structural',
    poolCode: 'POOL-SHARED-SPECIALISTS',
    gradeCode: 'E3',
    dateOfJoining: new Date('2019-09-02T00:00:00.000Z'),
  },
];

/**
 * Five projects spanning four `status` values and FIVE distinct orders of
 * magnitude of `projectValue` — believable raw material for whatever
 * value-band thresholds the service layer ultimately derives (the spec's
 * "remove stored `valueBand`, derive in services" amendment means the seed's
 * job is to provide a believable *spread*, not to assert any particular band).
 *
 * `PRJ-1004` ("Riverfront Redevelopment Programme") is the literal "draft
 * project example" the spec's §9 calls for — `status: 'DRAFT'` — and
 * critically still carries a real, non-null, non-negative `projectValue`
 * (₹98,00,00,000.00), exactly as AMENDMENT 1 prescribes: "if projects must
 * exist before financial approval, solve through `status = DRAFT` ... not a
 * nullable `projectValue`." This row is the schema's amendment made visible
 * as data — proof the representation it mandated actually works end to end.
 */
const PROJECT_CATALOGUE: {
  code: string;
  name: string;
  description: string;
  projectValue: string;
  status: string;
  zicCode: string;
  plannedStartDate?: Date;
  plannedEndDate?: Date;
  actualEndDate?: Date;
}[] = [
  {
    code: 'PRJ-1001',
    name: 'Highway Expansion Phase II',
    description: 'Four-lane expansion of the NH-23 northern corridor.',
    projectValue: '250000000.00',
    status: 'ACTIVE',
    zicCode: 'ZIC-NORTH',
    plannedStartDate: new Date('2025-02-01T00:00:00.000Z'),
    plannedEndDate: new Date('2027-08-31T00:00:00.000Z'),
  },
  {
    code: 'PRJ-1002',
    name: 'Metro Housing Block C',
    description: 'Construction of a 12-tower residential block under the Metro Housing programme.',
    projectValue: '75000000.00',
    status: 'ACTIVE',
    zicCode: 'ZIC-METRO-HOUSING',
    plannedStartDate: new Date('2025-05-15T00:00:00.000Z'),
    plannedEndDate: new Date('2027-03-31T00:00:00.000Z'),
  },
  {
    code: 'PRJ-1003',
    name: 'Smart City Sensor Rollout',
    description: 'Deployment of traffic and utility sensor networks across the southern zone’s smart-city corridor.',
    projectValue: '12000000.00',
    status: 'PLANNED',
    zicCode: 'ZIC-SOUTH',
    plannedStartDate: new Date('2026-09-01T00:00:00.000Z'),
    plannedEndDate: new Date('2027-12-31T00:00:00.000Z'),
  },
  {
    code: 'PRJ-1004',
    name: 'Riverfront Redevelopment Programme',
    description:
      'Large-scale riverfront redevelopment programme awaiting final financial sanction — represented as DRAFT, per AMENDMENT 1, with a real, mandatory projectValue rather than a nullable one.',
    projectValue: '980000000.00',
    status: 'DRAFT',
    zicCode: 'ZIC-NORTH',
    plannedStartDate: new Date('2027-01-01T00:00:00.000Z'),
  },
  {
    code: 'PRJ-1005',
    name: 'Legacy Bridge Retrofit',
    description: 'Seismic retrofit of the Old Town Bridge — completed and closed out.',
    projectValue: '5000000.00',
    status: 'COMPLETED',
    zicCode: 'ZIC-SOUTH',
    plannedStartDate: new Date('2023-02-01T00:00:00.000Z'),
    plannedEndDate: new Date('2024-11-30T00:00:00.000Z'),
    actualEndDate: new Date('2024-11-18T00:00:00.000Z'),
  },
];

/**
 * Seven allocations — deliberately shaped to make every remaining "must
 * prove" point from the spec's §9 Validation Strategy real:
 *
 *   - MULTI-PROJECT ALLOCATION EXAMPLE: `EMP-SPEC-0001` carries TWO
 *     concurrent (`status: 'ACTIVE'`/`'PLANNED'`, both open-ended —
 *     `effectiveTo: undefined`) allocations — 60% on `PRJ-1001` and 30% on
 *     `PRJ-1002` — summing to 90%, i.e. ≤ 100%. This is the literal
 *     "multi-project allocation example" the spec calls for, and it is
 *     simultaneously a clean illustration of the service-layer invariant
 *     `AllocationService` owns (Risk 6.1): the database CHECK constraints
 *     validate each row's own `allocationPercent` independently (0-100); it
 *     is `AllocationService`'s job — not any single table's — to confirm
 *     that THIS employee's concurrent total never exceeds 100%, which this
 *     seed data satisfies by construction (90% ≤ 100%) without the database
 *     ever having to know the cross-row rule exists.
 *   - HISTORICAL / COMPLETED ALLOCATION: `EMP-1003` → `PRJ-1005` is
 *     `status: 'COMPLETED'` with a real, populated `effectiveTo` strictly
 *     after `effectiveFrom` — exercising AMENDMENT 2's effective-dating shape
 *     on genuinely-closed history (status transition + date, never deletion —
 *     see the schema's `Allocation` doc-comment).
 *   - FOUR DISTINCT `allocationType` VALUES across the set (`PRIMARY`,
 *     `SECONDARY`, `SHADOW`, `TEMPORARY`) — comfortably past the spec's
 *     "at least two distinct allocationType values" bar.
 */
const ALLOCATION_CATALOGUE: {
  employeeCode: string;
  projectCode: string;
  allocationPercent: string;
  allocationType: string;
  status: string;
  effectiveFrom: Date;
  effectiveTo?: Date;
  note?: string;
}[] = [
  {
    employeeCode: 'EMP-1001',
    projectCode: 'PRJ-1001',
    allocationPercent: '80.00',
    allocationType: 'PRIMARY',
    status: 'ACTIVE',
    effectiveFrom: new Date('2025-02-01T00:00:00.000Z'),
    note: 'Lead site engineer for the northern corridor expansion.',
  },
  {
    employeeCode: 'EMP-1002',
    projectCode: 'PRJ-1001',
    allocationPercent: '50.00',
    allocationType: 'PRIMARY',
    status: 'ACTIVE',
    effectiveFrom: new Date('2025-02-01T00:00:00.000Z'),
    note: 'Programme oversight — split with an internal review-board commitment.',
  },
  {
    employeeCode: 'EMP-SPEC-0001',
    projectCode: 'PRJ-1001',
    allocationPercent: '60.00',
    allocationType: 'PRIMARY',
    status: 'ACTIVE',
    effectiveFrom: new Date('2025-06-01T00:00:00.000Z'),
    note: 'Multi-project allocation example, leg 1 of 2 — structural specialist on the highway expansion (60%).',
  },
  {
    employeeCode: 'EMP-SPEC-0001',
    projectCode: 'PRJ-1002',
    allocationPercent: '30.00',
    allocationType: 'SECONDARY',
    status: 'PLANNED',
    effectiveFrom: new Date('2026-08-01T00:00:00.000Z'),
    note: 'Multi-project allocation example, leg 2 of 2 — concurrent secondary commitment to Metro Housing Block C (30%, total 90% ≤ 100%).',
  },
  {
    employeeCode: 'EMP-1003',
    projectCode: 'PRJ-1005',
    allocationPercent: '100.00',
    allocationType: 'PRIMARY',
    status: 'COMPLETED',
    effectiveFrom: new Date('2023-02-01T00:00:00.000Z'),
    effectiveTo: new Date('2024-11-18T00:00:00.000Z'),
    note: 'Historical/completed allocation example — closed out alongside the Legacy Bridge Retrofit’s actual completion.',
  },
  {
    employeeCode: 'EMP-1004',
    projectCode: 'PRJ-1002',
    allocationPercent: '40.00',
    allocationType: 'SHADOW',
    status: 'ACTIVE',
    effectiveFrom: new Date('2025-05-15T00:00:00.000Z'),
    note: 'Shadowing the programme for an eventual succession handover.',
  },
  {
    employeeCode: 'EMP-1005',
    projectCode: 'PRJ-1003',
    allocationPercent: '25.00',
    allocationType: 'TEMPORARY',
    status: 'PLANNED',
    effectiveFrom: new Date('2026-09-01T00:00:00.000Z'),
    note: 'Short-term deployment for the initial sensor-rollout survey phase.',
  },
];

/**
 * Phase 2.1 — Project & Financial Core seed data
 * =============================================================================
 * Three catalogues extending each of `PROJECT_CATALOGUE`'s five existing
 * projects with the new Phase 2.1 models — `ProjectFinancial`,
 * `ProjectMilestone`, `ProjectStatusTransition` (see `project-financial-core.
 * prisma` for the full schema-design rationale on each model's shape and
 * soft-delete posture). Declared together here, immediately after
 * `ALLOCATION_CATALOGUE`, mirroring this file's established "all catalogue
 * declarations for a domain block grouped together, all seed functions for
 * that block grouped together afterward" structure — these three are simply
 * the tail extension of the Organization-Backbone-and-beyond data block.
 * =============================================================================
 */

/**
 * One `ProjectFinancial` per existing project — a believable budget/actual/
 * contract spread that varies by project lifecycle stage, in the same
 * "believable spread across orders of magnitude" spirit `PROJECT_CATALOGUE`'s
 * own header describes for `projectValue`:
 *
 *   - `PRJ-1001`/`PRJ-1002` (ACTIVE): carry a populated `actualCost` that has
 *     drifted from `budgetedCost` in both directions — real, in-flight
 *     variance for the future variance/health UI to render meaningfully.
 *   - `PRJ-1003` (PLANNED): has not yet incurred real spend — `actualCost`
 *     is `null`, exactly mirroring how `Project.actualEndDate` is `null` for
 *     not-yet-concluded projects elsewhere in the seed.
 *   - `PRJ-1004` (DRAFT): the same "draft project example" `PROJECT_CATALOGUE`
 *     calls out — carries a real, mandatory `budgetedCost` (mirroring
 *     AMENDMENT 1's "real, non-null `projectValue` even while DRAFT" posture
 *     for its parent) but, consistent with being pre-sanction, no
 *     `actualCost`/`contractValue` yet.
 *   - `PRJ-1005` (COMPLETED): fully realized — `actualCost` populated and
 *     deliberately *under* `budgetedCost` (a closed-out project that came in
 *     under budget), giving the future variance view a believable
 *     "favourable variance" example alongside the unfavourable ones above.
 *
 * `varianceNotes` is populated only where there is a genuine, non-trivial
 * variance worth narrating — `null` is the honest answer for the rest, the
 * same "don't force a value where the truthful answer is absence" posture
 * `AuditLog.actorUserId`'s nullability and `Project.actualEndDate` already
 * model.
 */
const PROJECT_FINANCIAL_CATALOGUE: {
  projectCode: string;
  budgetedCost: string;
  actualCost?: string;
  contractValue?: string;
  currency: string;
  varianceNotes?: string;
}[] = [
  {
    projectCode: 'PRJ-1001',
    budgetedCost: '250000000.00',
    actualCost: '262500000.00',
    contractValue: '275000000.00',
    currency: 'INR',
    varianceNotes: 'Running ~5% over budget — material cost escalation on the northern corridor segment; under active review by programme oversight.',
  },
  {
    projectCode: 'PRJ-1002',
    budgetedCost: '75000000.00',
    actualCost: '71200000.00',
    contractValue: '78000000.00',
    currency: 'INR',
    varianceNotes: 'Tracking ~5% under budget at this stage of the residential block build-out.',
  },
  {
    projectCode: 'PRJ-1003',
    budgetedCost: '12000000.00',
    contractValue: '12500000.00',
    currency: 'INR',
  },
  {
    projectCode: 'PRJ-1004',
    budgetedCost: '980000000.00',
    currency: 'INR',
    varianceNotes: 'Pre-sanction — budget figure carried at the same order of magnitude as `projectValue`, per AMENDMENT 1’s "real, mandatory figure even while DRAFT" posture; no actuals or contract value exist yet.',
  },
  {
    projectCode: 'PRJ-1005',
    budgetedCost: '5000000.00',
    actualCost: '4650000.00',
    contractValue: '5200000.00',
    currency: 'INR',
    varianceNotes: 'Closed out ~7% under budget — a favourable-variance example for the future variance view.',
  },
];

/**
 * Two to three milestones per existing project — deliberately spanning every
 * `status` value this domain's free-form vocabulary defines (`PLANNED`,
 * `IN_PROGRESS`, `COMPLETED`, `DELAYED`, `CANCELLED`), and including at least
 * one genuine planned-vs-actual variance in both directions (a `DELAYED`
 * milestone whose `actualDate` has not yet landed, and a `COMPLETED` one
 * whose `actualDate` lands *after* its `plannedDate`) — real, non-trivial
 * raw material for the future `ProjectMilestoneTimeline` UI and the
 * "Schedule Stress" calculations `calculated-metrics.prisma` names as a
 * consumer of exactly this kind of data.
 *
 * `sequence` is per-project and 1-based (backed at the database layer by
 * `project_milestones_sequence_positive` and `@@unique([projectId,
 * sequence])` — see this migration's header).
 */
const PROJECT_MILESTONE_CATALOGUE: {
  projectCode: string;
  sequence: number;
  title: string;
  description?: string;
  plannedDate: Date;
  actualDate?: Date;
  status: string;
}[] = [
  // PRJ-1001 — Highway Expansion Phase II (ACTIVE)
  {
    projectCode: 'PRJ-1001',
    sequence: 1,
    title: 'Northern corridor groundbreaking',
    plannedDate: new Date('2025-02-15T00:00:00.000Z'),
    actualDate: new Date('2025-02-18T00:00:00.000Z'),
    status: 'COMPLETED',
  },
  {
    projectCode: 'PRJ-1001',
    sequence: 2,
    title: 'Segment 1 structural completion',
    description: 'Structural works complete on the first four-lane segment.',
    plannedDate: new Date('2026-04-30T00:00:00.000Z'),
    status: 'DELAYED',
  },
  {
    projectCode: 'PRJ-1001',
    sequence: 3,
    title: 'Final commissioning',
    plannedDate: new Date('2027-08-31T00:00:00.000Z'),
    status: 'PLANNED',
  },
  // PRJ-1002 — Metro Housing Block C (ACTIVE)
  {
    projectCode: 'PRJ-1002',
    sequence: 1,
    title: 'Foundation works complete',
    plannedDate: new Date('2025-08-31T00:00:00.000Z'),
    actualDate: new Date('2025-08-29T00:00:00.000Z'),
    status: 'COMPLETED',
  },
  {
    projectCode: 'PRJ-1002',
    sequence: 2,
    title: 'Tower superstructure — towers 1-6',
    plannedDate: new Date('2026-09-30T00:00:00.000Z'),
    status: 'IN_PROGRESS',
  },
  {
    projectCode: 'PRJ-1002',
    sequence: 3,
    title: 'Handover — phase 1 occupancy',
    plannedDate: new Date('2027-01-31T00:00:00.000Z'),
    status: 'PLANNED',
  },
  // PRJ-1003 — Smart City Sensor Rollout (PLANNED)
  {
    projectCode: 'PRJ-1003',
    sequence: 1,
    title: 'Sensor procurement finalized',
    plannedDate: new Date('2026-09-15T00:00:00.000Z'),
    status: 'PLANNED',
  },
  {
    projectCode: 'PRJ-1003',
    sequence: 2,
    title: 'Southern-corridor pilot deployment',
    plannedDate: new Date('2027-01-31T00:00:00.000Z'),
    status: 'PLANNED',
  },
  // PRJ-1004 — Riverfront Redevelopment Programme (DRAFT)
  {
    projectCode: 'PRJ-1004',
    sequence: 1,
    title: 'Financial sanction review',
    description: 'Awaiting final financial sanction before the programme can move out of DRAFT — see Project.description.',
    plannedDate: new Date('2026-12-15T00:00:00.000Z'),
    status: 'PLANNED',
  },
  {
    projectCode: 'PRJ-1004',
    sequence: 2,
    title: 'Preliminary survey (shelved pending sanction)',
    description: 'Originally scoped as an early task; shelved when sanction timelines slipped — retained as the CANCELLED example.',
    plannedDate: new Date('2026-03-01T00:00:00.000Z'),
    status: 'CANCELLED',
  },
  // PRJ-1005 — Legacy Bridge Retrofit (COMPLETED)
  {
    projectCode: 'PRJ-1005',
    sequence: 1,
    title: 'Seismic retrofit works complete',
    plannedDate: new Date('2024-10-31T00:00:00.000Z'),
    actualDate: new Date('2024-11-10T00:00:00.000Z'),
    status: 'COMPLETED',
  },
  {
    projectCode: 'PRJ-1005',
    sequence: 2,
    title: 'Final inspection & closeout',
    plannedDate: new Date('2024-11-30T00:00:00.000Z'),
    actualDate: new Date('2024-11-18T00:00:00.000Z'),
    status: 'COMPLETED',
  },
];

/**
 * A short, believable lifecycle-transition history for `PRJ-1004` — the
 * platform's one DRAFT project, and therefore the only project for which a
 * "moving toward approval" history is narratively honest (every other seeded
 * project is already ACTIVE/PLANNED/COMPLETED with no approval-in-progress
 * story to tell). `fromStatus`/`toStatus` use the same free-form lifecycle
 * vocabulary this domain's schema-file header documents (no enum — see its
 * design-review note); `actorUserId`/`actorUsername` are populated from the
 * seeded dev Admin at seed-time (mirroring `seedAuditLog`'s `actor` parameter
 * — see `seedProjectStatusTransitions` below), exactly the AuditLog-style
 * denormalized-actor shape `ProjectStatusTransition`'s doc-comment specifies.
 *
 * Ordered oldest-first by `hoursAgoOffset`, mirroring `SAMPLE_AUDIT_ENTRIES`'
 * convention — `transitionedAt` is derived via the same `hoursAgo(...)`
 * helper, so the seeded rows already read back in the chronological order
 * a real `ProjectLifecycleService` (Phase 2.3) timeline view will expect.
 */
const PROJECT_STATUS_TRANSITION_CATALOGUE: {
  projectCode: string;
  fromStatus: string;
  toStatus: string;
  hoursAgoOffset: number;
  reason?: string;
}[] = [
  {
    projectCode: 'PRJ-1004',
    fromStatus: 'DRAFT',
    toStatus: 'PENDING_APPROVAL',
    hoursAgoOffset: 36,
    reason: 'Submitted for financial sanction review ahead of the FY planning cycle.',
  },
];

/**
 * Phase 3.1 "Transfer Hub Foundation" — sample `TransferRequest` rows
 * exercising EVERY reachable terminal path through `WORKFLOW_DEFINITIONS.
 * TransferRequest`'s five-state machine (`DRAFT → SUBMITTED → {APPROVED,
 * REJECTED, CANCELLED}`, plus the bare `DRAFT` starting point), exactly the
 * "sample TransferRequest/TransferStatusTransition rows exercising each
 * lifecycle path" the approved Phase 3.1 design review's Migration Impact
 * section called for:
 *
 *   - `TRF-2026-000001` (`EMP-1001`) — still `DRAFT`: the "just created, not
 *     yet submitted" example — the one row with NO transitions yet, proving
 *     a request can exist and be queryable before its lifecycle has begun.
 *   - `TRF-2026-000002` (`EMP-1002`) — `DRAFT → SUBMITTED → APPROVED`: the
 *     "decision reached" example, carrying real `decidedBy*`/`decidedAt`/
 *     `decisionRemarks` values — proof the mandatory Phase 3.1 rename
 *     ("both APPROVED and REJECTED are decision outcomes") is populated data,
 *     not just a schema column nobody writes to.
 *   - `TRF-2026-000003` (`EMP-1003`) — `DRAFT → SUBMITTED → REJECTED`: the
 *     other decision outcome, equally carrying `decidedBy*`/`decidedAt`/
 *     `decisionRemarks` — the exact symmetry the rename rationale describes.
 *   - `TRF-2026-000004` (`EMP-1005`) — `DRAFT → SUBMITTED → CANCELLED`: the
 *     "withdrawn by its own requester" example — the one approved-design
 *     ADDITION to the base workflow (`SUBMITTED → CANCELLED`), and notably
 *     a TERMINAL state that is NOT a "decision" (no `decidedBy*` stamped —
 *     mirrors `TransferRequestService.transition`'s `isDecision` guard,
 *     which is `false` for `CANCELLED` regardless of `fromStatus`).
 *
 * Employees and pools are drawn straight from `EMPLOYEE_CATALOGUE`/
 * `EMPLOYEE_POOL_CATALOGUE` — each fixture moves its employee BETWEEN two
 * DISTINCT pools (the same `assertDistinctPools` rule `TransferRequestService.
 * create` enforces), and deliberately uses FOUR DIFFERENT employees so no
 * fixture collides with `assertEmployeeNotInTransition`'s "at most one
 * DRAFT/SUBMITTED request per employee" rule — exactly the constraint that
 * rule polices, made visible as internally-consistent seed data.
 *
 * `effectiveTransferDate` is populated on every fixture (a future date,
 * `effectiveDaysFromNow` days out) — the literal field the first of the
 * user's three mandatory Phase 3.1 adjustments introduced specifically so
 * "future Resource Gap, Workforce Planning, Capacity Planning, and
 * Deployment modules will need this date for forecasting." Seeding it now
 * means those future modules' own seed/integration work will find real,
 * non-null values to query against from day one.
 *
 * `requestNumber` values follow the exact `TRF-{year}-{6-digit sequence}`
 * shape `TransferRequestService.generateRequestNumber` produces — chosen
 * to read as genuine output of that method, not an arbitrary seed-only key.
 *
 * `transitions` is ordered oldest-first by `hoursAgoOffset` (mirroring
 * `SAMPLE_AUDIT_ENTRIES`/`PROJECT_STATUS_TRANSITION_CATALOGUE`'s convention)
 * and is the SOLE source of truth for each fixture's final `status` and
 * (where applicable) `decidedAt`/`decisionRemarks` — `seedTransferRequests`
 * derives both from the last entry, so the created row and its permanent
 * trail can never disagree about "where this request ended up."
 */
const TRANSFER_REQUEST_CATALOGUE: {
  requestNumber: string;
  employeeCode: string;
  sourcePoolCode: string;
  destinationPoolCode: string;
  businessReason: string;
  remarks?: string;
  requestedAtHoursAgo: number;
  effectiveDaysFromNow: number;
  transitions: {
    fromStatus: string;
    toStatus: string;
    hoursAgoOffset: number;
    reason?: string;
    isDecision: boolean;
  }[];
}[] = [
  {
    requestNumber: 'TRF-2026-000001',
    employeeCode: 'EMP-1001',
    sourcePoolCode: 'POOL-NORTH-ENG',
    destinationPoolCode: 'POOL-SOUTH-ENG',
    businessReason: 'Site-execution staffing gap on the South Zone programme requires an experienced Project Engineer.',
    requestedAtHoursAgo: 18,
    effectiveDaysFromNow: 45,
    transitions: [],
  },
  {
    requestNumber: 'TRF-2026-000002',
    employeeCode: 'EMP-1002',
    sourcePoolCode: 'POOL-NORTH-ENG',
    destinationPoolCode: 'POOL-METRO-HOUSING',
    businessReason: 'Metro Housing programme needs a Senior Project Manager for its upcoming execution phase.',
    remarks: 'Coordinated with both ZIC heads ahead of submission.',
    requestedAtHoursAgo: 96,
    effectiveDaysFromNow: 30,
    transitions: [
      { fromStatus: 'DRAFT', toStatus: 'SUBMITTED', hoursAgoOffset: 84, reason: 'Business case finalised; submitting for review.', isDecision: false },
      { fromStatus: 'SUBMITTED', toStatus: 'APPROVED', hoursAgoOffset: 30, reason: 'Staffing need confirmed by destination pool owner — approved.', isDecision: true },
    ],
  },
  {
    requestNumber: 'TRF-2026-000003',
    employeeCode: 'EMP-1003',
    sourcePoolCode: 'POOL-SOUTH-ENG',
    destinationPoolCode: 'POOL-NORTH-ENG',
    businessReason: 'North Zone requested additional site-supervision coverage for its Q3 execution ramp-up.',
    requestedAtHoursAgo: 120,
    effectiveDaysFromNow: 21,
    transitions: [
      { fromStatus: 'DRAFT', toStatus: 'SUBMITTED', hoursAgoOffset: 110, reason: 'Submitting for North Zone review.', isDecision: false },
      { fromStatus: 'SUBMITTED', toStatus: 'REJECTED', hoursAgoOffset: 50, reason: 'South Zone cannot release this role before its own milestone freeze — request declined for this cycle.', isDecision: true },
    ],
  },
  {
    requestNumber: 'TRF-2026-000004',
    employeeCode: 'EMP-1005',
    sourcePoolCode: 'POOL-SOUTH-ENG',
    destinationPoolCode: 'POOL-SHARED-SPECIALISTS',
    businessReason: 'Proposed secondment into the Shared Specialist Pool to broaden cross-zone exposure.',
    requestedAtHoursAgo: 70,
    effectiveDaysFromNow: 60,
    transitions: [
      { fromStatus: 'DRAFT', toStatus: 'SUBMITTED', hoursAgoOffset: 65, reason: 'Submitting for consideration.', isDecision: false },
      { fromStatus: 'SUBMITTED', toStatus: 'CANCELLED', hoursAgoOffset: 40, reason: 'Withdrawn by requester — the employee accepted a different internal opportunity.', isDecision: false },
    ],
  },
];

/** Upserts every entry in `SBG_CATALOGUE`, keyed on `code`. */
async function seedSBGs(): Promise<Map<string, { id: string }>> {
  const sbgsByCode = new Map<string, { id: string }>();

  for (const sbg of SBG_CATALOGUE) {
    const record = await prisma.sBG.upsert({
      where: { code: sbg.code },
      update: { name: sbg.name, description: sbg.description },
      create: sbg,
    });
    sbgsByCode.set(sbg.code, record);
    console.log(`  ✔ SBG ready: ${sbg.code} (${sbg.name})`);
  }

  return sbgsByCode;
}

/** Upserts every entry in `ZIC_CATALOGUE`, resolving `sbgId` via `sbgsByCode` (mirrors `seedRolePermissionGrants`'s lookup-and-fail-loud pattern). */
async function seedZICs(sbgsByCode: Map<string, { id: string }>): Promise<Map<string, { id: string }>> {
  const zicsByCode = new Map<string, { id: string }>();

  for (const zic of ZIC_CATALOGUE) {
    const sbg = sbgsByCode.get(zic.sbgCode);
    if (!sbg) {
      throw new Error(`SBG '${zic.sbgCode}' was not seeded — cannot create ZIC '${zic.code}'.`);
    }

    const record = await prisma.zIC.upsert({
      where: { code: zic.code },
      update: { name: zic.name, description: zic.description, sbgId: sbg.id },
      create: { code: zic.code, name: zic.name, description: zic.description, sbgId: sbg.id },
    });
    zicsByCode.set(zic.code, record);
    console.log(`  ✔ ZIC ready: ${zic.code} (${zic.name}) → ${zic.sbgCode}`);
  }

  return zicsByCode;
}

/**
 * Upserts every entry in `EMPLOYEE_POOL_CATALOGUE`, resolving `zicId` via
 * `zicsByCode` — EXCEPT for rows whose `zicCode` is `null`, which are seeded
 * with `zicId: null` directly. That one branch is what actually plants the
 * spec's "shared pool example" in the database — see the catalogue's header
 * comment for which row this is and why.
 */
async function seedEmployeePools(zicsByCode: Map<string, { id: string }>): Promise<Map<string, { id: string }>> {
  const poolsByCode = new Map<string, { id: string }>();

  for (const pool of EMPLOYEE_POOL_CATALOGUE) {
    let zicId: string | null = null;
    if (pool.zicCode !== null) {
      const zic = zicsByCode.get(pool.zicCode);
      if (!zic) {
        throw new Error(`ZIC '${pool.zicCode}' was not seeded — cannot create EmployeePool '${pool.code}'.`);
      }
      zicId = zic.id;
    }

    const record = await prisma.employeePool.upsert({
      where: { code: pool.code },
      update: { name: pool.name, description: pool.description, zicId },
      create: { code: pool.code, name: pool.name, description: pool.description, zicId },
    });
    poolsByCode.set(pool.code, record);
    console.log(`  ✔ EmployeePool ready: ${pool.code} (${pool.name}) → ${pool.zicCode ?? 'SHARED (zicId: null)'}`);
  }

  return poolsByCode;
}

/** Upserts every entry in `GRADE_MASTER_CATALOGUE`, keyed on `code`. */
async function seedGradeMasters(): Promise<Map<string, { id: string }>> {
  const gradesByCode = new Map<string, { id: string }>();

  for (const grade of GRADE_MASTER_CATALOGUE) {
    const record = await prisma.gradeMaster.upsert({
      where: { code: grade.code },
      update: { name: grade.name, sequence: grade.sequence, isPlanningFocus: grade.isPlanningFocus },
      create: grade,
    });
    gradesByCode.set(grade.code, record);
    console.log(
      `  ✔ GradeMaster ready: ${grade.code} (sequence ${grade.sequence}, planning-focus: ${grade.isPlanningFocus ? 'yes' : 'no'})`,
    );
  }

  return gradesByCode;
}

/** Upserts every entry in `EMPLOYEE_CATALOGUE`, resolving `poolId`/`gradeId` via the maps `seedEmployeePools`/`seedGradeMasters` return. */
async function seedEmployees(
  poolsByCode: Map<string, { id: string }>,
  gradesByCode: Map<string, { id: string }>,
): Promise<Map<string, { id: string }>> {
  const employeesByCode = new Map<string, { id: string }>();

  for (const employee of EMPLOYEE_CATALOGUE) {
    const pool = poolsByCode.get(employee.poolCode);
    if (!pool) {
      throw new Error(`EmployeePool '${employee.poolCode}' was not seeded — cannot create Employee '${employee.employeeCode}'.`);
    }
    const grade = gradesByCode.get(employee.gradeCode);
    if (!grade) {
      throw new Error(`GradeMaster '${employee.gradeCode}' was not seeded — cannot create Employee '${employee.employeeCode}'.`);
    }

    const record = await prisma.employee.upsert({
      where: { employeeCode: employee.employeeCode },
      update: {
        name: employee.name,
        designation: employee.designation,
        poolId: pool.id,
        gradeId: grade.id,
        dateOfJoining: employee.dateOfJoining,
      },
      create: {
        employeeCode: employee.employeeCode,
        name: employee.name,
        designation: employee.designation,
        poolId: pool.id,
        gradeId: grade.id,
        dateOfJoining: employee.dateOfJoining,
      },
    });
    employeesByCode.set(employee.employeeCode, record);
    console.log(`  ✔ Employee ready: ${employee.employeeCode} (${employee.name}) → ${employee.poolCode} / ${employee.gradeCode}`);
  }

  return employeesByCode;
}

/**
 * Upserts every entry in `PROJECT_CATALOGUE`, resolving `zicId` via
 * `zicsByCode`. `projectValue` is passed as a string — Prisma's `Decimal`
 * input accepts numeric strings directly and this avoids any
 * floating-point round-tripping through a JS `number` for a financial column
 * that is `@db.Decimal(18, 2)` specifically to avoid exactly that.
 */
async function seedProjects(zicsByCode: Map<string, { id: string }>): Promise<Map<string, { id: string }>> {
  const projectsByCode = new Map<string, { id: string }>();

  for (const project of PROJECT_CATALOGUE) {
    const zic = zicsByCode.get(project.zicCode);
    if (!zic) {
      throw new Error(`ZIC '${project.zicCode}' was not seeded — cannot create Project '${project.code}'.`);
    }

    const record = await prisma.project.upsert({
      where: { code: project.code },
      update: {
        name: project.name,
        description: project.description,
        projectValue: project.projectValue,
        status: project.status,
        zicId: zic.id,
        plannedStartDate: project.plannedStartDate,
        plannedEndDate: project.plannedEndDate,
        actualEndDate: project.actualEndDate,
      },
      create: {
        code: project.code,
        name: project.name,
        description: project.description,
        projectValue: project.projectValue,
        status: project.status,
        zicId: zic.id,
        plannedStartDate: project.plannedStartDate,
        plannedEndDate: project.plannedEndDate,
        actualEndDate: project.actualEndDate,
      },
    });
    projectsByCode.set(project.code, record);
    console.log(`  ✔ Project ready: ${project.code} (${project.name}) — ${project.status}, value ${project.projectValue}`);
  }

  return projectsByCode;
}

/**
 * Creates every entry in `ALLOCATION_CATALOGUE` — count-guarded, exactly
 * mirroring `seedAuditLog`'s strategy (see its header comment for the full
 * rationale: `Allocation`, like `AuditLog`, has no natural unique key to
 * `upsert` on, and an append-preferring history model — see the schema's
 * `Allocation` doc-comment on "status transition plus effectiveTo, never
 * deletion" — should converge to "the sample history exists" rather than
 * risk being silently duplicated by a re-run).
 */
async function seedAllocations(
  employeesByCode: Map<string, { id: string }>,
  projectsByCode: Map<string, { id: string }>,
): Promise<void> {
  const existingCount = await prisma.allocation.count();
  if (existingCount > 0) {
    console.log(`  ↳ Skipped: ${existingCount} allocation${existingCount === 1 ? '' : 's'} already present (append-preferring — not re-seeding)`);
    return;
  }

  for (const allocation of ALLOCATION_CATALOGUE) {
    const employee = employeesByCode.get(allocation.employeeCode);
    if (!employee) {
      throw new Error(`Employee '${allocation.employeeCode}' was not seeded — cannot create its Allocation.`);
    }
    const project = projectsByCode.get(allocation.projectCode);
    if (!project) {
      throw new Error(`Project '${allocation.projectCode}' was not seeded — cannot create Allocation against it.`);
    }

    await prisma.allocation.create({
      data: {
        employeeId: employee.id,
        projectId: project.id,
        allocationPercent: allocation.allocationPercent,
        allocationType: allocation.allocationType,
        status: allocation.status,
        effectiveFrom: allocation.effectiveFrom,
        effectiveTo: allocation.effectiveTo,
        note: allocation.note,
      },
    });
    console.log(
      `  ✔ Allocation recorded: ${allocation.employeeCode} → ${allocation.projectCode} (${allocation.allocationPercent}%, ${allocation.allocationType}, ${allocation.status})`,
    );
  }
}

/**
 * Upserts every entry in `PROJECT_FINANCIAL_CATALOGUE`, keyed on the strict
 * 1:1 `projectId` unique constraint — `ProjectFinancial` has a real natural
 * key to `upsert` on (unlike `Allocation`/`AuditLog`), so this follows the
 * same idempotent-upsert shape as `seedProjects`/`seedSBGs`/etc., not the
 * count-guard shape `seedAllocations`/`seedAuditLog` use for keyless,
 * append-preferring models. Decimal figures are passed as strings for the
 * same `@db.Decimal(18, 2)` round-tripping reason `seedProjects`'s header
 * documents for `projectValue`.
 */
async function seedProjectFinancials(projectsByCode: Map<string, { id: string }>): Promise<void> {
  for (const financial of PROJECT_FINANCIAL_CATALOGUE) {
    const project = projectsByCode.get(financial.projectCode);
    if (!project) {
      throw new Error(`Project '${financial.projectCode}' was not seeded — cannot create its ProjectFinancial.`);
    }

    await prisma.projectFinancial.upsert({
      where: { projectId: project.id },
      update: {
        budgetedCost: financial.budgetedCost,
        actualCost: financial.actualCost,
        contractValue: financial.contractValue,
        currency: financial.currency,
        varianceNotes: financial.varianceNotes,
      },
      create: {
        projectId: project.id,
        budgetedCost: financial.budgetedCost,
        actualCost: financial.actualCost,
        contractValue: financial.contractValue,
        currency: financial.currency,
        varianceNotes: financial.varianceNotes,
      },
    });
    console.log(
      `  ✔ ProjectFinancial ready: ${financial.projectCode} (budget ${financial.currency} ${financial.budgetedCost}${financial.actualCost ? `, actual ${financial.currency} ${financial.actualCost}` : ', no actuals yet'})`,
    );
  }
}

/**
 * Creates every entry in `PROJECT_MILESTONE_CATALOGUE` — count-guarded
 * per project, mirroring `seedAllocations`'s strategy: `ProjectMilestone`
 * has no single natural key spanning the whole catalogue to `upsert` on
 * (`@@unique([projectId, sequence])` is composite and per-project), and —
 * exactly like `Allocation` — it is an append-preferring history model
 * whose own `status` vocabulary models retirement as a transition
 * (`CANCELLED`), never a deletion (see this model's doc-comment). Guarding
 * per project (rather than globally, as `seedAuditLog` does for the single
 * cross-cutting `AuditLog` table) means a future catalogue addition for a
 * project that has no milestones yet will still seed correctly on a re-run,
 * without risking duplication for projects that already have theirs.
 */
async function seedProjectMilestones(projectsByCode: Map<string, { id: string }>): Promise<void> {
  for (const projectCode of new Set(PROJECT_MILESTONE_CATALOGUE.map((m) => m.projectCode))) {
    const project = projectsByCode.get(projectCode);
    if (!project) {
      throw new Error(`Project '${projectCode}' was not seeded — cannot create its ProjectMilestones.`);
    }

    const existingCount = await prisma.projectMilestone.count({ where: { projectId: project.id } });
    if (existingCount > 0) {
      console.log(`  ↳ Skipped: ${projectCode} already has ${existingCount} milestone${existingCount === 1 ? '' : 's'} (append-preferring — not re-seeding)`);
      continue;
    }

    const milestonesForProject = PROJECT_MILESTONE_CATALOGUE.filter((m) => m.projectCode === projectCode);
    for (const milestone of milestonesForProject) {
      await prisma.projectMilestone.create({
        data: {
          projectId: project.id,
          sequence: milestone.sequence,
          title: milestone.title,
          description: milestone.description,
          plannedDate: milestone.plannedDate,
          actualDate: milestone.actualDate,
          status: milestone.status,
        },
      });
      console.log(`  ✔ ProjectMilestone recorded: ${projectCode} #${milestone.sequence} — ${milestone.title} (${milestone.status})`);
    }
  }
}

/**
 * Creates every entry in `PROJECT_STATUS_TRANSITION_CATALOGUE`, attributed to
 * the dev Admin (`actor`) — count-guarded globally, exactly mirroring
 * `seedAuditLog`'s strategy and rationale verbatim: `ProjectStatusTransition`,
 * like `AuditLog`, is append-only with no natural unique key to `upsert` on
 * ("a row that can be `upsert`-matched and silently overwritten is not
 * append-only either"), so this checks `prisma.projectStatusTransition.
 * count()` once up front and skips entirely if anything is already present.
 * `transitionedAt` is derived via the same `hoursAgo(...)` helper
 * `seedAuditLog` uses, for the same "seed in chronological order so the data
 * already matches what an ascending-sorted timeline view will return" reason.
 */
async function seedProjectStatusTransitions(
  projectsByCode: Map<string, { id: string }>,
  actor: { id: string; username: string },
): Promise<void> {
  const existingCount = await prisma.projectStatusTransition.count();
  if (existingCount > 0) {
    console.log(`  ↳ Skipped: ${existingCount} status transition${existingCount === 1 ? '' : 's'} already present (append-only — not re-seeding)`);
    return;
  }

  for (const transition of PROJECT_STATUS_TRANSITION_CATALOGUE) {
    const project = projectsByCode.get(transition.projectCode);
    if (!project) {
      throw new Error(`Project '${transition.projectCode}' was not seeded — cannot create its ProjectStatusTransition.`);
    }

    await prisma.projectStatusTransition.create({
      data: {
        projectId: project.id,
        fromStatus: transition.fromStatus,
        toStatus: transition.toStatus,
        actorUserId: actor.id,
        actorUsername: actor.username,
        reason: transition.reason,
        transitionedAt: hoursAgo(transition.hoursAgoOffset),
      },
    });
    console.log(
      `  ✔ ProjectStatusTransition recorded: ${transition.projectCode} ${transition.fromStatus} → ${transition.toStatus} (by ${actor.username})`,
    );
  }
}

/**
 * Creates every entry in `TRANSFER_REQUEST_CATALOGUE` — Phase 3.1's "Transfer
 * Hub Foundation" sample data — together with its full `TransferStatusTransition`
 * trail, attributed to the seeded dev Admin (the same `actor` shape `seedAuditLog`/
 * `seedProjectStatusTransitions` use; in a real flow the requester and decider
 * would usually differ, but the dev Admin is the only seeded actor with every
 * `transfer.*` permission, so it stands in for both roles here exactly as it
 * already does for `PROJECT_STATUS_TRANSITION_CATALOGUE`'s `actorUserId`/
 * `actorUsername`).
 *
 * Count-guarded like `seedAllocations`/`seedProjectStatusTransitions` (keyless,
 * append-preferring rows — re-running the seed must not duplicate them).
 *
 * Each fixture's final `status` and (where the last transition `isDecision`)
 * `decidedByUserId`/`decidedByUsername`/`decidedAt`/`decisionRemarks` are
 * derived from the LAST entry in its `transitions` array — never asserted
 * independently — so the created `TransferRequest` row and its permanent
 * `transfer_status_transitions` trail are guaranteed to agree on where the
 * request ended up, mirroring the exact invariant `TransferRequestService.
 * transition` maintains at runtime (one statement updates both).
 */
async function seedTransferRequests(
  employeesByCode: Map<string, { id: string }>,
  poolsByCode: Map<string, { id: string }>,
  actor: { id: string; username: string },
): Promise<void> {
  const existingCount = await prisma.transferRequest.count();
  if (existingCount > 0) {
    console.log(`  ↳ Skipped: ${existingCount} transfer request${existingCount === 1 ? '' : 's'} already present (append-preferring — not re-seeding)`);
    return;
  }

  for (const fixture of TRANSFER_REQUEST_CATALOGUE) {
    const employee = employeesByCode.get(fixture.employeeCode);
    if (!employee) {
      throw new Error(`Employee '${fixture.employeeCode}' was not seeded — cannot create its TransferRequest.`);
    }
    const sourcePool = poolsByCode.get(fixture.sourcePoolCode);
    if (!sourcePool) {
      throw new Error(`EmployeePool '${fixture.sourcePoolCode}' was not seeded — cannot create TransferRequest against it.`);
    }
    const destinationPool = poolsByCode.get(fixture.destinationPoolCode);
    if (!destinationPool) {
      throw new Error(`EmployeePool '${fixture.destinationPoolCode}' was not seeded — cannot create TransferRequest against it.`);
    }

    const lastTransition = fixture.transitions[fixture.transitions.length - 1];
    const finalStatus = lastTransition ? lastTransition.toStatus : 'DRAFT';
    const decision = lastTransition?.isDecision
      ? {
          decidedByUserId: actor.id,
          decidedByUsername: actor.username,
          decidedAt: hoursAgo(lastTransition.hoursAgoOffset),
          decisionRemarks: lastTransition.reason,
        }
      : {};

    const transferRequest = await prisma.transferRequest.create({
      data: {
        requestNumber: fixture.requestNumber,
        status: finalStatus,
        businessReason: fixture.businessReason,
        remarks: fixture.remarks,
        requestedAt: hoursAgo(fixture.requestedAtHoursAgo),
        effectiveTransferDate: daysFromNow(fixture.effectiveDaysFromNow),
        requestedByUserId: actor.id,
        requestedByUsername: actor.username,
        employee: { connect: { id: employee.id } },
        sourcePool: { connect: { id: sourcePool.id } },
        destinationPool: { connect: { id: destinationPool.id } },
        ...decision,
      },
    });

    for (const transition of fixture.transitions) {
      await prisma.transferStatusTransition.create({
        data: {
          transferRequestId: transferRequest.id,
          fromStatus: transition.fromStatus,
          toStatus: transition.toStatus,
          actorUserId: actor.id,
          actorUsername: actor.username,
          reason: transition.reason,
          transitionedAt: hoursAgo(transition.hoursAgoOffset),
        },
      });
    }

    console.log(
      `  ✔ TransferRequest recorded: ${fixture.requestNumber} — ${fixture.employeeCode} ${fixture.sourcePoolCode} → ${fixture.destinationPoolCode} (status: ${finalStatus}, ${fixture.transitions.length} transition${fixture.transitions.length === 1 ? '' : 's'})`,
    );
  }
}

async function main(): Promise<void> {
  console.log('— PWIP seed: starting —');

  console.log('Seeding baseline roles...');
  const rolesByCode = await seedRoles();

  const adminRole = rolesByCode.get('ADMIN');
  if (!adminRole) {
    throw new Error('ADMIN role was not created — cannot assign the dev admin user.');
  }

  console.log('Seeding development Admin user...');
  const devAdmin = await seedDevAdmin(adminRole.id);

  console.log('Seeding representative permission catalogue...');
  const permissionsByCode = await seedPermissions();

  console.log('Granting representative role → permission assignments...');
  await seedRolePermissionGrants(rolesByCode, permissionsByCode);

  console.log('Seeding example feature flags and early-access overrides...');
  await seedFeatureFlags(rolesByCode);

  console.log('Seeding representative audit log entries...');
  await seedAuditLog(devAdmin);

  console.log('Seeding Organization Backbone: SBGs...');
  const sbgsByCode = await seedSBGs();

  console.log('Seeding Organization Backbone: ZICs...');
  const zicsByCode = await seedZICs(sbgsByCode);

  console.log('Seeding Organization Backbone: Employee Pools (including the shared pool example)...');
  const poolsByCode = await seedEmployeePools(zicsByCode);

  console.log('Seeding Organization Backbone: Grade Masters (spanning both sides of the S3-E6 planning-focus band)...');
  const gradesByCode = await seedGradeMasters();

  console.log('Seeding Organization Backbone: Employees...');
  const employeesByCode = await seedEmployees(poolsByCode, gradesByCode);

  console.log('Seeding Organization Backbone: Projects (including the DRAFT project example)...');
  const projectsByCode = await seedProjects(zicsByCode);

  console.log('Seeding Organization Backbone: Allocations (including the multi-project and historical examples)...');
  await seedAllocations(employeesByCode, projectsByCode);

  console.log('Seeding Project & Financial Core: Project Financials...');
  await seedProjectFinancials(projectsByCode);

  console.log('Seeding Project & Financial Core: Project Milestones...');
  await seedProjectMilestones(projectsByCode);

  console.log('Seeding Project & Financial Core: Project Status Transitions (the DRAFT → PENDING_APPROVAL example)...');
  await seedProjectStatusTransitions(projectsByCode, devAdmin);

  console.log('Seeding Transfer Hub Foundation: Transfer Requests (every lifecycle path — DRAFT/APPROVED/REJECTED/CANCELLED)...');
  await seedTransferRequests(employeesByCode, poolsByCode, devAdmin);

  console.log('— PWIP seed: complete —');
  console.log('');
  console.log('Development Admin credentials (local use only):');
  console.log(`  username: ${DEV_ADMIN.username}`);
  console.log(`  password: ${DEV_ADMIN.password}`);
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
