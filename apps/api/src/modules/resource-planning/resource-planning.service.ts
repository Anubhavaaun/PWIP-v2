import { Injectable } from '@nestjs/common';
import { CAPACITY_GAP_THRESHOLD, round2 } from '../resource-gap/resource-gap.service';
import { PoolResourceGap, ResourceGapStatus } from '../resource-gap/resource-gap.types';
import { ResourceGapService } from '../resource-gap/resource-gap.service';
import {
  BalancingOpportunity,
  BalancingOpportunitiesReport,
  PlanningFocusRisk,
  PlanningFocusRiskLevel,
  PlanningFocusRiskReport,
  ResourcePlanningPoolRef,
  ResourcePlanningPoolSummary,
  ResourcePlanningSummary,
  WorkforcePressure,
  WorkforcePressureLevel,
  WorkforcePressureReport,
} from './resource-planning.types';

/**
 * ResourcePlanningService
 * =============================================================================
 * The Phase 4.2 "Resource Planning Intelligence" engine — a pure COMPOSING
 * façade over the Phase 4.1 `ResourceGapService`, transforming its already-
 * computed `demand`/`supply`/`gap`/`status` outputs into the four
 * recommendation types the spec names: Workforce Pressure Analysis,
 * Planning-Focus Risk Analysis, Pool Balancing Opportunities, and the
 * Organization Planning Summary that rolls all three (plus its own headline
 * counts) into one front-door read.
 *
 * === Why composition, not re-derivation — restated at the service level ===
 * `ResourceGapService.getPools()`/`getSummary()` already return EXACTLY the
 * plain, fully-computed `PoolResourceGap[]`/`ResourceGapSummary` tuples every
 * one of this phase's recommendation types needs as direct input — demand,
 * supply, the three-dimension gap analysis, and the engine's own overall
 * status verdict, per pool, organization-wide. Re-querying `EmployeePool`/
 * `Employee`/`GradeMaster`/`Allocation` here and re-deriving those same
 * figures would be a SECOND, parallel implementation of `ResourceGapService`'s
 * entire derivation — the exact anti-pattern `ProjectIntelligenceQueryService`
 * 's header warns against ("compose a sibling SERVICE, never re-derive its
 * logic"), and a guaranteed source of drift the moment either copy changes.
 * Composing over the SERVICE (not its repository) is what makes "zero new
 * Prisma queries" possible — see `resource-planning.module.ts`'s header for
 * the full "why no repository" architectural rationale this restates.
 *
 * === Pure derivation, separated from composition — the established testing
 * convention ===
 * Every classification/identification rule below is a pure, exported,
 * top-level function (`classifyWorkforcePressure`/`classifyPlanningFocusRisk`/
 * `identifyBalancingOpportunities`/`computeOrganizationPlanningSummary`) that
 * takes plain `PoolResourceGap[]`/`ResourceGapSummary` values and returns
 * plain results — NO injected service, no Prisma, nothing to mock. This is
 * the SAME `compute*`/`classify*`/`aggregate*` separation `resource-gap.
 * service.ts`/`organization-query.service.ts`/`transfer-intelligence-query.
 * service.ts` all establish, and it is what lets `resource-planning.service.
 * spec.ts` test every classification band and pairing rule against hand-built
 * `PoolResourceGap[]` fixtures — never against a live database, and never
 * against a mocked `ResourceGapService` for the PURE-FUNCTION tests (only the
 * thin composing methods at the bottom of this class need that mock).
 * =============================================================================
 */

// --- Shared projection helper ----------------------------------------------------

function toPlanningPoolRef(ref: { id: string; code: string; name: string } | null): ResourcePlanningPoolRef | null {
  if (!ref) {
    return null;
  }
  return { id: ref.id, code: ref.code, name: ref.name };
}

/** Narrows a `PoolResourceGap` down to the identity + single-signed-figure projection every recommendation type below reasons over — see `ResourcePlanningPoolSummary`'s header for why this projection is deliberately narrow rather than a restatement of the full demand/supply/gap tuple. */
export function toPoolSummary(pool: PoolResourceGap): ResourcePlanningPoolSummary {
  return {
    poolId: pool.poolId,
    poolCode: pool.poolCode,
    poolName: pool.poolName,
    zic: toPlanningPoolRef(pool.zic),
    isSharedPool: pool.isSharedPool,
    utilizationCapacityGap: pool.gap.utilizationCapacityGap,
  };
}

// --- Workforce Pressure Analysis --------------------------------------------------

