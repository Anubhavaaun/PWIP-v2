-- =============================================================================
-- PWIP — Migration: add_calculated_metrics_schedule_stress
-- =============================================================================
-- Phase 2.4 — Schedule Stress / Delay Factor Engine
-- (see `calculated-metrics.prisma`'s `ProjectScheduleMetric` doc-comment for
-- the full design rationale — why persisted, why latest-only/no history,
-- why nullable score/classification, why only `calculatedByUserId` and not
-- a denormalized username, and why this is the FIRST real model in this
-- domain rather than the full four-driver "Project Health Score").
--
-- A single, purely-additive `CREATE TABLE` — no ALTERs to existing tables,
-- unlike Phase 2.3's `add_project_financial_status` (which needed a backfill-
-- via-default on a live, populated table). `project_schedule_metrics` starts
-- empty: every row is created going forward, on the first explicit
-- `POST .../schedule-metrics/recalculate` per project — there is no historical
-- data to migrate or backfill, so no `DEFAULT`/backfill technique is needed
-- here the way it was for `ProjectFinancial.status`.
--
-- Generated via `prisma migrate dev --create-only` against the live Docker
-- PostgreSQL instance, then renamed into chronological position (the
-- generated `20260607210055_...` timestamp sorted BEFORE the prior migration
-- `20260608090000_add_project_financial_status` — the same ordering issue
-- Phase 2.3's migration hit and fixed the same way: `mv` to a corrected,
-- later timestamp) and annotated with this header — mirroring exactly how
-- every prior migration in this project layers hand-authored documentation
-- onto a tool-generated diff.
--
-- Column-by-column notes:
--   - `id`                  — `TEXT`/UUID, matching every other model's PK
--   - `totalMilestones`/`totalDelayedDays`/`totalOverdueDays` — `INTEGER NOT
--       NULL`: always computable (zero is a valid, meaningful count) for any
--       project, even one with zero eligible milestones
--   - `scheduleStressScore` — nullable `DECIMAL(10,2)`: `NULL` means
--       "uncomputable" (zero eligible milestones), never "zero stress" — see
--       the model doc-comment's explicit `null` ≠ `0` distinction, the same
--       one `ProjectFinancialWithVariance.variance` draws for `actualCost`
--   - `classification`      — nullable `TEXT` (free-form, service-owned
--       vocabulary — continuing this schema's zero-new-enums posture;
--       `NULL` exactly when `scheduleStressScore` is `NULL`)
--   - `calculatedAt`/`calculatedByUserId` — `NOT NULL`: every row, by
--       construction, is the product of one explicit, actor-attributed
--       recalculation — there is no "uncalculated" row, only an ABSENT one
--       (the service 404s on read until the first recalculation creates it)
--   - `createdAt`/`updatedAt` — the uniform mutable-record pair every model
--       in this schema carries (see `project-financial-core.prisma`'s
--       conventions note) — `createdAt` marks when this PROJECT first got a
--       metric row; `updatedAt` (and `calculatedAt`) both advance on every
--       subsequent overwrite, but answer subtly different questions:
--       `updatedAt` is Prisma's generic "row last touched" bookkeeping,
--       `calculatedAt` is the domain-meaningful "as-of" timestamp the
--       overdue-days computation is anchored to (see the model doc-comment)
--   - `projectId`           — `TEXT NOT NULL`, `UNIQUE`, `FK → projects(id)
--       ON DELETE RESTRICT ON UPDATE CASCADE`: the strict 1:1 shape,
--       byte-for-byte identical to `ProjectFinancial.projectId`'s
--       constraint shape (see `add_project_financial_core`'s migration)
-- =============================================================================

-- CreateTable
CREATE TABLE "project_schedule_metrics" (
    "id" TEXT NOT NULL,
    "totalMilestones" INTEGER NOT NULL,
    "totalDelayedDays" INTEGER NOT NULL,
    "totalOverdueDays" INTEGER NOT NULL,
    "scheduleStressScore" DECIMAL(10,2),
    "classification" TEXT,
    "calculatedAt" TIMESTAMP(3) NOT NULL,
    "calculatedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "projectId" TEXT NOT NULL,

    CONSTRAINT "project_schedule_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_schedule_metrics_projectId_key" ON "project_schedule_metrics"("projectId");

-- AddForeignKey
ALTER TABLE "project_schedule_metrics" ADD CONSTRAINT "project_schedule_metrics_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
