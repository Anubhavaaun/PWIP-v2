import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PoolWithGapInputsRecord, ResourceGapRepository } from './resource-gap.repository';
import {
  CriticalShortagesReport,
  GapDirection,
  PoolResourceGap,
  ResourceDemand,
  ResourceGapAnalysis,
  ResourceGapPoolRef,
  ResourceGapStatus,
  ResourceGapSummary,
  ResourceSupply,
} from './resource-gap.types';

/** Minimal shape every "active allocation" projection in this module needs — the local mirror of `OrganizationQueryService`'s identically-named/-shaped interface (see `resource-gap.repository.ts`'s header for why this module re-states rather than imports its sibling's projections). */
interface ActiveAllocationLike {
  allocationPercent: Prisma.Decimal | number;
}

/** Minimal shape every per-employee gap-input the pure `compute*` functions below need. */
interface EmployeeWithGapInputsLike {
  isActive: boolean;
  grade: { isPlanningFocus: boolean } | null;
  allocations: ActiveAllocationLike[];
}

/**
 * ResourceGapService
 * =============================================================================
 * The Phase 4.1 "Resource Gap Engine Foundation" — the codebase's first
 * Resource Gap capability, and the redemption of the forward references
 * `organizational-backbone.prisma` (Phase 1) and `calculated-metrics.prisma`
 * (Phase 2.4) have both been carrying since their own headers were written
 * ("every future intelligence module (Resource Gap Engine, ...)" / "Resource
 * Gap — 'Resource Gap Engine' (staffing-requirement model) — not yet
 * designed"). See `resource-gap.types.ts`'s header for the full "where does
 * 'required' come from, given the schema has no staffing-requirement entity"
 * derivation rationale this service implements — the one substantive judgment
 * call this phase makes, made ONCE, in ONE place, and documented there.
 *
 * Structurally the newest sibling of `OrganizationQueryService`/
 * `TransferIntelligenceQueryService`: every public `get*` method follows the
 * identical two-step split — one bulk repository fetch (N+1-proof, see
 * `ResourceGapRepository`'s header), then a PURE `compute*`/`aggregate*`/
 * `classify*` function over plain data. This is what lets this service's
 * tests construct fixtures directly — including raw `Prisma.Decimal` values —
 * without mocking Prisma's query builder, the same `AllocationService`-derived
 * pattern every query-layer spec in this codebase follows.
 *
 * Read-only by construction: every method is a `get*` returning a freshly
 * computed projection; nothing here writes, recalculates-and-persists, or
 * mutates any row — "No workforce movement. No transfer creation. No employee
 * mutations. No project mutations," the spec's own words, verbatim true of
 * every line below.
 *
 * Rounding: every percentage/capacity-points figure is rounded to 2 decimal
 * places via `round2` — `allocationPercent`'s own DB precision
 * (`@db.Decimal(5,2)`) — the identical posture `OrganizationQueryService`'s
 * header documents, restated here because this engine's `requiredUtilization
 * Capacity`/`*CapacityGap` figures are SUMS of that exact column.
 * =============================================================================
 */
@Injectable()
export class ResourceGapService {
  constructor(private readonly repository: ResourceGapRepository) {}

  // ===========================================================================
  // GET /resource-gap/summary — org-wide rollup
  // ===========================================================================

  async getSummary(): Promise<ResourceGapSummary> {
    const pools = await this.repository.findPoolsWithGapInputs();
    return this.computeSummary(pools);
  }

  computeSummary(pools: PoolWithGapInputsRecord[]): ResourceGapSummary {
    const poolAnalyses = pools.map((pool) => this.computePoolResourceGap(pool));

    const statusCounts: Record<ResourceGapStatus, number> = {
      BALANCED: 0,
      SHORTAGE: 0,
      SURPLUS: 0,
      CRITICAL_SHORTAGE: 0,
    };
    for (const analysis of poolAnalyses) {
      statusCounts[analysis.status] += 1;
    }

    return {
      totalPools: pools.length,
      statusCounts,
      // The whole organization, read through the SAME demand/supply/gap lens
      // as a single pool — "roll every pool's figures up, then re-derive gap
      // and status from the rolled-up totals" (NOT "average the pools'
      // statuses", which would be meaningless over a categorical vocabulary).
      // See `aggregatePoolAnalyses`'s header for why summing first and
      // re-deriving once is the only arithmetically honest way to do this.
      organization: aggregatePoolAnalyses(poolAnalyses),
    };
  }

