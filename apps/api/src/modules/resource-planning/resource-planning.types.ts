/**
 * Resource Planning Intelligence — response shapes
 * =============================================================================
 * Plain, serialization-ready interfaces for the Phase 4.2 "Resource Planning
 * Intelligence" read APIs — the domain's SECOND Resource layer, sitting one
 * level of abstraction above the Phase 4.1 "Resource Gap Engine Foundation"
 * (`resource-gap.types.ts`/`ResourceGapService`) it composes over verbatim.
 *
 * === Why this file introduces no `demand`/`supply`/`gap`/`status` shapes of
 * its own ===
 * Exactly the posture `ProjectIntelligenceSummary` documents one domain over
 * ("this aggregate introduces no shapes of its own for any sub-resource...
 * reuse outputs, do not duplicate"): every recommendation type the Phase 4.2
 * spec names — Pool Balancing Opportunities, Planning-Focus Risk Analysis,
 * Workforce Pressure Analysis, Organization Planning Summary — is fully
 * derivable from `PoolResourceGap`/`ResourceGapSummary`, the already-computed,
 * already-serialized outputs `ResourceGapService.getPools`/`getSummary` expose
 * (see `resource-planning.module.ts`'s header for the full "compose a sibling
 * SERVICE, never re-derive its logic" architectural rationale this restates).
 * `ResourcePlanningPoolRef`/`ResourcePlanningPoolSummary` below are the ONLY
 * shapes this file defines that look like Resource Gap shapes — and they are
 * deliberately narrower PROJECTIONS of `PoolResourceGap` (a `{id, code, name}`
 * reference plus the one signed figure — `utilizationCapacityGap` — every
 * recommendation type below actually reasons over), not parallel redefinitions
 * of `ResourceGapPoolRef`/`PoolResourceGap` themselves.
 *
 * === Read-only intelligence, restated at the type level ===
 * Every interface below is an ANALYSIS or a RECOMMENDATION — a candidate
 * pairing, a risk classification, a pressure tier, a summary count. None of
 * them is an instruction, a workflow record, or a mutation payload: there is
 * no `TransferRequest`-shaped "create this transfer" type here, no `status`
 * field a caller could PATCH, nothing with an id of its own to look up by.
 * This mirrors the spec's explicit scope line verbatim — "Only analysis and
 * recommendations. No employee mutations. No transfer creation. No allocation
 * changes. No workflow actions. No automated recommendations execution." —
 * expressed as a structural fact about this file's shapes, not just a runtime
 * promise the service keeps.
 * =============================================================================
 */

import { ResourceGapStatus } from '../resource-gap/resource-gap.types';

// --- Shared reference / projection shapes --------------------------------------

/**
 * Restated, byte-for-byte, from `ResourceGapPoolRef` — the SAME "small,
 * intentional duplication" posture that file's own header documents for its
 * relationship to `OrgRefSummary` (and `TransferPoolRef`/`TransferEmployeeRef`
 * before it): a minimal `{id, code, name}` reference shape, owned by THIS
 * layer, rather than an import that would couple this module's public surface
 * to `resource-gap.types`'s internal reference-shape choices.
 */
export interface ResourcePlanningPoolRef {
  id: string;
  code: string;
  name: string;
}

/**
 * A deliberately narrow projection of `PoolResourceGap` — exactly the fields
 * every recommendation type below actually reasons over (identity, ZIC scope,
 * and the ONE signed figure — `utilizationCapacityGap` — that drives both
 * Workforce Pressure classification and Balancing Opportunity pairing), not a
 * restatement of the full `demand`/`supply`/`gap`/`status` tuple a caller can
 * already get from `GET /resource-gap/pools`. Keeping this projection narrow
 * is the structural expression of "intelligence layer, not a re-export" — a
 * caller who wants the full breakdown behind a recommendation follows the
 * `poolId` back to `GET /resource-gap/pools/:poolId`, the same "drill down to
 * the source engine for the full picture" reading `CriticalShortagesPage`'s
 * header establishes for its own narrower-than-`PoolGapAnalysisPage` framing.
 */