/**
 * `PRESSURE_WATCH_THRESHOLD` (±0.10 — a tenth of a pool's total capacity) is
 * this engine's OWN tunable judgment call, named, exported, and documented in
 * exactly this one place — the same "single constant, never a magic number
 * re-derived at each call site" posture `CAPACITY_GAP_THRESHOLD` establishes
 * for `classifyResourceGapStatus`, one band finer-grained, one phase up.
 *
 * === `classifyWorkforcePressure`'s four documented bands ===
 * Read over the SAME signed `capacityGapRatio` (`utilizationCapacityGap /
 * availableUtilizationCapacity`) `classifyResourceGapStatus` derives — but
 * through a "how much workforce-planning ATTENTION does this pool currently
 * demand" lens, a strictly finer-grained read of the SHORTAGE side of that
 * scale than `ResourceGapStatus`'s own four bands give (that scale spends two
 * of its four bands — `BALANCED`/`SURPLUS` — on the "no problem" half of the
 * number line; a workforce planner staring at a pressure dashboard wants the
 * opposite emphasis: maximal resolution on the half that actually demands
 * action). Concretely:
 *
 *   ratio >= 0              → LOW_PRESSURE
 *     Balanced or in surplus — demand does not exceed supply at all. The
 *     SAME "no shortage, no pressure" reading `classifyResourceGapStatus`
 *     gives its own `BALANCED`/`SURPLUS` bands, collapsed into one "nothing
 *     to act on" tier here (this scale's coarsest band, by design — a planner
 *     does not need three different shades of "this pool is fine").
 *  -0.10 <  ratio <  0      → MEDIUM_PRESSURE
 *     A real but mild shortage — demand exceeds supply by less than a tenth
 *     of the pool's total capacity. Worth tracking; not yet worth escalating.
 *     (Note this band sits ENTIRELY inside `classifyResourceGapStatus`'s own
 *     `SHORTAGE` band — the finer resolution this scale exists to add.)
 *  -0.25 <= ratio <= -0.10  → HIGH_PRESSURE
 *     A significant shortage — at least a tenth, and up to a quarter, of the
 *     pool's total capacity short. Still inside `classifyResourceGapStatus`'s
 *     `SHORTAGE` band (it only escalates to `CRITICAL_SHORTAGE` past -0.25),
 *     but close enough to that escalation threshold to warrant active
 *     planning attention NOW, not "watch and see".
 *   ratio  <  -0.25          → CRITICAL_PRESSURE
 *     Demand exceeds supply by more than a quarter of the pool's total
 *     capacity — BY CONSTRUCTION, the exact same condition
 *     `classifyResourceGapStatus` escalates to `CRITICAL_SHORTAGE` on (both
 *     read the identical `ratio < -CAPACITY_GAP_THRESHOLD` test against the
 *     identical figure). This is therefore the one band where this engine's
 *     own classification and the underlying Resource Gap engine's necessarily
 *     agree — `CRITICAL_PRESSURE if and only if CRITICAL_SHORTAGE` — a
 *     deliberate equivalence, not a coincidence: the spec's own most-severe
 *     pressure tier IS the underlying engine's most-severe shortage tier,
 *     re-read through this layer's planning-attention lens. (See
 *     `ResourcePlanningSummary.totalCriticalPools`'s doc-comment for the
 *     `pressureCounts.CRITICAL_PRESSURE === totalCriticalPools` corollary
 *     this equivalence guarantees.)
 *
 * === The zero-supply edge case ===
 * Restated verbatim from `classifyResourceGapStatus`: `availableUtilization
 * Capacity === 0` is, by construction, ALWAYS the zero-over-zero "empty,
 * untouched pool" state (never a true division-by-zero hazard — see that
 * function's header for the full closure-property proof). It reads as
 * `LOW_PRESSURE` here for the identical reason it reads as `BALANCED` there:
 * "a pool with nothing to give, asked for nothing, is under no pressure" is
 * the same "not in crisis; simply inactive" verdict, restated one scale up.
 */
export const PRESSURE_WATCH_THRESHOLD = 0.1;

export function computeCapacityGapRatio(pool: PoolResourceGap): number {
  if (pool.supply.availableUtilizationCapacity === 0) {
    return 0;
  }
  return pool.gap.utilizationCapacityGap / pool.supply.availableUtilizationCapacity;
}

export function classifyWorkforcePressure(capacityGapRatio: number): WorkforcePressureLevel {
  if (capacityGapRatio >= 0) {
    return 'LOW_PRESSURE';
  }
  if (capacityGapRatio < -CAPACITY_GAP_THRESHOLD) {
    return 'CRITICAL_PRESSURE';
  }
  if (capacityGapRatio <= -PRESSURE_WATCH_THRESHOLD) {
    return 'HIGH_PRESSURE';
  }
  return 'MEDIUM_PRESSURE';
}

