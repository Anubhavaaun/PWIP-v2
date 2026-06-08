/**
 * Resource Gap Engine — response shapes
 * =============================================================================
 * Plain, serialization-ready interfaces for the Phase 4.1 "Resource Gap
 * Engine Foundation" read APIs — the FIRST Resource Gap capability, and the
 * thing `organizational-backbone.prisma`'s Phase 1 header and `calculated-
 * metrics.prisma`'s Phase 2.4 header have both been forward-referencing as
 * "the future Resource Gap Engine (a staffing-requirement model — not yet
 * designed)" since Phase 1.
 *
 * === Where "required" comes from — the one judgment call this phase makes ===
 * The schema has NO standalone staffing-requirement entity (no "headcount
 * plan", no "project resourcing request" table — `calculated-metrics.prisma`
 * names that absence explicitly as the reason "Resource Gap" was deferred out
 * of the Phase 2.4 Health Score). The spec directs this engine to be built
 * "using existing: Employees, Employee Pools, Grades, Allocations, Projects"
 * — so "what does this pool need to supply" must be DERIVED from what active
 * `Project`s are ALREADY drawing from that pool's people, via `Allocation`,
 * not invented as a new planning input. Concretely, for each `EmployeePool`:
 *
 *   DEMAND ("required")  = what currently-active allocations ask of this
 *                          pool's active employees — the commitment level
 *                          active projects have already placed on this pool.
 *   SUPPLY ("available") = what this pool's active headcount can offer in
 *                          total, full stop (each active employee = 100
 *                          capacity points, mirroring `allocationPercent`'s
 *                          own "full capacity is 100%" convention — see
 *                          `EmployeeAllocationSummary.utilizationPercent`'s
 *                          backend doc-comment in `organization-query.types`).
 *
 * This reading makes "shortage" mean exactly what a workforce planner means
 * by it: *this pool is currently being asked for more than it can sustainably
 * provide from its own headcount* — fully derivable, today, from rows that
 * already exist; nothing here is invented or stubbed. (Compare `Resource
 * Gap`'s prerequisite row in that Phase 2.4 table: "a staffing-requirement
 * model — not yet designed". This phase is precisely that design, expressed
 * the only way the spec allows: as a derivation over existing data.)
 *
 * Every figure here mirrors `organization-query.types.ts`'s established
 * conventions verbatim: `Decimal` fields normalized to `number` at the query
 * boundary, percentages rounded to 2 decimal places (`round2` — see
 * `resource-gap.service.ts`), `OrgRefSummary`-shaped `{id, code, name}`
 * references. Deliberately NOT imported from that sibling module — see
 * `ResourceGapRepository`'s header for why this layer defines its own
 * minimal reference shapes (`ResourceGapPoolRef`) rather than reaching across
 * module boundaries, the same "small, intentional duplication" posture
 * `TransferIntelligenceQueryRepository`'s `TransferPoolRef`/`TransferEmployeeRef`
 * establish for an identical reason.
 * =============================================================================
 */

// --- Shared reference shapes --------------------------------------------------

export interface ResourceGapPoolRef {
  id: string;
  code: string;
  name: string;
}

// --- Resource Gap Status -------------------------------------------------------

/**
 * The four classifications the spec names verbatim. See
 * `classifyResourceGapStatus` in `resource-gap.service.ts` for the exact,
 * documented thresholds — derived from the UTILIZATION CAPACITY gap expressed
 * as a fraction of the pool's available capacity (the one continuous,
 * percentage-point-denominated figure among the three gap dimensions; the
 * other two are small integer headcounts that don't admit a meaningful
 * "how severe" gradient).
 */
export type ResourceGapStatus = 'BALANCED' | 'SHORTAGE' | 'SURPLUS' | 'CRITICAL_SHORTAGE';

/**
 * The simple three-way read the spec asks Gap Analysis to produce for EACH of
 * the three dimensions (Headcount / Planning-focus headcount / Utilization
 * capacity) — a plain sign test on that dimension's own `available - required`
 * gap (`> 0` → surplus, `< 0` → shortage, `= 0` → balanced). Distinct from
 * `ResourceGapStatus`: that is the engine's single OVERALL severity verdict
 * for a pool (with a fourth, `CRITICAL_SHORTAGE`, escalation tier and
 * threshold-based bands); this is each dimension's own unweighted direction.
 */
export type GapDirection = 'SHORTAGE' | 'SURPLUS' | 'BALANCED';

// --- Resource Demand / Supply / Gap --------------------------------------------

/** "For each Employee Pool: Required employees / Required planning-focus employees / Required utilization capacity" — the spec's Resource Demand triad, verbatim. See this file's header for exactly how each is derived from currently-active `Allocation` rows. */
export interface ResourceDemand {
  /** Count of DISTINCT active employees in this pool currently holding at least one active (non-terminal-status) allocation — i.e. currently engaged by, and therefore "required" by, active projects. */
  requiredEmployees: number;
  /** The same count, narrowed to employees whose `grade.isPlanningFocus` is `true` — the approved "S3-E6 planning focus" band `GradeMaster.isPlanningFocus` operationalizes (see that column's doc-comment in `organizational-backbone.prisma`). */
  requiredPlanningFocusEmployees: number;
  /** Sum of `allocationPercent` across every active allocation held by this pool's active employees — "how many capacity points active projects are currently drawing from this pool", in the same percentage-point units `allocationPercent`/`PoolCapacitySummary.averageUtilizationPercent` already use. May exceed `availableUtilizationCapacity` (that is precisely the shortage this engine exists to surface — see `toneForOverallocated`'s identical "this can legitimately exceed 100" framing for an individual employee, generalized here to a whole pool). */
  requiredUtilizationCapacity: number;
}

