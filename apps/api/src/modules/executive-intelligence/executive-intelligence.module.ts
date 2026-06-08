import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OrganizationQueryModule } from '../organization-query/organization-query.module';
import { TransferIntelligenceQueryModule } from '../transfer-intelligence-query/transfer-intelligence-query.module';
import { ResourceGapModule } from '../resource-gap/resource-gap.module';
import { ResourcePlanningModule } from '../resource-planning/resource-planning.module';
import { ExecutiveIntelligenceController } from './executive-intelligence.controller';
import { ExecutiveIntelligenceService } from './executive-intelligence.service';

/**
 * ExecutiveIntelligenceModule
 * =============================================================================
 * Wires the Phase 5.1 "Executive Intelligence & Reporting Foundation" read
 * layer — a single Service → Controller pair (deliberately NO repository —
 * see below for why this is, byte-for-byte, the SAME shape
 * `ProjectIntelligenceQueryModule`/`ResourcePlanningModule` document for the
 * identical reason, generalized here from one-and-four composed services to
 * FOUR) — structured as its own top-level module, a sibling of every other
 * read-layer module in this codebase, mirroring the "one cohesive read-layer
 * concern, one module" precedent each establishes.
 *
 * === Why no repository, and therefore no `providers` beyond the service
 * itself — restated, generalized one hop further, from `ResourcePlanning
 * Module`'s header ===
 * `ExecutiveIntelligenceService` owns no table, persists nothing, and queries
 * NOTHING directly — it is, byte-for-byte, an assembly of FOUR sibling
 * services' already-computed outputs (`OrganizationQueryService.
 * getUtilizationSummary`/`getPoolCapacitySummary`,
 * `TransferIntelligenceQueryService.getSummary`, `ResourceGapService.
 * getSummary`/`getPools`, `ResourcePlanningService.getSummary`/`getPressure`/
 * `getPlanningFocusRisk`/`getBalancingOpportunities`), re-projected into
 * cross-domain headlines, an alert feed, a per-pool rollup, and a bounded
 * outlook (see that service's header for the full "pure composition,
 * separated from a new analytics engine" rationale). A repository here would
 * have no table to front and nothing to do — the SAME judgment
 * `ProjectIntelligenceQueryModule` made for `CalculatedMetricsService`/
 * `ProjectService`/etc. and `ResourcePlanningModule` made for
 * `ResourceGapService`, generalized here one layer of composition deeper
 * still (an aggregate over FOUR aggregates, not one or four base services)
 * but the identical underlying question with the identical answer: "does
 * this service own a table?" — No. "Then it owns no repository."
 *
 * Imports — every one chosen to make exactly the four services
 * `ExecutiveIntelligenceService` composes injectable, and nothing else:
 *   - `AuthModule`                       — `JwtAuthGuard`/`PermissionsGuard`/
 *                                          `@RequirePermissions` (see the
 *                                          controller's header for the guard
 *                                          chain and the "no new permission
 *                                          codes, reuse `organization-query.
 *                                          read`" posture).
 *   - `OrganizationQueryModule`          — provides `OrganizationQueryService`
 *                                          directly (now `exports:
 *                                          [OrganizationQueryService]` — see
 *                                          its own header for the addition
 *                                          made specifically to enable this
 *                                          composition, mirroring
 *                                          `ResourceGapModule`'s identical
 *                                          Phase 4.2 addition).
 *   - `TransferIntelligenceQueryModule`  — provides
 *                                          `TransferIntelligenceQueryService`
 *                                          directly (likewise newly
 *                                          `exports`-ed for this phase).
 *   - `ResourceGapModule`                — provides `ResourceGapService`
 *                                          directly (already `exports`-ed —
 *                                          Phase 4.2's addition serves a
 *                                          second composing module unchanged).
 *   - `ResourcePlanningModule`           — provides `ResourcePlanningService`
 *                                          directly (likewise newly
 *                                          `exports`-ed for this phase). This
 *                                          module ALSO re-exports
 *                                          `ResourceGapService` via its own
 *                                          `imports: [..., ResourceGapModule]`
 *                                          — Nest resolves the duplicate
 *                                          provider to the SAME singleton
 *                                          instance either path reaches it
 *                                          through (module re-export does not
 *                                          create a second instance), so
 *                                          importing both modules is
 *                                          redundant-but-harmless, not a
 *                                          conflict; listed for the same
 *                                          "make the dependency EXPLICIT, not
 *                                          merely reachable" clarity
 *                                          `ProjectIntelligenceQueryModule`'s
 *                                          header documents for its own
 *                                          four-sibling import list.
 *
 * No `OrganizationModule`/`AuditModule`/`PrismaModule` reference anywhere —
 * the structural proof, restated one hop further, that "deliberately no
 * repository, deliberately nothing to audit" is not a words-only claim:
 * every figure this layer needs already arrives, fully computed, inside the
 * four injected services' own response shapes; reaching past any of them to
 * re-query raw tables would mean re-deriving facts already derived — the
 * precise duplication this whole design exists to avoid (see the service's
 * "Why composition, not a new analytics engine"). Every route is a `GET`
 * over a fresh-computed-on-each-call aggregation that persists nowhere — the
 * spec's own "Read-only. Composition, not a new analytics engine" framing,
 * restated structurally rather than merely in prose.
 * === `exports: [ExecutiveIntelligenceService]` — added for Phase 5.2 ===
 * Phase 5.2 "Executive Reporting & Export Center" composes a further layer —
 * `ExecutiveReportingService` — directly over THIS service's `getSummary`/
 * `getAlerts` outputs (its Executive Summary Report's `organizationOverview`/
 * `workforceHealth`/`transferPerformance`/`criticalAlerts` slices, and its
 * Portfolio Report's `executiveAlerts`, are verbatim carries from here — see
 * that service's header for the full chain). Exporting the service is the
 * SAME zero-cost addition `OrganizationQueryModule`/`TransferIntelligenceQuery
 * Module`/`ResourcePlanningModule` each made, for the identical reason, one
 * phase earlier — a service that already composes cleanly over its siblings is
 * `Injectable()` and stateless; the only thing standing between it and a new
 * consumer is whether its module chose to `export` it. Now it does.
 * =============================================================================
 */
@Module({
  imports: [AuthModule, OrganizationQueryModule, TransferIntelligenceQueryModule, ResourceGapModule, ResourcePlanningModule],
  controllers: [ExecutiveIntelligenceController],
  providers: [ExecutiveIntelligenceService],
  exports: [ExecutiveIntelligenceService],
})
export class ExecutiveIntelligenceModule {}
