/**
 * PWIP — Database Seed Script
 * =============================================================================
 * Phase 0.2 — Authentication Foundation
 * Phase 0.3 — Authorization & RBAC Foundation
 * Phase 0.4 — Feature Flag Foundation
 * Phase 0.5 — Audit Foundation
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
 *      multi-event timeline for one sample transfer (`TRANSFER_INITIATED`
 *      → `TRANSFER_APPROVED`) — so `GET /audit/recent` and
 *      `GET /audit/entity/:type/:id` both have something real to return
 *      (see `seedAuditLog`'s header comment for the full rationale)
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

import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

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
  CGM: [
    'project.read', 'project.approve',
    'employee.read',
    'transfer.read', 'transfer.approve',
    'mpp.read',
    'governance.read', 'governance.override', 'governance.audit_view',
  ],

  // Director: directorate-level oversight and approval — read + approve, no override.
  DIRECTOR: [
    'project.read', 'project.approve',
    'employee.read',
    'transfer.read', 'transfer.approve',
    'mpp.read',
    'governance.read',
  ],

  // PMO Head: operational management of projects/MPP, plus transfer initiation.
  PMO_HEAD: [
    'project.read', 'project.create', 'project.update',
    'employee.read',
    'transfer.read', 'transfer.initiate',
    'mpp.read', 'mpp.publish',
    'governance.read',
  ],

  // Planner: day-to-day workforce planning — update employees/projects, run MPP, initiate transfers.
  PLANNER: [
    'project.read', 'project.update',
    'employee.read', 'employee.update',
    'transfer.read', 'transfer.initiate',
    'mpp.read', 'mpp.recalculate',
  ],

  // Viewer: read-only across every domain — no mutating or workflow actions.
  VIEWER: [
    'project.read',
    'employee.read',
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
 *                  pair — `TRANSFER_INITIATED` then `TRANSFER_APPROVED` —
 *                  deliberately chosen to give `GET /audit/entity/Transfer/...`
 *                  a genuine multi-event timeline to return, not just a
 *                  single isolated record. This is the one entity in the
 *                  sample set that demonstrates what "entity timeline
 *                  retrieval" is actually *for*.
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
    action: 'TRANSFER_INITIATED',
    hoursAgoOffset: 72,
    metadataJson: { fromProjectId: 'sample-project-0001', toProjectId: 'sample-project-0002' },
  },
  {
    entityType: 'Transfer',
    entityId: 'sample-transfer-0001',
    action: 'TRANSFER_APPROVED',
    hoursAgoOffset: 48,
    metadataJson: { fromProjectId: 'sample-project-0001', toProjectId: 'sample-project-0002' },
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
        metadataJson: entry.metadataJson ?? undefined,
      },
    });
    console.log(`  ✔ Audit entry recorded: ${entry.action} → ${entry.entityType}/${entry.entityId}`);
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
