import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';
import { OrganizationModule } from '../organization/organization.module';
import { CalculatedMetricsController } from './calculated-metrics.controller';
import { CalculatedMetricsRepository } from './calculated-metrics.repository';
import { CalculatedMetricsService } from './calculated-metrics.service';

/**
 * CalculatedMetricsModule
 * =============================================================================
 * Wires the Phase 2.4 "Schedule Stress / Delay Factor Engine" — the FIRST
 * real capability of the `calculated-metrics` domain (see
 * `calculated-metrics.prisma`'s header and `CalculatedMetricsService`'s for
 * the full design review this module assembles). A single
 * Repository → Service → Controller triad, structured as its OWN top-level
 * module — a sibling of `OrganizationModule`/`OrganizationQueryModule`/
 * `WorkflowModule`/`AuditModule` — rather than folded into `OrganizationModule`
 * the way `ProjectFinancial`/`ProjectMilestone` were in Phase 2.2.
 *
 * Why its own module, and not a ninth `OrganizationModule` entity?
 * `ProjectScheduleMetric` is not an organizational-backbone entity with FK
 * pre-checks of its own to wire — it is a DERIVED, READ-MOSTLY extension that
 * REACHES INTO the organization domain (`ProjectRepository` for existence
 * checks, `ProjectMilestoneRepository` for the data it aggregates) without
 * belonging to it. `OrganizationQueryModule` already established this exact
 * shape — "a layer that reads across the organization's existing tables...
 * [as] its own cohesive concern" — for the Phase 1.3 query layer; this module
 * is that same posture applied to a WRITE-capable (if narrowly so —
 * `recalculate` is its only mutation) derived layer.
 *
 * Imports:
 *   - `AuthModule`         — `JwtAuthGuard`/`PermissionsGuard`/
 *                            `@RequirePermissions` (see the controller's header
 *                            for the guard chain and the user's decision #2 to
 *                            reuse `project.read`/`project.update` verbatim).
 *   - `AuditModule`        — exports `AuditService`, injected DIRECTLY into
 *                            `CalculatedMetricsService.recalculate` for its
 *                            richly-contextualized `PROJECT_SCHEDULE_METRIC_
 *                            RECALCULATED` entry — the same direct-injection
 *                            posture `OrganizationModule`'s header documents
 *                            for `ProjectService`/`ProjectFinancialService`/
 *                            `ProjectMilestoneService.transition`.
 *   - `OrganizationModule` — exports `ProjectRepository`/
 *                            `ProjectMilestoneRepository`, the two sibling
 *                            repositories `CalculatedMetricsService` depends on
 *                            for its project-existence check and milestone
 *                            aggregation (the same "inject a sibling's
 *                            repository for an FK/data pre-check" pattern
 *                            `OrganizationModule`'s own header documents for
 *                            `AllocationService → EmployeeRepository,
 *                            ProjectRepository`, applied across a module
 *                            boundary rather than within one).
 *
 * `PrismaService` is available via the global `PrismaModule` — no re-import
 * needed, exactly as every sibling module's header notes.
 *
 * Exports:
 *   - `CalculatedMetricsService` — Phase 2.5 addition. `ProjectIntelligence-
 *     QueryService` (the new "Project Intelligence" composing façade) injects
 *     this directly to read `getScheduleMetric` verbatim — the SAME
 *     "compose a sibling SERVICE, never re-derive its logic" posture
 *     `OrganizationModule`'s own header documents for exporting `ProjectService`/
 *     `ProjectFinancialService`/`ProjectMilestoneService` to that exact same
 *     consumer. `CalculatedMetricsRepository` stays unexported — nothing
 *     outside this module should ever read `ProjectScheduleMetric` rows
 *     directly; `getScheduleMetric`'s "latest snapshot, optionally stale"
 *     contract is the only sanctioned read path (see that method's header).
 * =============================================================================
 */
@Module({
  imports: [AuthModule, AuditModule, OrganizationModule],
  controllers: [CalculatedMetricsController],
  providers: [CalculatedMetricsRepository, CalculatedMetricsService],
  exports: [CalculatedMetricsService],
})
export class CalculatedMetricsModule {}