export interface ResourcePlanningPoolSummary {
  poolId: string;
  poolCode: string;
  poolName: string;
  /** `null` for shared (organization-wide) pools — restated verbatim from `PoolResourceGap.zic`. */
  zic: ResourcePlanningPoolRef | null;
  isSharedPool: boolean;
  /**
   * `pool.gap.utilizationCapacityGap`, carried through verbatim — positive
   * means this pool currently has SPARE capacity (supply exceeds demand),
   * negative means it is currently SHORT (demand exceeds supply). The single
   * signed figure that makes "candidate resource movement" reasoning possible
   * without re-deriving anything: a pool's surplus is, by definition, the
   * capacity another pool's shortage could draw against.
   */
  utilizationCapacityGap: number;
}

// --- Workforce Pressure Analysis ------------------------------------------------

/**
 * The four classifications the spec names verbatim ("classify pools as
 * LOW_PRESSURE / MEDIUM_PRESSURE / HIGH_PRESSURE / CRITICAL_PRESSURE"). See
 * `classifyWorkforcePressure` in `resource-planning.service.ts` for the exact,
 * documented thresholds — a four-tier refinement of the SAME signed
 * `capacityGapRatio` (`utilizationCapacityGap / availableUtilizationCapacity`)
 * `classifyResourceGapStatus` already derives, read here through a
 * "how much workforce-planning ATTENTION does this pool currently demand"
 * lens rather than `classifyResourceGapStatus`'s "what is this pool's overall
 * standing" lens — two different questions over the one figure that answers
 * both, the same "reuse the derivation, change only the verdict bands for the
 * question being asked" posture this whole phase is built on.
 */
export type WorkforcePressureLevel = 'LOW_PRESSURE' | 'MEDIUM_PRESSURE' | 'HIGH_PRESSURE' | 'CRITICAL_PRESSURE';

/** One pool's workforce-pressure read — identity, the signed ratio driving the verdict (shown so a caller can audit *why* a pool landed in its band, the same "show your work" posture `PoolResourceGap.gap` gives the underlying status), and the verdict itself. */
export interface WorkforcePressure {
  poolId: string;
  poolCode: string;
  poolName: string;
  zic: ResourcePlanningPoolRef | null;
  isSharedPool: boolean;
  /** The underlying Resource Gap engine's own overall verdict for this pool — carried through so a caller can cross-reference "pressure" against "status" without a second fetch (they are related but DISTINCT reads of the same figure; see `WorkforcePressureLevel`'s header). */
  resourceGapStatus: ResourceGapStatus;
  /** `gap.utilizationCapacityGap / supply.availableUtilizationCapacity` — the SAME signed ratio `classifyResourceGapStatus` computes (restated here, not re-imported, for the same "this layer owns its own pure helpers" posture `resource-gap.service.ts` documents relative to `organization-query.service.ts`). Negative = short, positive = spare, `0` for the structural zero-supply edge case (see `classifyWorkforcePressure`). */
  capacityGapRatio: number;
  pressure: WorkforcePressureLevel;
}

/** `GET /resource-planning/pressure` — every pool's workforce-pressure read, ALL FOUR tiers present (a census surface, not an escalation list — contrast `PlanningFocusRiskReport`/`BalancingOpportunitiesReport` below, which are deliberately scoped to "the subset that needs attention"). One row per pool, the same "list, not detail" shape `PoolGapAnalysisPage` establishes for its own organization-wide breakdown. */
export interface WorkforcePressureReport {
  pools: WorkforcePressure[];
}

// --- Planning-Focus Risk Analysis ------------------------------------------------

/**
 * Three escalating risk tiers — deliberately NOT a four-way census including
 * a "no risk" band, because (mirroring `CriticalShortagesReport`'s "escalation
 * list, not a general-purpose table" framing) `PlanningFocusRiskReport` is, BY
 * DEFINITION, scoped to "pools where planning-focus headcount is below
 * demand" — the spec's own words. A pool with no shortfall has nothing to
 * classify here; it simply does not appear in the report (the same "absence
 * is the verdict" reading `CriticalShortagesPage`'s empty state gives an
 * all-clear result). See `classifyPlanningFocusRisk` for the exact, documented
 * thresholds over `shortageSeverity`.
 */