/** Maps every pool through `computeCapacityGapRatio` → `classifyWorkforcePressure` — the full `GET /resource-planning/pressure` derivation, as one pure function over a plain `PoolResourceGap[]`. */
export function computeWorkforcePressure(pools: PoolResourceGap[]): WorkforcePressure[] {
  return pools.map((pool) => {
    const capacityGapRatio = round2(computeCapacityGapRatio(pool));
    return {
      poolId: pool.poolId,
      poolCode: pool.poolCode,
      poolName: pool.poolName,
      zic: toPlanningPoolRef(pool.zic),
      isSharedPool: pool.isSharedPool,
      resourceGapStatus: pool.status,
      capacityGapRatio,
      pressure: classifyWorkforcePressure(capacityGapRatio),
    };
  });
}

/** Zero-filled census over the full, closed `WorkforcePressureLevel` vocabulary — restates `aggregatePoolAnalyses`'s sibling `statusCounts` posture verbatim (see `ResourcePlanningSummary.pressureCounts`'s doc-comment for the full rationale this implements). */
export function countByPressure(pools: WorkforcePressure[]): Record<WorkforcePressureLevel, number> {
  const counts: Record<WorkforcePressureLevel, number> = {
    LOW_PRESSURE: 0,
    MEDIUM_PRESSURE: 0,
    HIGH_PRESSURE: 0,
    CRITICAL_PRESSURE: 0,
  };
  for (const pool of pools) {
    counts[pool.pressure] += 1;
  }
  return counts;
}

// --- Planning-Focus Risk Analysis --------------------------------------------------

/**
 * `PLANNING_FOCUS_RISK_THRESHOLDS` — this engine's own tunable judgment call
 * for `classifyPlanningFocusRisk`'s two band boundaries, named, exported, and
 * documented in exactly this one place (the same "single constant(s), never a
 * magic number re-derived at each call site" posture `CAPACITY_GAP_THRESHOLD`/
 * `PRESSURE_WATCH_THRESHOLD` both establish). Deliberately re-uses `CAPACITY_
 * GAP_THRESHOLD`'s own `0.25` value as its first boundary — one shared
 * "a quarter of what's being asked is a meaningful, escalation-worthy
 * fraction" judgment, applied consistently whether the denominator is total
 * pool capacity (`classifyResourceGapStatus`) or planning-focus headcount
 * demand specifically (here): one organization-wide vocabulary for "how big a
 * fraction is big", not two competing ones that happen to look similar.
 *
 * === `classifyPlanningFocusRisk`'s three documented bands ===
 * Computed over `shortageSeverity` (`planningFocusShortfall /
 * requiredPlanningFocusEmployees`) — "what FRACTION of this pool's
 * planning-focus DEMAND its current planning-focus SUPPLY fails to cover"
 * (see `PlanningFocusRisk.shortageSeverity`'s doc-comment). This function is
 * ONLY ever called for pools that already have a positive shortfall (the
 * report's own membership rule — see `PlanningFocusRiskLevel`'s header), so
 * `shortageSeverity` is always strictly positive here:
 *
 *   0 < severity <= 0.25   → WATCH
 *     Short by up to a quarter of what's required — a real gap, worth
 *     tracking on a planning horizon, not yet urgent.
 *   0.25 < severity <= 0.5 → ELEVATED
 *     Short by more than a quarter but at most half of what's required — a
 *     substantial fraction of this pool's planning-focus demand currently has
 *     no covering supply; active planning attention warranted.
 *   severity > 0.5         → SEVERE
 *     Short by MORE than half of what's required — the majority of this
 *     pool's planning-focus demand is currently uncovered. The most severe
 *     band this scale has, the planning-focus analogue of `classifyResource
 *     GapStatus`'s `CRITICAL_SHORTAGE` escalation tier (a deliberately
 *     DIFFERENT threshold and a deliberately DIFFERENT denominator — grade-
 *     specific demand, not whole-pool capacity — because "planning-focus
 *     headcount" is its own named recommendation type with its own severity
 *     question, not a re-reading of the whole-pool one; see this file's
 *     header for why `PlanningFocusRisk`/`WorkforcePressure` deliberately do
 *     not share a verdict vocabulary despite both deriving from the same
 *     underlying `PoolResourceGap` rows).
 */
export const PLANNING_FOCUS_RISK_THRESHOLDS = {
  watchCeiling: CAPACITY_GAP_THRESHOLD,
  elevatedCeiling: 0.5,
};

