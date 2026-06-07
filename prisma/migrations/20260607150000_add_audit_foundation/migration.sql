-- =============================================================================
-- PWIP — Migration: add_audit_foundation
-- =============================================================================
-- Phase 0.5 — Audit Foundation
--
-- Adds `audit_logs`, the append-only activity-tracking table described in
-- `governance-audit-access.prisma`.
--
-- Generated without a live database connection (see the Phase 0.2/0.3/0.4
-- migration-generation notes — this sandboxed environment has no reachable
-- PostgreSQL instance) via:
--
--   git show HEAD:prisma/schema/<file>.prisma > /tmp/prev_schema/<file>.prisma   (for all 9 schema files)
--   prisma migrate diff --from-schema /tmp/prev_schema --to-schema ./prisma/schema --script
--
-- The generated diff was reviewed and contains *only* the new table and its
-- indexes — no foreign keys (by design — see the Phase 0.5 header comment in
-- the schema file for why AuditLog deliberately carries no FK relations) and
-- no spurious changes to any existing table. It is reproduced verbatim below
-- (only this header comment was added by hand).
-- =============================================================================

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorUserId" TEXT,
    "actorUsername" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadataJson" JSONB,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_actorUserId_idx" ON "audit_logs"("actorUserId");

-- CreateIndex
CREATE INDEX "audit_logs_timestamp_idx" ON "audit_logs"("timestamp");