  // ===========================================================================
  // GET /resource-gap/pools — every pool's complete gap analysis
  // ===========================================================================

  async getPools(): Promise<PoolResourceGap[]> {
    const pools = await this.repository.findPoolsWithGapInputs();
    return pools.map((pool) => this.computePoolResourceGap(pool));
  }

  // ===========================================================================
  // GET /resource-gap/pools/:poolId — one pool's complete gap analysis
  // ===========================================================================

  /**
   * `404`s on the POOL — "a resource gap analysis FOR a pool that does not
   * exist is a request about nothing," the identical posture
   * `TransferIntelligenceQueryService.getEmployeeHistory`/`ProjectIntelligence
   * QueryService.getProjectIntelligence` both take for their own path-param
   * subjects (see either header). Unlike those two, there is no "empty but
   * valid" branch to fall through to afterwards — a pool that exists always
   * HAS a gap analysis (every pool, even one with zero employees, computes a
   * complete, well-defined `PoolResourceGap` — see `computePoolResourceGap`'s
   * comments on its `safeDivide`-free, total-over-empty-input arithmetic), so
   * existence is the ONLY thing worth checking before composing the response.
   */
  async getPoolById(poolId: string): Promise<PoolResourceGap> {
    const pool = await this.repository.findPoolWithGapInputsById(poolId);
    if (!pool) {
      throw new NotFoundException(`Employee pool '${poolId}' was not found`);
    }
    return this.computePoolResourceGap(pool);
  }

  // ===========================================================================
  // GET /resource-gap/critical — pools whose overall status is CRITICAL_SHORTAGE
  // ===========================================================================

  /**
   * Scoped to EXACTLY `CRITICAL_SHORTAGE` — not `CRITICAL_SHORTAGE | SHORTAGE`.
   * The spec names this page "Critical Shortages", and `ResourceGapStatus`
   * deliberately carries `SHORTAGE` and `CRITICAL_SHORTAGE` as two DISTINCT
   * tiers precisely so a reviewer can tell "needs attention soon" apart from
   * "needs attention NOW" (see `classifyResourceGapStatus`'s threshold
   * commentary) — collapsing them back together here would erase the very
   * distinction this engine exists to draw. The broader `SHORTAGE` band
   * remains fully visible (alongside everything else) on `GET /resource-gap/
   * pools` and in `getSummary`'s `statusCounts` — nothing is hidden, this view
   * is simply, deliberately, the narrowest one.
   */
  async getCritical(): Promise<CriticalShortagesReport> {
    const pools = await this.repository.findPoolsWithGapInputs();
    const critical = pools
      .map((pool) => this.computePoolResourceGap(pool))
      .filter((analysis) => analysis.status === 'CRITICAL_SHORTAGE');
    return { pools: critical };
  }

  // ===========================================================================
  // Core derivation — one pool's complete Resource Gap read
  // ===========================================================================

  /**
   * The engine's one piece of real arithmetic — everything else in this
   * service is fetching, mapping, or rolling this up. See `resource-gap.
   * types.ts`'s header for the full "demand = what active allocations
   * currently ask of this pool's people; supply = what this pool's active
   * headcount can offer in total" derivation this implements verbatim, and
   * `classifyResourceGapStatus` for the overall-`status` thresholds.
   *
   * Total over empty inputs by construction — a pool with zero active
   * employees computes a complete, well-defined, all-zero `PoolResourceGap`
   * (`status: 'BALANCED'`, the "an empty pool with nothing asked of it is not
   * 'in crisis' — it's simply inactive" reading `classifyResourceGapStatus`'s
   * zero-supply branch documents) — never a divide-by-zero, never a thrown
   * error. This is the SAME "a pool/project with no current allocations is a
   * normal, expected state, not an error" posture `OrganizationQueryService.
   * safeDivide` encodes; this engine simply never needs to divide by a
   * population count at all (every figure here is a count or a sum, not a
   * mean), so there is no `safeDivide` equivalent to call.
   */
  computePoolResourceGap(pool: PoolWithGapInputsRecord): PoolResourceGap {
    // Same "active employees only" basis `computePoolCapacitySummary` uses —
    // see `ResourceGapRepository`'s header for why a CURRENT-STATE capacity
    // read is the right lens here (mirrors `PoolCapacitySummary`/
    // `UtilizationSummary`, not the soft-delete-blind history views).
    const activeEmployees = pool.employees.filter((employee) => employee.isActive);
    const planningFocusEmployees = activeEmployees.filter((employee) => employee.grade?.isPlanningFocus === true);

    // "Engaged" = holds at least one currently-active allocation — i.e.
    // currently being drawn on by an active project, and therefore "required"
    // by it. The same `allocations.length > 0` partition test
    // `computePoolCapacitySummary`/`aggregateUtilization` both use for
    // "allocated" — restated here under this engine's own "demand" framing
    // (the identical fact, read through a different lens; see this file's
    // header for why these two readings must, and do, agree).
    const engagedEmployees = activeEmployees.filter((employee) => employee.allocations.length > 0);
    const engagedPlanningFocusEmployees = engagedEmployees.filter((employee) => employee.grade?.isPlanningFocus === true);

    const supply: ResourceSupply = {
      availableEmployees: activeEmployees.length,
      availablePlanningFocusEmployees: planningFocusEmployees.length,
      availableUtilizationCapacity: round2(activeEmployees.length * 100),
    };

    const demand: ResourceDemand = {
      requiredEmployees: engagedEmployees.length,
      requiredPlanningFocusEmployees: engagedPlanningFocusEmployees.length,
      requiredUtilizationCapacity: round2(sumActiveAllocationPercent(activeEmployees)),
    };

    const gap = computeGapAnalysis(supply, demand);

    return {
      poolId: pool.id,
      poolCode: pool.code,
      poolName: pool.name,
      zic: pool.zic ? toPoolRef(pool.zic) : null,
      isSharedPool: pool.zic === null,
      demand,
      supply,
      gap,
      status: classifyResourceGapStatus(supply, demand, gap),
    };
  }
}

