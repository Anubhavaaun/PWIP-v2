import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OrganizationModule } from '../organization/organization.module';
import { CalculatedMetricsModule } from '../calculated-metrics/calculated-metrics.module';
import { TransferIntelligenceQueryModule } from '../transfer-intelligence-query/transfer-intelligence-query.module';
import { ResourceGapModule } from '../resource-gap/resource-gap.module';
import { ResourcePlanningModule } from '../resource-planning/resource-planning.module';
import { ExecutiveIntelligenceModule } from '../executive-intelligence/executive-intelligence.module';
import { ExecutiveReportingController } from './executive-reporting.controller';
import { ExecutiveReportingService } from './executive-reporting.service';

/**
 * ExecutiveReportingModule
 * =============================================================================
 * Wires the Phase 5.2 "Executive Reporting & Export Center" read layer — a
 * single Service → Controller pair (deliberately NO repository — see below
 * for why this is, byte-for-byte, the SAME shape `ExecutiveIntelligenceModule`
 * documents one composition layer down, generalized here from FOUR composed
 * services to SIX) — structured as its own top-level module, a sibling of
 * every other read-layer module in this codebase.
 *
 * === Why no repository, and therefore no `providers` beyond the service
 * itself — restated, generalized one hop further, from `ExecutiveIntelligence
 * Module`'s header ===
 * `ExecutiveReportingService` owns no table, persists nothing, and queries
 * NOTHING directly — it is, byte-for-byte, an assembly of SIX sibling
 * services' already-computed outputs (`ExecutiveIntelligenceService.
 * getSummary`/`getAlerts`, `ResourceGapService.getSummary`,
 * `ResourcePlanningService.getSummary`/`getPressure`/`getPlanningFocusRisk`/
 * `getBalancingOpportunities`, `TransferIntelligenceQueryService.getPipeline`/
 * `getSummary`/`getAging`/`getSourceDestinationAnalytics`,
 * `CalculatedMetricsService.getScheduleMetric`, `ProjectService.findAll`),
 * re-projected into four reusable, "export-ready" management reports (see
 * that service's header for the full "report, don't recompute" rationale). A
 * repository here would have no table to front and nothing to do — the SAME
 * judgment `ExecutiveIntelligenceModule` made one layer down, generalized
 * here one layer of composition deeper still (a bundle over reports that are
 * themselves bundles of aggregates) but the identical underlying question
 * with the identical answer: "does this service own a table?" — No. "Then it
 * owns no repository."
 *
 * Imports — every one chosen to make exactly the six services
 * `ExecutiveReportingService` composes injectable, and nothing else:
 *   - `AuthModule`                       — `JwtAuthGuard`/`PermissionsGuard`/
 *                                          `@RequirePermissions` (see the
 *                                          controller's header for the guard
 *                                          chain and the "no new permission
 *                                          codes, reuse `organization-query.
 *                                          read`" posture).
 *   - `OrganizationModule`               — provides `ProjectService` directly
 *                                          (already `exports: [ProjectService]`
 *                                          — confirmed in its own `@Module`;
 *                                          no change required).
 *   - `CalculatedMetricsModule`          — provides `CalculatedMetricsService`
 *                                          directly (already `exports:
 *                                          [CalculatedMetricsService]` —
 *                                          confirmed in its own `@Module`; no
 *                                          change required).
 *   - `TransferIntelligenceQueryModule`  — provides
 *                                          `TransferIntelligenceQueryService`
 *                                          directly (already `exports`-ed —
 *                                          Phase 5.1's addition serves a
 *                                          second composing module unchanged).
 *   - `ResourceGapModule`                — provides `ResourceGapService`
 *                                          directly (already `exports`-ed —
 *                                          Phase 4.2's addition serves a
 *                                          third composing module unchanged).
 *   - `ResourcePlanningModule`           — provides `ResourcePlanningService`
 *                                          directly (already `exports`-ed —
 *                                          Phase 5.1's addition serves a
 *                                          second composing module unchanged).
 *   - `ExecutiveIntelligenceModule`      — provides `ExecutiveIntelligence
 *                                          Service` directly (NEWLY
 *                                          `exports`-ed THIS phase — see that
 *                                          module's header for the addition
 *                                          made specifically to enable this
 *                                          composition, the identical
 *                                          zero-cost addition every prior
 *                                          composed module already received).
 *
 * No `AuditModule`/`PrismaModule` reference anywhere — the structural proof,
 * restated one hop further, that "deliberately no repository, deliberately
 * nothing to audit" is not a words-only claim: every figure this layer needs
 * already arrives, fully computed, inside the six injected services' own
 * response shapes; reaching past any of them to re-query raw tables would
 * mean re-deriving facts already derived — the precise duplication this
 * whole design exists to avoid (see the service's "Why composition, not a
 * new analytics engine"). Every route is a `GET` over a fresh-computed-on-
 * each-call aggregation that persists nowhere — the spec's own "This phase is
 * read-only. No mutations. No workflow actions. No approval logic. No schema
 * changes" framing, restated structurally rather than merely in prose.
 *
 * No `exports` array — nothing yet composes over `ExecutiveReportingService`
 * (it is, by design, the LAST layer in this composition chain: a report
 * layer exists to be read by humans and exporters, not by a further service).
 * This mirrors `ExecutiveIntelligenceModule`'s own pre-Phase-5.2 state — it
 * had no `exports` until a sibling layer needed to compose over it; should a
 * future phase need to compose over THIS layer, adding `exports:
 * [ExecutiveReportingService]` would be the same zero-cost, one-line addition
 * documented at every other composition boundary in this codebase.
 * =============================================================================
 */
@Module({
  imports: [
    AuthModule,
    OrganizationModule,
    CalculatedMetricsModule,
    TransferIntelligenceQueryModule,
    ResourceGapModule,
    ResourcePlanningModule,
    ExecutiveIntelligenceModule,
  ],
  controllers: [ExecutiveReportingController],
  providers: [ExecutiveReportingService],
})
export class ExecutiveReportingModule {}
