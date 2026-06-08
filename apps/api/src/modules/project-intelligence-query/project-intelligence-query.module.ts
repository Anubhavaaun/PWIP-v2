import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CalculatedMetricsModule } from '../calculated-metrics/calculated-metrics.module';
import { OrganizationModule } from '../organization/organization.module';
import { ProjectIntelligenceQueryController } from './project-intelligence-query.controller';
import { ProjectIntelligenceQueryService } from './project-intelligence-query.service';

/**
 * ProjectIntelligenceQueryModule
 * =============================================================================
 * Wires the Phase 2.5 "Project Intelligence" read layer — a single
 * Service → Controller pair (deliberately NO repository — see
 * `ProjectIntelligenceQueryService`'s header for why this is a pure composing
 * FAÇADE over four already-built sibling services, not a data-access layer of
 * its own) — structured as its OWN top-level module, a sibling of
 * `OrganizationModule`/`OrganizationQueryModule`/`CalculatedMetricsModule`,
 * mirroring the "one cohesive read-layer concern, one module" precedent both
 * of those establish (see `CalculatedMetricsModule`'s header for the fuller
 * "why its own module, not folded into a sibling" reasoning this restates).
 *
 * Why no repository, and therefore no `providers` beyond the service itself?
 * `OrganizationQueryModule` needed one because it queries raw Prisma —
 * nothing existed yet to compose. `CalculatedMetricsModule` needed one
 * because `ProjectScheduleMetric` is a persisted record THIS domain owns.
 * `ProjectIntelligenceQueryService` owns no table, persists nothing, and
 * queries nothing directly — it is, byte-for-byte, an assembly of OTHER
 * services' already-loaded outputs. A repository here would have no table to
 * front and nothing to do; the absence is the design, not an oversight.
 *
 * Imports — every one chosen to make exactly the four services
 * `ProjectIntelligenceQueryService` composes injectable, and nothing else:
 *   - `AuthModule`              — `JwtAuthGuard`/`PermissionsGuard`/
 *                                 `@RequirePermissions` (see the controller's
 *                                 header for the guard chain and the "no new
 *                                 permission codes, reuse `project.read`"
 *                                 posture).
 *   - `OrganizationModule`      — provides `ProjectService`,
 *                                 `ProjectFinancialService`,
 *                                 `ProjectMilestoneService` directly (this
 *                                 module imports the WHOLE of
 *                                 `OrganizationModule` — not a narrower
 *                                 export list — because, unlike
 *                                 `CalculatedMetricsModule`'s narrower
 *                                 "just the two repositories" need,
 *                                 `ProjectIntelligenceQueryService` needs
 *                                 THREE of `OrganizationModule`'s SERVICES,
 *                                 not its repositories; widening that
 *                                 module's `exports` array to cover three
 *                                 internal services — when importing the
 *                                 module wholesale already solves the same
 *                                 problem with strictly less surface-area
 *                                 change — would be the wrong trade).
 *   - `CalculatedMetricsModule` — provides `CalculatedMetricsService` for the
 *     schedule-stress figure this aggregate composes (NOT re-derives — see
 *     the service header's "reuse, do not duplicate" constraint). Note this
 *     creates a THREE-DEEP import chain
 *     (`ProjectIntelligenceQueryModule → CalculatedMetricsModule →
 *     OrganizationModule`) — Nest resolves it without incident (modules form
 *     a DAG, not a tree; `OrganizationModule` is provided once, shared by
 *     both importers), and it is the natural, honest shape of "an aggregate
 *     over an aggregate over the organization domain": exactly what Phase
 *     2.5 composing Phase 2.4 composing Phase 2.2 IS, structurally.
 *
 * No `AuditModule` — mirrors `OrganizationQueryModule`'s "read-only layer,
 * nothing to audit" posture (see its header): every route here is a `GET`,
 * and the services it composes already own auditing their OWN writes
 * (`recalculate`, `transition`, …) — duplicating that here would audit the
 * same fact twice, from two layers, for no benefit.
 *
 * `PrismaService` is available via the global `PrismaModule` — not that this
 * module would ever reach for it directly; noted here only for the same
 * "no re-import needed" completeness every sibling module's header observes.
 * =============================================================================
 */
@Module({
  imports: [AuthModule, OrganizationModule, CalculatedMetricsModule],
  controllers: [ProjectIntelligenceQueryController],
  providers: [ProjectIntelligenceQueryService],
})
export class ProjectIntelligenceQueryModule {}