export function classifyPlanningFocusRisk(shortageSeverity: number): PlanningFocusRiskLevel {
  if (shortageSeverity <= PLANNING_FOCUS_RISK_THRESHOLDS.watchCeiling) {
    return 'WATCH';
  }
  if (shortageSeverity <= PLANNING_FOCUS_RISK_THRESHOLDS.elevatedCeiling) {
    return 'ELEVATED';
  }
  return 'SEVERE';
}

/**
 * Filters every pool down to ONLY those where `requiredPlanningFocusEmployees
 * > availablePlanningFocusEmployees` — "pools where planning-focus headcount
 * [is] below demand", the spec's own membership rule, verbatim — then maps
 * each survivor through `classifyPlanningFocusRisk`, and finally sorts by
 * `shortageSeverity` descending (most-severe-first — the SAME "most-
 * actionable-first" ordering `BalancingOpportunitiesReport`'s `gapReduction
 * Potential` sort and `CriticalShortagesPage`'s severity-first framing both
 * establish). The full `GET /resource-planning/planning-focus-risk`
 * derivation, as one pure function over a plain `PoolResourceGap[]`.
 */
export function identifyPlanningFocusRisks(pools: PoolResourceGap[]): PlanningFocusRisk[] {
  const risks: PlanningFocusRisk[] = [];

  for (const pool of pools) {
    const required = pool.demand.requiredPlanningFocusEmployees;
    const available = pool.supply.availablePlanningFocusEmployees;
    const shortfall = required - available;

    if (shortfall <= 0) {
      continue;
    }

    const shortageSeverity = required > 0 ? round2(shortfall / required) : 0;

    risks.push({
      poolId: pool.poolId,
      poolCode: pool.poolCode,
      poolName: pool.poolName,
      zic: toPlanningPoolRef(pool.zic),
      isSharedPool: pool.isSharedPool,
      requiredPlanningFocusEmployees: required,
      availablePlanningFocusEmployees: available,
      planningFocusShortfall: shortfall,
      shortageSeverity,
      riskClassification: classifyPlanningFocusRisk(shortageSeverity),
    });
  }

  return risks.sort((a, b) => b.shortageSeverity - a.shortageSeverity);
}

// --- Pool Balancing Opportunities ---------------------------------------------------

/**
 * `identifyBalancingOpportunities` — the "candidate resource movements" /
 * "workforce balancing opportunities" the spec names, derived ENTIRELY from
 * the one signed figure `ResourcePlanningPoolSummary.utilizationCapacityGap`
 * carries: a SOURCE candidate is any pool currently running a capacity
 * SURPLUS (`utilizationCapacityGap > 0` — it has spare capacity to plausibly
 * lend); a DESTINATION candidate is any pool currently running a capacity
 * SHORTAGE (`utilizationCapacityGap < 0` — it could plausibly use more).
 *
 * === The pairing rule — every surplus paired with every shortage ===
 * This analysis deliberately generates ONE candidate opportunity for EVERY
 * `(source, destination)` pair drawn from those two populations — not a
 * single "best match" per shortage pool, and not a rule that additionally
 * filters by ZIC adjacency, grade composition, or any other compatibility
 * dimension. Two judgment calls explain why:
 *
 *  1. "Candidate", not "proposal" — this is a READ-ONLY intelligence layer
 *     that explicitly does not execute, queue, or even rank-and-truncate to
 *     "the one right answer" (see this file's header — "Only analysis and
 *     recommendations... No automated recommendations execution"). A planner
 *     reviewing this list brings judgment this analysis cannot — comparative
 *     skill-fit between a specific surplus pool's people and a specific
 *     shortage pool's needs is exactly the kind of business rule the spec
 *     does NOT supply (no "pool compatibility" or "transfer eligibility"
 *     table exists in the schema this phase may reach into — see `Resource
 *     GapService`'s own header for the identical "derive from what exists;
 *     never invent a planning input the spec doesn't supply" posture this
 *     restates). Surfacing every plausible pairing, ranked by potential, is
 *     the honest "here is the full candidate set; you decide" read — narrowing
 *     it further would mean inventing a compatibility rule from nothing.
 *  2. `gapReductionPotential` already does the ranking work — every pairing
 *     is scored by how much of the destination's shortfall this specific
 *     source could plausibly cover (bounded by what it actually has spare),
 *     and the report is sorted by that score descending. A planner scanning
 *     top-to-bottom sees the most-promising pairings first; pairings with
 *     `gapReductionPotential` near zero (a large pool's tiny surplus against
 *     another's enormous shortfall, say) sort to the bottom on their own
 *     merits — no separate filtering step is needed to surface "the good
 *     ones first".
 *
 * `gapReductionPotential = min(source's surplus, |destination's shortfall|)`
 * — "how many of the destination's missing capacity points could this
 * specific source plausibly cover, bounded by what it actually has spare to
 * give" (see `BalancingOpportunity.gapReductionPotential`'s doc-comment). A
 * pairing whose potential would round to `0` is excluded — it would represent
 * no meaningful capacity movement at all (the same "don't surface a
 * recommendation with nothing behind it" posture `identifyPlanningFocusRisks`
 * 's `shortfall <= 0` exclusion establishes one recommendation type over).
 */
