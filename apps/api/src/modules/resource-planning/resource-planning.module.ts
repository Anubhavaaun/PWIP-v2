import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ResourceGapModule } from '../resource-gap/resource-gap.module';
import { ResourcePlanningController } from './resource-planning.controller';
import { ResourcePlanningService } from './resource-planning.service';

/**
 * ResourcePlanningModule
 * =============================================================================
 * Wires the Phase 4.2 "Resource Planning Intelligence" read layer — a single
 * Service → Controller pair (deliberately NO repository — see below for why
 * this is, byte-for-byte, the SAME shape `ProjectIntelligenceQueryModule`
 * documents for the identical reason, one domain over) — structured as its
 * own top-level module, a sibling of `ResourceGapModule`/`TransferIntelligence
 * QueryModule`/`ProjectIntelligenceQueryModule`, mirroring the "one cohesive
 * read-layer concern, one module" precedent every read-layer module in this
 * codebase establishes.
 *
 * === Why no repository, and therefore no `providers` beyond the service
 * itself — restated, byte-for-byte, from `ProjectIntelligenceQueryModule`'s
 * header, one domain over ===
 * `ResourceGapModule` needed its OWN repository because nothing had yet
 * computed "demand vs. supply vs. gap, by pool" — a NEW computation over
 * EXISTING `EmployeePool`/`Employee`/`GradeMaster`/`Allocation` rows (see that
 * module's header). `ResourcePlanningService` owns no table, persists
 * nothing, and queries NOTHING directly — it is, byte-for-byte, an assembly
 * of ONE sibling service's already-computed outputs (`ResourceGapService.
 * getPools`/`getSummary`), re-classified through four new lenses
 * (`classifyWorkforcePressure`/`classifyPlanningFocusRisk`/`identifyBalancing
 * Opportunities`/`computeOrganizationPlanningSummary` — see that service's
 * header for the full "pure derivation, separated from composition"
 * rationale). A repository here would have no table to front and nothing to
 * do; the absence is the design, not an oversight — EXACTLY the judgment
 * `ProjectIntelligenceQueryModule` already made and documented for `Calculated
 * MetricsService`/`ProjectService`/etc., one layer of composition deeper here
 * (an aggregate over an aggregate, not an aggregate over four base services)
 * but the identical underlying question with the identical answer: "does this
 * service own a table?" — No. "Then it owns no repository."
 *
 * Imports — every one chosen to make exactly the one service `Resource
 * PlanningService` composes injectable, and nothing else:
 *   - `AuthModule`         — `JwtAuthGuard`/`PermissionsGuard`/
 *                            `@RequirePermissions` (see the controller's
 *                            header for the guard chain and the "no new
 *                            permission codes, reuse `organization-query.read`"
 *                            posture this restates verbatim from
 *                            `ResourceGapController`).
 *   - `ResourceGapModule`  — provides `ResourceGapService` directly. This
 *                            module now `exports: [ResourceGapService]` (see
 *                            its own header for the addition made specifically
 *                            to enable this composition) — the SAME
 *                            "composing module imports the WHOLE sibling
 *                            module to receive its exported service" shape
 *                            `ProjectIntelligenceQueryModule` uses for
 *                            `CalculatedMetricsModule`/`OrganizationModule`,
 *                            generalized here to a SINGLE sibling because
 *                            `ResourcePlanningService` composes over exactly
 *                            ONE service, not four.
 *
 * No `OrganizationModule`/`OrganizationQueryModule` import: every figure this
 * layer needs already arrives, fully computed, inside the `PoolResourceGap[]`/
 * `ResourceGapSummary` shapes `ResourceGapService` returns — reaching past it
 * to either of those sibling modules would mean re-deriving facts `Resource
 * GapService` has already derived, the precise duplication this whole design
 * exists to avoid (see `ResourcePlanningService`'s header, "Why composition,
 * not re-derivation").
 *
 * No `AuditModule` — mirrors `ResourceGapModule`/`ProjectIntelligenceQuery
 * Module`'s identical "read-only layer, nothing to audit" posture (see either
 * header, or this module's controller's own "AUDIT" section): every route
 * here is a `GET`, and the spec itself states "Read-only intelligence layer.
 * ... Only analysis and recommendations."
 *
 * No `PrismaService`/`PrismaModule` reference anywhere in this module — the
 * structural proof that "deliberately no repository" is not just a words-only
 * claim: there is, quite literally, nothing here that could query a database.
 *
 * `exports: [ResourcePlanningService]` — added for Phase 5.1 ("Executive
 * Intelligence & Reporting Foundation"): `ExecutiveIntelligenceModule`
 * composes OVER this layer's already-computed `getSummary`/`getPressure`
 * outputs (planning headline counts and the per-pool pressure census) for the
 * cross-domain executive rollup and alert feed — one further composition hop
 * out, the SAME "compose a sibling SERVICE, never re-derive its logic" chain
 * this module itself documents for `ResourceGapModule`'s identical addition.
 * Exporting the service mirrors every sibling's identical choice for the
 * identical reason: the composing aggregate needs the COMPUTED, classified
 * shapes (`ResourcePlanningSummary`/`WorkforcePressureReport`), not raw pool
 * rows it would then have to re-derive pressure tiers from itself.
 * =============================================================================
 */
@Module({
  imports: [AuthModule, ResourceGapModule],
  controllers: [ResourcePlanningController],
  providers: [ResourcePlanningService],
  exports: [ResourcePlanningService],
})
export class ResourcePlanningModule {}