export type PlanningFocusRiskLevel = 'WATCH' | 'ELEVATED' | 'SEVERE';

/** One pool's planning-focus shortfall read — ONLY emitted for pools where `requiredPlanningFocusEmployees > availablePlanningFocusEmployees` (see `PlanningFocusRiskLevel`'s header). Carries both the raw headcount figures (so a caller can see the actual numbers behind the verdict, the same transparency `WorkforcePressure.capacityGapRatio` gives its own classification) and the derived severity/classification pair the spec names verbatim. */
export interface PlanningFocusRisk {
  poolId: string;
  poolCode: string;
  poolName: string;
  zic: ResourcePlanningPoolRef | null;
  isSharedPool: boolean;
  requiredPlanningFocusEmployees: number;
  availablePlanningFocusEmployees: number;
  /** `requiredPlanningFocusEmployees - availablePlanningFocusEmployees` — always a positive integer here (the report's membership condition; see `PlanningFocusRiskLevel`'s header), in headcount units (NOT capacity points — this dimension has no `* 100` normalization, mirroring `ResourceGapAnalysis.planningFocusHeadcountGap`'s own headcount-unit framing). */
  planningFocusShortfall: number;
  /** `planningFocusShortfall / requiredPlanningFocusEmployees` — what FRACTION of this pool's planning-focus DEMAND its current planning-focus SUPPLY fails to cover. The natural "how severe, relative to what's actually being asked of this pool" read — the same relative-to-demand framing `capacityGapRatio` gives at the whole-pool-capacity scale, narrowed here to the one grade band the spec singles out for its own recommendation type. */
  shortageSeverity: number;
  riskClassification: PlanningFocusRiskLevel;
}

/** `GET /resource-planning/planning-focus-risk` — every pool currently short on planning-focus headcount, ranked by severity. An escalation list, the SAME "subset that needs attention RIGHT NOW" shape `CriticalShortagesReport` establishes one engine over — an empty result here is equally good news, and `PlanningFocusRiskPage` frames it that way identically to `CriticalShortagesPage`. */
export interface PlanningFocusRiskReport {
  pools: PlanningFocusRisk[];
}

// --- Pool Balancing Opportunities -------------------------------------------------

/**
 * One CANDIDATE pairing — explicitly a candidate, not a proposal awaiting
 * one-click execution (see this file's header "read-only intelligence,
 * restated at the type level"; there is no `acceptOpportunity` mutation
 * anywhere in this phase, by design). `sourcePool` is a pool currently running
 * a capacity SURPLUS (positive `utilizationCapacityGap` — it has spare
 * capacity to potentially lend); `destinationPool` is a pool currently running
 * a capacity SHORTAGE (negative `utilizationCapacityGap` — it could use more).
 * See `identifyBalancingOpportunities` for the exact, documented pairing rule
 * and why `gapReductionPotential` is computed the way it is.
 */
export interface BalancingOpportunity {
  sourcePool: ResourcePlanningPoolSummary;
  destinationPool: ResourcePlanningPoolSummary;
  /**
   * `min(sourcePool's surplus capacity, |destinationPool's shortage capacity|)`,
   * in the same capacity-point units `ResourceGapAnalysis.utilizationCapacityGap`
   * uses — "how many of the destination's missing capacity points could this
   * specific source plausibly cover, bounded by what it actually has spare to
   * give." The natural ceiling on any single pairing's usefulness: lending more
   * than the source has spare is impossible, and closing more than the
   * destination is short is meaningless.
   */
  gapReductionPotential: number;
}