// =============================================================================
// Pure helpers — shared arithmetic primitives, kept free of NestJS/Prisma I/O
// (the SAME "PURE compute*/build*/aggregate* function over plain data, kept
// separate from I/O" discipline `OrganizationQueryService`'s header documents
// — what makes every one of these trivially unit-testable against hand-built
// fixtures, `Prisma.Decimal` values included).
// =============================================================================

/** Rounds to 2 decimal places — restated from `OrganizationQueryService.round2` (see `resource-gap.repository.ts`'s header for why this module re-states rather than imports sibling-module internals). `allocationPercent`'s own DB precision (`@db.Decimal(5,2)`); every figure derived from it should report at that same precision rather than leak binary-fraction noise (`33.33 + 33.33 + 33.34 → 100.00000000000001`) into a foundation other engines will build on. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Normalizes a `Prisma.Decimal | number` to `number` at the query-layer boundary — restated from `OrganizationQueryService.toNumber` for the same "this module owns its own pure helpers" reason. */
export function toNumber(value: Prisma.Decimal | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

/** Sums `allocationPercent` across every currently-active allocation held by a set of (already active-filtered) employees — converting each `Prisma.Decimal` once at the boundary. The pool-level generalization of `OrganizationQueryService.sumAllocationPercent` (which sums one employee/project's rows); restated rather than imported for the same reason every helper in this section is. */
export function sumActiveAllocationPercent(employees: EmployeeWithGapInputsLike[]): number {
  return employees.reduce(
    (total, employee) =>
      total + employee.allocations.reduce((subtotal, allocation) => subtotal + toNumber(allocation.allocationPercent), 0),
    0,
  );
}

/** Maps an `{id, code, name}`-shaped `EmployeePool`/`ZIC` reference to the shared `ResourceGapPoolRef` projection — this module's own minimal mirror of `OrganizationQueryService.toRefSummary`/`OrgRefSummary` (see `resource-gap.types.ts`'s header for why this module defines, rather than imports, that shape). */
function toPoolRef(record: { id: string; code: string; name: string }): ResourceGapPoolRef {
  return { id: record.id, code: record.code, name: record.name };
}

/** `available - required`'s own three-way sign read — `> 0` is a surplus of supply over demand, `< 0` a shortfall, `0` an exact match. The spec's "Calculate: Shortage / Surplus / Balanced" instruction, applied verbatim to one dimension's own gap — see `GapDirection`'s doc-comment for how this differs from (and composes alongside) `classifyResourceGapStatus`'s threshold-based OVERALL verdict. */
export function classifyGapDirection(gap: number): GapDirection {
  if (gap > 0) {
    return 'SURPLUS';
  }
  if (gap < 0) {
    return 'SHORTAGE';
  }
  return 'BALANCED';
}

/** Builds the spec's three-dimension "Gap Analysis" — `available - required` plus its `GapDirection`, for Headcount, Planning-focus headcount, and Utilization capacity, in that order (mirroring `ResourceDemand`/`ResourceSupply`'s own field ordering, so the three triads read as one consistent vocabulary top to bottom). */
export function computeGapAnalysis(supply: ResourceSupply, demand: ResourceDemand): ResourceGapAnalysis {
  const headcountGap = supply.availableEmployees - demand.requiredEmployees;
  const planningFocusHeadcountGap = supply.availablePlanningFocusEmployees - demand.requiredPlanningFocusEmployees;
  const utilizationCapacityGap = round2(supply.availableUtilizationCapacity - demand.requiredUtilizationCapacity);

  return {
    headcountGap,
    headcountGapDirection: classifyGapDirection(headcountGap),
    planningFocusHeadcountGap,
    planningFocusHeadcountGapDirection: classifyGapDirection(planningFocusHeadcountGap),
    utilizationCapacityGap,
    utilizationCapacityGapDirection: classifyGapDirection(utilizationCapacityGap),
  };
}

/**
 * `classifyResourceGapStatus` — the engine's single overall verdict per pool,
 * and the ONE place this phase's "use reasonable thresholds derived from
 * actual calculated values; document thresholds in code comments" instruction
 * gets honoured.
 *
 * === Why the UTILIZATION CAPACITY gap, and not headcount? ===
 * Of the three Gap Analysis dimensions, only `utilizationCapacityGap` is a
 * continuous, percentage-point-denominated figure that admits a meaningful
 * "how SEVERE is this" gradient — `headcountGap`/`planningFocusHeadcountGap`
 * are small integer counts (a pool of 4 people is either "short by one person"
 * or it isn't; there is no fractional severity to a headcount of one). Capacity
 * points are exactly the "zoomed in" view of that same headcount gap — a
 * headcount-of-one shortfall in a 10-person pool (10% of capacity) reads as
 * meaningfully less severe than the identical one-person shortfall in a
 * 2-person pool (50% of capacity) — and capacity points are what let this
 * engine tell those two pools apart. (Headcount/planning-focus gaps remain
 * fully reported, with their own `GapDirection`, in `gap` — nothing is lost;
 * this is purely about which figure earns the FOUR-tier overall verdict.)
 *
 * === The thresholds, normalized and named ===
 * `capacityGapRatio = utilizationCapacityGap / availableUtilizationCapacity`
 * — the gap expressed as a FRACTION OF THE POOL'S OWN TOTAL CAPACITY (the
 * natural normalizing denominator: "how big is this shortfall/surplus,
 * relative to everything this pool actually has to offer" — the same
 * "normalize against the population's own size" instinct `safeDivide`-based
 * percentages throughout `OrganizationQueryService` already embody, applied
 * to a gap rather than a mean).
 *
 *   ratio  <  -0.25        → CRITICAL_SHORTAGE
 *     Active projects are drawing on more than a QUARTER MORE capacity than
 *     this pool can sustainably provide from its own headcount — the
 *     "needs attention NOW" tier `getCritical` scopes to.
 *   -0.25 <= ratio  <  0   → SHORTAGE
 *     Demand exceeds supply, but by less than a quarter of the pool's total
 *     capacity — a real, worth-watching gap that has not yet escalated.
 *    0   <= ratio <= 0.25  → BALANCED
 *     Supply matches demand, or modestly exceeds it — up to a quarter of
 *     headroom is healthy slack (covers leave, ramp-up, short-notice asks),
 *     not idle waste. (This is the deliberate asymmetry in this scheme: a
 *     small surplus is healthy; a small shortage is already worth a flag —
 *     exactly the asymmetry a workforce planner would draw by hand.)
 *   ratio  >  0.25         → SURPLUS
 *     Supply substantially exceeds demand — meaningfully idle capacity this
 *     pool could be lending elsewhere (the future Workforce Balancing /
 *     Transfer Recommendation engines' natural "where do I draw FROM" signal).
 *
 * `CAPACITY_GAP_THRESHOLD` (±0.25, a quarter of a pool's total capacity) is
 * the one tunable judgment call this engine makes — named, exported, and
 * documented in exactly this one place, so a future calibration pass has a
 * single constant to adjust, never a magic number re-derived at each call site.
 *
 * === The zero-supply edge case ===
 * `availableUtilizationCapacity === 0` (a pool with no active employees) makes
 * the ratio undefined by division — but it is ALSO, by construction, the one
 * state in which `requiredUtilizationCapacity` is GUARANTEED to be `0` too:
 * `computePoolResourceGap` derives `demand` exclusively from `activeEmployees`'
 * own currently-active allocations (never from any wider population — see
 * that method's comments), and `availableUtilizationCapacity` is sized from
 * that exact same `activeEmployees` set. Zero active employees therefore
 * means zero possible engagements, which means zero possible demand — "a pool
 * with nothing to give is asked for nothing" is not a business rule this
 * function enforces; it is a closure property of the derivation itself. So
 * the only reachable zero-supply state is zero-over-zero — an empty,
 * untouched pool, which reads as `BALANCED` ("not in crisis; simply
 * inactive" — the same "zero-over-zero is a normal, expected state, not an
 * error" reading `OrganizationQueryService.safeDivide` documents for
 * "average of zero things").
 */
export const CAPACITY_GAP_THRESHOLD = 0.25;

export function classifyResourceGapStatus(
  supply: ResourceSupply,
  demand: ResourceDemand,
  gap: ResourceGapAnalysis,
): ResourceGapStatus {
  if (supply.availableUtilizationCapacity === 0) {
    return 'BALANCED';
  }

  const capacityGapRatio = gap.utilizationCapacityGap / supply.availableUtilizationCapacity;

  if (capacityGapRatio < -CAPACITY_GAP_THRESHOLD) {
    return 'CRITICAL_SHORTAGE';
  }
  if (capacityGapRatio < 0) {
    return 'SHORTAGE';
  }
  if (capacityGapRatio <= CAPACITY_GAP_THRESHOLD) {
    return 'BALANCED';
  }
  return 'SURPLUS';
}

/**
 * Rolls a set of per-pool analyses up into ONE organization-wide
 * demand/supply/gap/status read — "sum every pool's demand and supply
 * figures, THEN re-derive the gap analysis and overall status from those
 * rolled-up totals," never "average the pools' already-computed gaps or
 * (worse) their categorical statuses".
 *
 * Why summing-then-re-deriving is the only honest approach: `ResourceGap
 * Status` is a CATEGORICAL verdict (`BALANCED`/`SHORTAGE`/`SURPLUS`/
 * `CRITICAL_SHORTAGE`) — there is no principled way to "average" four pools'
 * worth of `SHORTAGE`/`SURPLUS`/`BALANCED`/`CRITICAL_SHORTAGE` strings into a
 * fifth categorical answer; the only mathematically meaningful organization-
 * wide figure is the one computed by re-applying the EXACT SAME numeric
 * derivation (`computeGapAnalysis` → `classifyResourceGapStatus`) to the
 * organization's OWN totals — which is exactly what summing the underlying
 * `ResourceDemand`/`ResourceSupply` figures and re-deriving makes possible.
 * This also guarantees the organization-level read uses the identical,
 * single-source-of-truth threshold (`CAPACITY_GAP_THRESHOLD`) every pool-level
 * read does — one engine, one set of rules, applied at every scale.
 */
export function aggregatePoolAnalyses(analyses: PoolResourceGap[]): {
  demand: ResourceDemand;
  supply: ResourceSupply;
  gap: ResourceGapAnalysis;
  status: ResourceGapStatus;
} {
  const demand: ResourceDemand = analyses.reduce<ResourceDemand>(
    (total, analysis) => ({
      requiredEmployees: total.requiredEmployees + analysis.demand.requiredEmployees,
      requiredPlanningFocusEmployees: total.requiredPlanningFocusEmployees + analysis.demand.requiredPlanningFocusEmployees,
      requiredUtilizationCapacity: round2(total.requiredUtilizationCapacity + analysis.demand.requiredUtilizationCapacity),
    }),
    { requiredEmployees: 0, requiredPlanningFocusEmployees: 0, requiredUtilizationCapacity: 0 },
  );

  const supply: ResourceSupply = analyses.reduce<ResourceSupply>(
    (total, analysis) => ({
      availableEmployees: total.availableEmployees + analysis.supply.availableEmployees,
      availablePlanningFocusEmployees: total.availablePlanningFocusEmployees + analysis.supply.availablePlanningFocusEmployees,
      availableUtilizationCapacity: round2(total.availableUtilizationCapacity + analysis.supply.availableUtilizationCapacity),
    }),
    { availableEmployees: 0, availablePlanningFocusEmployees: 0, availableUtilizationCapacity: 0 },
  );

  const gap = computeGapAnalysis(supply, demand);

  return { demand, supply, gap, status: classifyResourceGapStatus(supply, demand, gap) };
}
