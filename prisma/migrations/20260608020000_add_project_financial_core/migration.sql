-- =============================================================================
-- PWIP — Migration: add_project_financial_core
-- =============================================================================
-- Phase 2.1 — Project & Financial Core: Schema & Migration Foundation
--
-- Adds the three Phase 2.1 tables described in `project-financial-core.
-- prisma`: project_financials, project_milestones, project_status_transitions
-- — plus every index and foreign key the Phase 2.1 schema design calls for.
-- This is purely additive: three new tables and three new foreign keys onto
-- the existing `projects` table. NO existing table, column, index, or row is
-- modified, renamed, or dropped — `Project.status` itself is untouched.
--
-- Generated without a live database connection (see the Phase 0.2-1.1
-- migration-generation notes — this sandboxed environment has no reachable
-- PostgreSQL instance) via:
--
--   git show HEAD:prisma/schema/<file>.prisma > /tmp/prev_schema/<file>.prisma   (for all 9 schema files)
--   prisma migrate diff --from-schema /tmp/prev_schema --to-schema ./prisma/schema --script
--
-- The generated diff was reviewed and contains *only* the three new tables,
-- their indexes, and their foreign keys — no spurious changes to any existing
-- table. It is reproduced below with two kinds of hand authorship layered on
-- top (everything else is verbatim from the generated diff):
--
--   1. This header comment.
--
--   2. FOUR HAND-AUTHORED CHECK CONSTRAINTS. Prisma's schema DSL has no
--      annotation that lowers to a column- or table-level CHECK constraint —
--      these four single-row invariants from the Phase 2.1 schema design
--      cannot be expressed in `project-financial-core.prisma` at all, and so
--      cannot appear in any tool-generated diff. They are added here, by
--      hand, directly into the relevant `CREATE TABLE` statements as
--      table-level CONSTRAINT clauses — mirroring exactly how Phase 1.1's
--      `add_organization_backbone` migration hand-authored its three CHECK
--      constraints for the same reason:
--
--        - `project_financials_budgetedCost_nonNegative`
--          CHECK ("budgetedCost" >= 0)
--          Mirrors `projects_projectValue_nonNegative` (Phase 1.1) exactly:
--          `budgetedCost` is the mandatory baseline figure every future
--          variance/health calculation this domain exists to support will
--          key off of — the database refuses a row that could corrupt them,
--          by construction, not by convention.
--
--        - `project_financials_actualCost_nonNegative`
--          CHECK ("actualCost" IS NULL OR "actualCost" >= 0)
--          `actualCost` is nullable (genuinely unknown until incurred), but
--          when present must never be negative — same "must never corrupt
--          the calculations built on it" posture, extended to the nullable
--          case the same way Phase 1.1 extended it to `effectiveTo`'s
--          nullable-but-constrained-when-present shape.
--
--        - `project_financials_contractValue_nonNegative`
--          CHECK ("contractValue" IS NULL OR "contractValue" >= 0)
--          Same nullable-but-non-negative posture as `actualCost` above —
--          not every project is contract-bound, but a recorded contract
--          value must never be a corrupting negative figure.
--
--        - `project_milestones_sequence_positive`
--          CHECK ("sequence" > 0)
--          Backs the `@@unique([projectId, sequence])` ordering guarantee
--          with a single-row floor: a milestone's position in its project's
--          timeline must be a genuine positive ordinal, never zero or
--          negative — the same "refuse the row outright rather than ever
--          storing one that could corrupt a derived ordering" posture Phase
--          1.1 applied to `allocations_allocationPercent_validRange`.
--
-- NOTE ON IDENTIFIER CASING: exactly as Phase 1.1's migration noted, the
-- generated diff quotes every column in its original camelCase form
-- (`"budgetedCost"`, `"actualCost"`, `"contractValue"`, `"sequence"`) — there
-- are no per-field `@map(...)` directives in the schema, only `@@map(...)` on
-- table names. The four constraints below therefore reference the actual
-- camelCase-quoted column identifiers.
--
-- Mechanical confirmations (verified directly against this generated SQL
-- before this file was written):
--   - Zero changes to `projects`, `users`, or any other pre-existing table —
--     the diff contains exactly three `CreateTable`, six `CreateIndex`
--     (one of which backs the `project_financials.projectId @unique` 1:1
--     constraint, one of which backs `@@unique([projectId, sequence])`), and
--     three `AddForeignKey` statements, nothing else.
--   - All three `AddForeignKey` statements use `ON DELETE RESTRICT` — zero
--     `ON DELETE CASCADE` (the `ON UPDATE CASCADE` portion is Prisma's
--     standard, harmless default for primary-key updates and does not
--     violate the "no cascade" requirement, which concerns deletes only) —
--     mirroring Phase 1.1's posture exactly: these are first-class records,
--     not join tables, and their silent disappearance via cascade would be
--     a data-loss incident.
--   - `"budgetedCost" DECIMAL(18,2) NOT NULL` — mandatory, mirroring
--     AMENDMENT 1's `Project.projectValue` posture; `"actualCost"` and
--     `"contractValue"` are nullable `DECIMAL(18,2)`, exactly as designed.
--   - `"currency" TEXT NOT NULL DEFAULT 'INR'` — present with the designed
--     default, free-form `String` (no enum — see this domain's schema-file
--     header for the full design-review rationale on why no new Prisma enums
--     were introduced anywhere in this migration).
--   - `project_status_transitions` carries no `"updatedAt"` column and no
--     `"isActive"` column — append-only, mirroring `audit_logs` exactly, per
--     this model's doc-comment.
-- =============================================================================

