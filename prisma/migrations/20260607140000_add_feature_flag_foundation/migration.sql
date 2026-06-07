-- =============================================================================
-- PWIP — Migration: add_feature_flag_foundation
-- =============================================================================
-- Phase 0.4 — Feature Flag Foundation
--
-- Adds `feature_flags` and `feature_flag_assignments`, the platform-wide
-- capability-switch tables described in `governance-audit-access.prisma`.
--
-- Generated without a live database connection (see the Phase 0.2/0.3
-- migration-generation notes — this sandboxed environment has no reachable
-- PostgreSQL instance) via:
--
--   git show HEAD:prisma/schema/<file>.prisma > /tmp/prev_schema/<file>.prisma   (for all 9 schema files)
--   prisma migrate diff --from-schema /tmp/prev_schema --to-schema ./prisma/schema --script
--
-- The generated diff was reviewed and contains *only* the two new tables,
-- their indexes, and their foreign keys — no spurious changes to any
-- existing table. It is reproduced verbatim below (only this header comment
-- was added by hand).
-- =============================================================================

-- CreateTable
CREATE TABLE "feature_flags" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_flag_assignments" (
    "id" TEXT NOT NULL,
    "featureFlagId" TEXT NOT NULL,
    "roleId" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feature_flag_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "feature_flags_code_key" ON "feature_flags"("code");

-- CreateIndex
CREATE INDEX "feature_flag_assignments_roleId_idx" ON "feature_flag_assignments"("roleId");

-- CreateIndex
CREATE INDEX "feature_flag_assignments_userId_idx" ON "feature_flag_assignments"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "feature_flag_assignments_featureFlagId_roleId_key" ON "feature_flag_assignments"("featureFlagId", "roleId");

-- CreateIndex
CREATE UNIQUE INDEX "feature_flag_assignments_featureFlagId_userId_key" ON "feature_flag_assignments"("featureFlagId", "userId");

-- AddForeignKey
ALTER TABLE "feature_flag_assignments" ADD CONSTRAINT "feature_flag_assignments_featureFlagId_fkey" FOREIGN KEY ("featureFlagId") REFERENCES "feature_flags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feature_flag_assignments" ADD CONSTRAINT "feature_flag_assignments_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feature_flag_assignments" ADD CONSTRAINT "feature_flag_assignments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