/** "For each Employee Pool: Available employees / Available planning-focus employees / Available utilization capacity" — the spec's Resource Supply triad, verbatim. */
export interface ResourceSupply {
  /** Count of active employees in this pool — the SAME basis `PoolCapacitySummary.activeEmployees` reports, so a pool's "Resource Gap supply" and "Pool Capacity" headcounts always agree. */
  availableEmployees: number;
  /** The same count, narrowed to `grade.isPlanningFocus`. */
  availablePlanningFocusEmployees: number;
  /** `availableEmployees * 100` — total capacity this pool can offer, expressed in the SAME percentage-point units `requiredUtilizationCapacity` uses (every active employee's full capacity IS 100 points — the one normalizing assumption that makes "demand vs. supply, in capacity points" a coherent comparison at all; see `EmployeeAllocationSummary.utilizationPercent`'s backend doc-comment for the precedent this generalizes from one person to a whole pool). */
  availableUtilizationCapacity: number;
}

/** "Calculate: Shortage / Surplus / Balanced for: Headcount / Planning-focus headcount / Utilization capacity" — the spec's Gap Analysis triad, verbatim. Each `*Gap` is `available - required` (positive = surplus of supply over demand, negative = shortfall); each `*Direction` is that gap's own three-way sign read (see `GapDirection`). */
export interface ResourceGapAnalysis {
  headcountGap: number;
  headcountGapDirection: GapDirection;
  planningFocusHeadcountGap: number;
  planningFocusHeadcountGapDirection: GapDirection;
  /** `availableUtilizationCapacity - requiredUtilizationCapacity`, in capacity points — the SAME figure `classifyResourceGapStatus` normalizes into the pool's overall `status`. */
  utilizationCapacityGap: number;
  utilizationCapacityGapDirection: GapDirection;
}

// --- Pool Resource Gap (Query 2 / Query 3) -------------------------------------

/** One pool's complete Resource Gap read — demand, supply, the three-dimension gap analysis, and the engine's single overall severity verdict. Backs both `GET /resource-gap/pools` (every pool) and `GET /resource-gap/pools/:poolId` (one pool, by id). */
export interface PoolResourceGap {
  poolId: string;
  poolCode: string;
  poolName: string;
  /** `null` for shared (organization-wide) pools — mirrors `PoolCapacitySummary.zic`'s identical nullable-`zicId` design; see that field's backend doc-comment. */
  zic: ResourceGapPoolRef | null;
  isSharedPool: boolean;
  demand: ResourceDemand;
  supply: ResourceSupply;
  gap: ResourceGapAnalysis;
  /** The engine's single overall verdict for this pool — see `ResourceGapStatus` and `classifyResourceGapStatus`'s documented thresholds. */
  status: ResourceGapStatus;
}

// --- Resource Gap Summary (Query 1 — org-wide rollup) ---------------------------

/** One organization-wide rollup: every pool's demand/supply summed, the SAME gap-analysis-and-status derivation re-applied at that aggregate scale (treating the whole organization as one pool — see `ResourceGapService.aggregatePoolAnalyses`), plus a census of how many pools fall into each `ResourceGapStatus` band. The natural "front door" headline view — the Resource Gap analogue of `TransferIntelligenceSummary`/`UtilizationSummary.organization`. */
export interface ResourceGapSummary {
  totalPools: number;
  /** Zero-filled census over the full, closed `ResourceGapStatus` vocabulary — mirrors `TransferPipelineSummary.counts`'s "closed vocabulary, always all four keys present, `0` is a genuine count not a missing one" posture (contrast `TransferSourceDestinationAnalytics.bySourcePool`'s deliberately-open, zero-omitting set — there is no such ambiguity here: every pool has exactly one status, always). */
  statusCounts: Record<ResourceGapStatus, number>;
  organization: {
    demand: ResourceDemand;
    supply: ResourceSupply;
    gap: ResourceGapAnalysis;
    status: ResourceGapStatus;
  };
}

// --- Critical Shortages (Query 4) ------------------------------------------------

/** `GET /resource-gap/critical` — every pool whose overall `status` is, specifically, `CRITICAL_SHORTAGE` (the spec's "Critical Shortages" page is named after, and scoped to, that one escalation tier — not the broader `SHORTAGE` band, which `GET /resource-gap/pools` already surfaces alongside everything else). A flat array, not a further wrapper shape — exactly `EmployeeTransferHistory.transferRequests`'s "plain array; the count IS `.length`" posture. */
export interface CriticalShortagesReport {
  pools: PoolResourceGap[];
}
