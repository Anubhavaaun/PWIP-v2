-- =============================================================================
-- PWIP — Migration: add_organization_backbone
-- =============================================================================
-- Phase 1.1 — Organization Backbone (Prisma Schema Implementation)
--
-- Adds the seven Organization Backbone tables described in
-- `organizational-backbone.prisma`: sbgs, zics, employee_pools, grade_masters,
-- employees, projects, allocations — plus every index and foreign key the
-- FINAL Phase 1 Schema Specification calls for.
--
-- Generated without a live database connection (see the Phase 0.2-0.5
-- migration-generation notes — this sandboxed environment has no reachable
-- PostgreSQL instance) via:
--
--   git show HEAD:prisma/schema/<file>.prisma > /tmp/prev_schema/<file>.prisma   (for all 9 schema files)
--   prisma migrate diff --from-schema /tmp/prev_schema --to-schema ./prisma/schema --script
--
-- The generated diff was reviewed and contains *only* the seven new tables,
-- their indexes, and their foreign keys — no spurious changes to any existing
-- table. It is reproduced below with two kinds of hand authorship layered on
-- top (everything else is verbatim from the generated diff):
--
--   1. This header comment.
--
--   2. THREE HAND-AUTHORED CHECK CONSTRAINTS. Prisma's schema DSL has no
--      annotation that lowers to a column- or table-level CHECK constraint —
--      these three single-table invariants from the FINAL spec's "Constraint
--      Strategy" section (§7) cannot be expressed in `organizational-
--      backbone.prisma` at all, and so cannot appear in any tool-generated
--      diff. They are added here, by hand, directly into the relevant
--      `CREATE TABLE` statements as table-level CONSTRAINT clauses:
--
--        - `projects_projectValue_nonNegative`
--          CHECK ("projectValue" >= 0)
--          Backs AMENDMENT 1 (`projectValue` is mandatory, never null) with a
--          floor at the database layer: every PWIP calculation that reads
--          this column (Project Classification, MPP, Delay Factor, SSI,
--          Workforce Planning, the Recommendation Engine) is guaranteed a
--          present, non-negative number, by construction — not by convention.
--
--        - `allocations_allocationPercent_validRange`
--          CHECK ("allocationPercent" >= 0 AND "allocationPercent" <= 100)
--          A percentage that cannot itself be a valid percentage would
--          corrupt every utilization/capacity calculation built on it; the
--          database refuses the row outright rather than ever storing one.
--
--        - `allocations_effectiveDateRange_valid`
--          CHECK ("effectiveTo" IS NULL OR "effectiveTo" > "effectiveFrom")
--          Backs AMENDMENT 2's `effectiveFrom`/`effectiveTo` pair: an
--          allocation that is still open has a null `effectiveTo` (valid);
--          one that has ended must have ended strictly after it began. This
--          is the single-row half of the effective-dating invariant — the
--          cross-row half ("concurrent allocations must not sum past 100%")
--          is, as the spec directs, owned entirely by `AllocationService`
--          (Risk 6.1 — genuinely impossible to express as a table constraint).
--
--      NOTE ON IDENTIFIER CASING: the generated diff quotes every column in
--      its original camelCase form (`"projectValue"`, `"allocationPercent"`,
--      `"effectiveFrom"`, `"effectiveTo"`) — there are no per-field `@map(...)`
--      directives in the schema, only `@@map(...)` on table names. The three
--      constraints below therefore reference the actual camelCase-quoted
--      column identifiers, NOT the illustrative snake_case names
--      (`project_value`, `allocation_percent`, ...) used for readability in
--      the FINAL spec document's prose.
--
-- Mechanical confirmations (verified directly against this generated SQL
-- before this file was written):
--   - Zero `valueBand` references anywhere (removed by amendment, never existed
--     in this generation at all).
--   - `"projectValue" DECIMAL(18,2) NOT NULL` — mandatory, per AMENDMENT 1.
--   - `"effectiveFrom" TIMESTAMP(3) NOT NULL` / `"effectiveTo" TIMESTAMP(3)`
--     (nullable) — present and correctly named, per AMENDMENT 2; no
--     `startDate`/`endDate` anywhere.
--   - All seven `AddForeignKey` statements use `ON DELETE RESTRICT` — zero
--     `ON DELETE CASCADE` (the `ON UPDATE CASCADE` portion is Prisma's
--     standard, harmless default for primary-key updates and does not
--     violate the "no cascade" requirement, which concerns deletes only).
-- =============================================================================

-- CreateTable
CREATE TABLE "sbgs" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sbgs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "zics" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "sbgId" TEXT NOT NULL,

    CONSTRAINT "zics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_pools" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "zicId" TEXT,

    CONSTRAINT "employee_pools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grade_masters" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "isPlanningFocus" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "grade_masters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" TEXT NOT NULL,
    "employeeCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "designation" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "dateOfJoining" TIMESTAMP(3),
    "dateOfExit" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "poolId" TEXT NOT NULL,
    "gradeId" TEXT NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
-- Hand-authored addition: table-level CHECK constraint "projects_projectValue_nonNegative"
-- (Prisma DSL cannot express CHECK constraints — see header comment).
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "projectValue" DECIMAL(18,2) NOT NULL,
    "status" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "plannedStartDate" TIMESTAMP(3),
    "plannedEndDate" TIMESTAMP(3),
    "actualEndDate" TIMESTAMP(3),
    "zicId" TEXT NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_projectValue_nonNegative" CHECK ("projectValue" >= 0)
);

-- CreateTable
-- Hand-authored additions: table-level CHECK constraints
-- "allocations_allocationPercent_validRange" and
-- "allocations_effectiveDateRange_valid"
-- (Prisma DSL cannot express CHECK constraints — see header comment).
CREATE TABLE "allocations" (
    "id" TEXT NOT NULL,
    "allocationPercent" DECIMAL(5,2) NOT NULL,
    "allocationType" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "employeeId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,

    CONSTRAINT "allocations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "allocations_allocationPercent_validRange" CHECK ("allocationPercent" >= 0 AND "allocationPercent" <= 100),
    CONSTRAINT "allocations_effectiveDateRange_valid" CHECK ("effectiveTo" IS NULL OR "effectiveTo" > "effectiveFrom")
);

-- CreateIndex
CREATE UNIQUE INDEX "sbgs_code_key" ON "sbgs"("code");

-- CreateIndex
CREATE UNIQUE INDEX "zics_code_key" ON "zics"("code");

-- CreateIndex
CREATE INDEX "zics_sbgId_idx" ON "zics"("sbgId");

-- CreateIndex
CREATE UNIQUE INDEX "employee_pools_code_key" ON "employee_pools"("code");

-- CreateIndex
CREATE INDEX "employee_pools_zicId_idx" ON "employee_pools"("zicId");

-- CreateIndex
CREATE UNIQUE INDEX "grade_masters_code_key" ON "grade_masters"("code");

-- CreateIndex
CREATE INDEX "grade_masters_sequence_idx" ON "grade_masters"("sequence");

-- CreateIndex
CREATE UNIQUE INDEX "employees_employeeCode_key" ON "employees"("employeeCode");

-- CreateIndex
CREATE INDEX "employees_poolId_idx" ON "employees"("poolId");

-- CreateIndex
CREATE INDEX "employees_gradeId_idx" ON "employees"("gradeId");

-- CreateIndex
CREATE UNIQUE INDEX "projects_code_key" ON "projects"("code");

-- CreateIndex
CREATE INDEX "projects_zicId_idx" ON "projects"("zicId");

-- CreateIndex
CREATE INDEX "projects_status_idx" ON "projects"("status");

-- CreateIndex
CREATE INDEX "allocations_employeeId_status_idx" ON "allocations"("employeeId", "status");

-- CreateIndex
CREATE INDEX "allocations_projectId_status_idx" ON "allocations"("projectId", "status");

-- CreateIndex
CREATE INDEX "allocations_effectiveFrom_idx" ON "allocations"("effectiveFrom");

-- AddForeignKey
ALTER TABLE "zics" ADD CONSTRAINT "zics_sbgId_fkey" FOREIGN KEY ("sbgId") REFERENCES "sbgs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_pools" ADD CONSTRAINT "employee_pools_zicId_fkey" FOREIGN KEY ("zicId") REFERENCES "zics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "employee_pools"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "grade_masters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_zicId_fkey" FOREIGN KEY ("zicId") REFERENCES "zics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