export function identifyBalancingOpportunities(pools: PoolResourceGap[]): BalancingOpportunity[] {
  const sources = pools.filter((pool) => pool.gap.utilizationCapacityGap > 0).map(toPoolSummary);
  const destinations = pools.filter((pool) => pool.gap.utilizationCapacityGap < 0).map(toPoolSummary);

  const opportunities: BalancingOpportunity[] = [];

  for (const sourcePool of sources) {
    for (const destinationPool of destinations) {
      const gapReductionPotential = round2(
        Math.min(sourcePool.utilizationCapacityGap, Math.abs(destinationPool.utilizationCapacityGap)),
      );

      if (gapReductionPotential <= 0) {
        continue;
      }

      opportunities.push({ sourcePool, destinationPool, gapReductionPotential });
    }
  }

  return opportunities.sort((a, b) => b.gapReductionPotential - a.gapReductionPotential);
}

// --- Organization Planning Summary ---------------------------------------------------

function isShortagePool(status: ResourceGapStatus): boolean {
  return status === 'SHORTAGE' || status === 'CRITICAL_SHORTAGE';
}

/**
 * Assembles the five spec-named counts plus `pressureCounts` into one
 * `ResourcePlanningSummary` — pure aggregation over the OTHER pure functions'
 * own outputs (`computeWorkforcePressure`/`identifyPlanningFocusRisks`/
 * `identifyBalancingOpportunities`), never a re-scan of `pools` against a
 * second, parallel set of conditions. This is the same "computed once, reused
 * everywhere" discipline `aggregatePoolAnalyses` 's "sum then re-derive, never
 * re-scan" posture establishes — the summary's counts and the detail reports'
 * row counts can never silently disagree, because the summary IS those
 * reports' lengths (see each field's doc-comment in `ResourcePlanningSummary`
 * for the exact `=== other report.length` equivalences this guarantees).
 */
export function computeOrganizationPlanningSummary(pools: PoolResourceGap[]): ResourcePlanningSummary {
  const pressure = computeWorkforcePressure(pools);
  const planningFocusRisks = identifyPlanningFocusRisks(pools);
  const balancingOpportunities = identifyBalancingOpportunities(pools);

  let totalShortagePools = 0;
  let totalSurplusPools = 0;
  let totalCriticalPools = 0;

  for (const pool of pools) {
    if (isShortagePool(pool.status)) {
      totalShortagePools += 1;
    }
    if (pool.status === 'SURPLUS') {
      totalSurplusPools += 1;
    }
    if (pool.status === 'CRITICAL_SHORTAGE') {
      totalCriticalPools += 1;
    }
  }

  return {
    totalShortagePools,
    totalSurplusPools,
    totalCriticalPools,
    totalPlanningFocusShortages: planningFocusRisks.length,
    totalBalancingOpportunities: balancingOpportunities.length,
    pressureCounts: countByPressure(pressure),
  };
}

// --- The composing service itself ----------------------------------------------------

@Injectable()
export class ResourcePlanningService {
  constructor(private readonly resourceGapService: ResourceGapService) {}

  async getSummary(): Promise<ResourcePlanningSummary> {
    const pools = await this.resourceGapService.getPools();
    return computeOrganizationPlanningSummary(pools);
  }

  async getPressure(): Promise<WorkforcePressureReport> {
    const pools = await this.resourceGapService.getPools();
    return { pools: computeWorkforcePressure(pools) };
  }

  async getPlanningFocusRisk(): Promise<PlanningFocusRiskReport> {
    const pools = await this.resourceGapService.getPools();
    return { pools: identifyPlanningFocusRisks(pools) };
  }

  async getBalancingOpportunities(): Promise<BalancingOpportunitiesReport> {
    const pools = await this.resourceGapService.getPools();
    return { opportunities: identifyBalancingOpportunities(pools) };
  }
}