-- CreateTable
CREATE TABLE "project_financials" (
    "id" TEXT NOT NULL,
    "budgetedCost" DECIMAL(18,2) NOT NULL,
    "actualCost" DECIMAL(18,2),
    "contractValue" DECIMAL(18,2),
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "varianceNotes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,

    CONSTRAINT "project_financials_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "project_financials_budgetedCost_nonNegative" CHECK ("budgetedCost" >= 0),
    CONSTRAINT "project_financials_actualCost_nonNegative" CHECK ("actualCost" IS NULL OR "actualCost" >= 0),
    CONSTRAINT "project_financials_contractValue_nonNegative" CHECK ("contractValue" IS NULL OR "contractValue" >= 0)
);

-- CreateTable
CREATE TABLE "project_milestones" (
    "id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "plannedDate" TIMESTAMP(3) NOT NULL,
    "actualDate" TIMESTAMP(3),
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,

    CONSTRAINT "project_milestones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "project_milestones_sequence_positive" CHECK ("sequence" > 0)
);

-- CreateTable
CREATE TABLE "project_status_transitions" (
    "id" TEXT NOT NULL,
    "fromStatus" TEXT NOT NULL,
    "toStatus" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "actorUsername" TEXT NOT NULL,
    "reason" TEXT,
    "transitionedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "projectId" TEXT NOT NULL,

    CONSTRAINT "project_status_transitions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_financials_projectId_key" ON "project_financials"("projectId");

-- CreateIndex
CREATE INDEX "project_milestones_projectId_status_idx" ON "project_milestones"("projectId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "project_milestones_projectId_sequence_key" ON "project_milestones"("projectId", "sequence");

-- CreateIndex
CREATE INDEX "project_status_transitions_projectId_transitionedAt_idx" ON "project_status_transitions"("projectId", "transitionedAt");

-- CreateIndex
CREATE INDEX "project_status_transitions_actorUserId_idx" ON "project_status_transitions"("actorUserId");

-- AddForeignKey
ALTER TABLE "project_financials" ADD CONSTRAINT "project_financials_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_milestones" ADD CONSTRAINT "project_milestones_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_status_transitions" ADD CONSTRAINT "project_status_transitions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
