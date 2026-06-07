/**
 * PWIP — Database Seed Script
 * =============================================================================
 * Phase 0.2 — Authentication Foundation
 *
 * Loads the minimum data required for the auth foundation to be usable:
 *   1. The six baseline roles (Admin, CGM, Director, PMO Head, Planner, Viewer)
 *   2. One development Admin user, assigned the Admin role
 *
 * Idempotent by design — every write uses `upsert` keyed on a unique field
 * (`Role.code` / `User.username`), so running this script multiple times
 * (e.g. after `prisma migrate reset`) converges to the same state rather
 * than erroring on duplicates or piling up redundant rows.
 *
 * Run via: `pnpm prisma:seed` (wired to `prisma.config.ts` → migrations.seed,
 * so `prisma migrate dev` / `prisma migrate reset` invoke it automatically).
 *
 * Password hashing intentionally mirrors `AuthService.hashPassword` (bcrypt,
 * 10 salt rounds) rather than importing it — the seed script runs outside the
 * Nest dependency-injection container, and duplicating two lines here avoids
 * coupling the database seed to the API's module graph.
 * =============================================================================
 */

import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

const SALT_ROUNDS = 10;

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

async function seedDevAdmin(adminRoleId: string): Promise<void> {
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
  await seedDevAdmin(adminRole.id);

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