/** `GET /resource-planning/balancing-opportunities` — every candidate surplus→shortage pairing this analysis identifies, ranked by `gapReductionPotential` (highest first — the same "most-actionable-first" ordering `TransferAgingPage`'s bucket ranking and `CriticalShortagesPage`'s severity-first sort both establish). An empty result means no pool is currently running a capacity surplus while another runs a shortage — the organization's capacity is either uniformly balanced or uniformly stretched, and `BalancingOpportunitiesPage` frames that reading explicitly in its own empty state. */
export interface BalancingOpportunitiesReport {
  opportunities: BalancingOpportunity[];
}

// --- Organization Planning Summary ------------------------------------------------

/**
 * `GET /resource-planning/summary` — the five named counts the spec lists
 * verbatim ("Total shortage pools, Total surplus pools, Total critical pools,
 * Total planning-focus shortages, Total balancing opportunities"), PLUS one
 * additional closed-vocabulary census — `pressureCounts` — for the identical
 * reason `ResourceGapSummary.statusCounts` exists alongside its own
 * organization-level rollup: a dashboard headline naturally wants "how many
 * pools in each band", and `WorkforcePressureLevel` is this phase's own
 * closed, four-valued vocabulary crying out for the same zero-filled-census
 * treatment `TransferPipelineSummary.counts`/`ResourceGapSummary.statusCounts`
 * both already establish. Restating that precedent here — rather than making
 * a caller derive it client-side from `GET /resource-planning/pressure` — is
 * the same "the aggregate computes the rollup so nobody else has to" posture
 * `ResourceGapSummary` itself embodies one layer down.
 *
 * The natural "front door" headline view for this entire phase — the Resource
 * Planning analogue of `ResourceGapSummary`/`TransferIntelligenceSummary`.
 */
export interface ResourcePlanningSummary {
  /** Pools whose `ResourceGapStatus` is `SHORTAGE` OR `CRITICAL_SHORTAGE` — the spec's "Total shortage pools" read at its natural breadth (the broader band `PoolGapAnalysisPage` surfaces alongside `CriticalShortagesPage`'s narrower escalation list; see that page's header for the identical "broader band vs. narrower escalation tier" distinction this count restates one layer up). */
  totalShortagePools: number;
  /** Pools whose `ResourceGapStatus` is `SURPLUS` — the spec's "Total surplus pools" read verbatim; the natural complement to `totalShortagePools` and the population `identifyBalancingOpportunities` draws its `sourcePool` candidates from. */
  totalSurplusPools: number;
  /** Pools whose `ResourceGapStatus` is, specifically, `CRITICAL_SHORTAGE` — the spec's "Total critical pools" read verbatim; ALWAYS `<= totalShortagePools` (a strict subset — the same "narrower tier nested inside the broader band" relationship `CriticalShortagesReport`'s pools are a subset of `PoolGapAnalysisPage`'s). Equal to `pools.length` on `GET /resource-gap/critical` and to `pressureCounts.CRITICAL_PRESSURE` (see `classifyWorkforcePressure`'s documented "CRITICAL_PRESSURE if and only if CRITICAL_SHORTAGE" equivalence — the one band where this phase's own classification and the underlying engine's necessarily agree by construction). */
  totalCriticalPools: number;
  /** `planningFocusRisk.pools.length` — the spec's "Total planning-focus shortages" read verbatim; the count of pools currently short on planning-focus headcount, regardless of `riskClassification` tier (every entry in `GET /resource-planning/planning-focus-risk` counts once, by the report's own "only pools with an actual shortfall appear" membership rule — see `PlanningFocusRiskLevel`'s header). */
  totalPlanningFocusShortages: number;
  /** `balancingOpportunities.opportunities.length` — the spec's "Total balancing opportunities" read verbatim; the count of candidate surplus→shortage pairings `identifyBalancingOpportunities` currently identifies. */
  totalBalancingOpportunities: number;
  /** Zero-filled census over the full, closed `WorkforcePressureLevel` vocabulary — restates `ResourceGapSummary.statusCounts`'s "closed vocabulary, always all four keys present, `0` is a genuine count not a missing one" posture verbatim, one phase up (see this interface's own header for why this extra rollup belongs here). */
  pressureCounts: Record<WorkforcePressureLevel, number>;
}
