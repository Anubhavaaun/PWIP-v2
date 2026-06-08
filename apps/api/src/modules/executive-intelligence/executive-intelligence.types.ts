import { ResourceGapStatus } from '../resource-gap/resource-gap.types';
import { WorkforcePressureLevel } from '../resource-planning/resource-planning.types';

/**
 * Executive Intelligence — response shapes
 * =============================================================================
 * Plain, serialization-ready interfaces for the Phase 5.1 "Executive
 * Intelligence & Reporting Foundation" read APIs — a CROSS-DOMAIN composition
 * layer over four already-built read engines (`OrganizationQueryService`,
 * `TransferIntelligenceQueryService`, `ResourceGapService`,
 * `ResourcePlanningService`), re-projecting their already-computed outputs
 * into the headline figures, per-pool rollup, and cross-domain alert feed an
 * executive reviewer wants in ONE place — never re-deriving a single figure
 * any of those four engines has already computed (see
 * `ExecutiveIntelligenceService`'s header for the full "composition, not a
 * new analytics engine" rationale every shape below restates).
 *
 * Every numeric/classification field here is a verbatim carry-through of a
 * field already defined — and already documented at length — on its source
 * engine's own response shape. This file intentionally does NOT re-document
 * what e.g. `approvalRate` or `CRITICAL_PRESSURE` MEANS; see
 * `TransferIntelligenceSummary`/`WorkforcePressureLevel`/etc. for that. What
 * this file documents is WHICH fields this layer selects, and WHY each
 * selection is the right "headline" cut of a richer underlying shape.
 * =============================================================================
 */

// --- Executive Summary (Query 1 — cross-domain headline) ------------------------

/**
 * The organization-wide headline slice of `UtilizationSummary.organization`
 * (`OrganizationQueryService.getUtilizationSummary`) — three figures an
 * executive reads first: how many people, how many pools, how utilized. Every
 * SBG/ZIC/pool breakdown that aggregate also carries stays where it is —
 * `OrganizationHealthSnapshot.pools` is this layer's OWN per-pool rollup (see
 * below), built for a different question ("which pools need attention?") than
 * `UtilizationSummary`'s exhaustive multi-level census answers.
 */
export interface ExecutiveOrganizationSnapshot {
  /** `UtilizationSummary.organization.employeeCount` — active employees, organization-wide. */
  totalEmployees: number;
  /** `ResourceGapSummary.totalPools` — carried from the Resource Gap engine rather than counted independently, so this figure and `ExecutiveResourceGapSnapshot.statusCounts` can never silently disagree about "how many pools exist." */
  totalPools: number;
  /** `UtilizationSummary.organization.utilizationPercent` — the SAME organization-wide mean `PoolCapacitySummary`/`UtilizationSummary` both already define; not recomputed. */
  utilizationPercent: number;
}

/**
 * The headline slice of `TransferIntelligenceSummary`
 * (`TransferIntelligenceQueryService.getSummary`) — volume and outcome, the
 * two questions an executive asks about a workflow they don't operate
 * day-to-day: "how much is moving?" and "how is it resolving?". `pipeline`
 * status-by-status counts and aging-bucket detail stay on their own
 * dashboards — exactly the same "headline here, full breakdown one click
 * away" relationship `ExecutiveOrganizationSnapshot` has with
 * `UtilizationSummary`.
 */
export interface ExecutiveTransferSnapshot {
  /** `TransferIntelligenceSummary.totalRequests`. */
  totalRequests: number;
  /** `TransferIntelligenceSummary.activeRequests` — `DRAFT` + `SUBMITTED`, "occupies a live lifecycle slot." */
  activeRequests: number;
  /** `TransferIntelligenceSummary.approvalRate` — `null` carried through verbatim under the identical "no decided request yet" condition; see that field's own header for why `null`, not `0`, is the honest read. */
  approvalRate: number | null;
  /** `TransferIntelligenceSummary.averageApprovalTimeDays` — `null` under the identical "no approved request yet" condition. */
  averageApprovalTimeDays: number | null;
}

/**
 * The headline slice of `ResourceGapSummary` — the organization-wide verdict
 * plus the closed four-tier census, the SAME two figures
 * `ResourceGapDashboardPage` leads with. Per-pool detail lives in
 * `OrganizationHealthSnapshot.pools` (this layer's own rollup) and, in full,
 * on `PoolGapAnalysisPage`/`CriticalShortagesPage` — exactly the "headline
 * here, full breakdown one click away" relationship restated a second time.
 */
export interface ExecutiveResourceGapSnapshot {
  /** `ResourceGapSummary.organization.status` — the engine's own single overall verdict, treating the whole organization as one pool. */
  organizationStatus: ResourceGapStatus;
  /** `ResourceGapSummary.statusCounts` — the SAME zero-filled, closed-vocabulary census that summary leads with; carried through verbatim, not re-tallied, so it can never drift from the count `GET /resource-gap/summary` itself reports. */
  statusCounts: Record<ResourceGapStatus, number>;
}

/**
 * The headline slice of `ResourcePlanningSummary` — all five of its named
 * counts, carried through verbatim (this IS already the planning engine's own
 * "front door" rollup; there is nothing to select FROM it, only to re-surface
 * alongside its three cross-domain siblings so an executive sees workforce
 * planning pressure in the SAME glance as utilization, gap status, and
 * transfer volume — the entire point of an executive composition layer).
 */
export interface ExecutivePlanningSnapshot {
  totalShortagePools: number;
  totalSurplusPools: number;
  totalCriticalPools: number;
  totalPlanningFocusShortages: number;
  totalBalancingOpportunities: number;
}

/**
 * `GET /executive-intelligence/summary` — the front-door read: one
 * organization-wide headline figure set per composed domain, side by side.
 * The Executive Intelligence analogue of `ResourceGapSummary`/
 * `TransferIntelligenceSummary`/`ResourcePlanningSummary` — except this one
 * rolls up FOUR engines' own "front door" reads into one, rather than
 * computing a single domain's first-class figures from scratch. That
 * distinction — composing existing summaries, not deriving a new one — is
 * the entire architectural posture of this phase; see
 * `ExecutiveIntelligenceService.getSummary` for exactly how each slice below
 * is selected (never recomputed) from its source engine's already-resolved
 * response.
 */
export interface ExecutiveSummary {
  organization: ExecutiveOrganizationSnapshot;
  transfers: ExecutiveTransferSnapshot;
  resourceGap: ExecutiveResourceGapSnapshot;
  planning: ExecutivePlanningSnapshot;
}

// --- Executive Alerts (Query 2 — cross-domain escalation feed) ------------------

/**
 * The closed vocabulary of domains an alert can originate from — each one a
 * DIRECT carry-through of a classification an underlying engine has already
 * computed and named (never a new threshold invented at this layer; see
 * `ExecutiveIntelligenceService`'s "Why these four alert rules, and no
 * others" section for the full membership rationale).
 */
export type ExecutiveAlertDomain = 'RESOURCE_GAP' | 'WORKFORCE_PRESSURE' | 'PLANNING_FOCUS_RISK';

/**
 * The closed two-tier severity vocabulary every alert carries — deliberately
 * narrower than any single source engine's own tiers (`ResourceGapStatus` has
 * four bands, `WorkforcePressureLevel` has four, `PlanningFocusRiskLevel` has
 * three): an executive alert feed answers exactly one question — "does this
 * need my attention NOW (`CRITICAL`), or should I be aware of it
 * (`WARNING`)?" — collapsing each source engine's finer-grained classification
 * down to that binary is the act of "translating raw metrics into executive
 * signal," the spec's own framing for what this whole phase exists to do.
 * `BALANCED`/`SURPLUS`/`LOW_PRESSURE`/`MEDIUM_PRESSURE`/`WATCH`/`ELEVATED`
 * pools generate no alert at all — exactly as `CriticalShortagesPage` shows
 * only its own narrow escalation tier, not every pool's full status.
 */
export type ExecutiveAlertSeverity = 'WARNING' | 'CRITICAL';

/**
 * One cross-domain alert — a single pool's single already-computed
 * classification, re-expressed as an executive-facing escalation entry. Every
 * field below is either a verbatim carry-through (`domain`/`severity`/
 * `poolId`/`poolCode`/`poolName`) or a short, fixed-template restatement of a
 * classification the source engine already named (`title`/`description` —
 * see `buildAlert`'s exhaustive switch for the closed set of templates; there
 * is no free-form text generation anywhere in this layer).
 */
export interface ExecutiveAlert {
  domain: ExecutiveAlertDomain;
  severity: ExecutiveAlertSeverity;
  /** Short, fixed-template label — e.g. "Critical resource shortage". One of a closed, enumerable set; never freely generated. */
  title: string;
  /** One-sentence, fixed-template elaboration naming the pool and the underlying figure that triggered this alert (e.g. the capacity gap ratio, the shortage severity) — "show your work," the SAME transparency posture `PoolGapAnalysisPage`'s `formatGap` and `BalancingOpportunitiesPage`'s `formatMovement` both give their own figures. */
  description: string;
  poolId: string;
  poolCode: string;
  poolName: string;
}

/**
 * `GET /executive-intelligence/alerts` — every currently-open cross-domain
 * alert, `CRITICAL` first, ranked the SAME "most-severe-first" way
 * `BalancingOpportunitiesPage`/`PlanningFocusRiskPage` both rank their own
 * escalation lists. `totalCritical`/`totalWarning` are zero-filled census
 * counts over the closed `ExecutiveAlertSeverity` vocabulary — the SAME
 * "closed vocabulary, `0` is a genuine count" posture `ResourceGapSummary.
 * statusCounts` documents — so a summary card can render "3 Critical, 1
 * Warning" without the caller re-counting `alerts` itself.
 */
export interface ExecutiveAlertsReport {
  alerts: ExecutiveAlert[];
  totalCritical: number;
  totalWarning: number;
}

// --- Organization Health Snapshot (Query 3 — per-pool cross-domain rollup) ------

/**
 * One pool's signals, joined across THREE engines by the one key they all
 * share — `poolId` — into a single row: utilization (Organization Query),
 * resource-gap status (Resource Gap), and workforce pressure (Resource
 * Planning). This is the genuinely NEW thing this layer produces — not a new
 * FIGURE (every field is a carry-through), but a new JOIN: putting three
 * already-separately-readable per-pool facts side by side so a reviewer can
 * see, in one row, "this pool is 95% utilized AND in CRITICAL_SHORTAGE AND
 * under CRITICAL_PRESSURE" without cross-referencing three separate tables —
 * exactly the cross-referencing `WorkforcePressurePage`'s own "Resource Gap
 * Status" column already does ONE level (gap ↔ pressure); this rollup
 * generalizes that join one engine further, to utilization.
 */
export interface OrganizationHealthPool {
  poolId: string;
  poolCode: string;
  poolName: string;
  isSharedPool: boolean;
  /** `PoolCapacitySummary.averageUtilizationPercent` — carried through verbatim from `OrganizationQueryService.getPoolCapacitySummary`. */
  utilizationPercent: number;
  /** `PoolResourceGap.status` (via `ResourceGapService.getPools`) — carried through verbatim, the SAME figure `WorkforcePressure.resourceGapStatus` cross-references. */
  resourceGapStatus: ResourceGapStatus;
  /** `WorkforcePressure.pressure` (via `ResourcePlanningService.getPressure`) — carried through verbatim. */
  pressure: WorkforcePressureLevel;
}

/**
 * `GET /executive-intelligence/organization-health` — every pool's
 * cross-domain rollup row, plus the SAME organization-wide utilization
 * headline `ExecutiveOrganizationSnapshot` carries (repeated here so this
 * view is independently meaningful — "the organization overall, AND every
 * pool in detail" — without forcing a caller to fetch `/summary` first for
 * context, the SAME self-sufficiency `ResourceGapSummary` gives its own
 * `organization` + `statusCounts` pairing).
 */
export interface OrganizationHealthSnapshot {
  organization: ExecutiveOrganizationSnapshot;
  pools: OrganizationHealthPool[];
}

// --- Executive Planning Outlook (Query 4 — bounded executive cut of planning) ---

/**
 * One pool ranked into the "needs attention soonest" view — a direct carry of
 * `WorkforcePressure`'s own per-pool fields, narrowed to the two an executive
 * outlook needs to explain WHY this pool is on the list (its tier, and the
 * signed ratio that produced it) without the full cross-reference detail
 * `WorkforcePressurePage`'s table already provides in depth.
 */
export interface PlanningOutlookPressureEntry {
  poolId: string;
  poolCode: string;
  poolName: string;
  pressure: WorkforcePressureLevel;
  capacityGapRatio: number;
}

/**
 * One candidate pairing surfaced for the executive outlook — a direct,
 * unmodified carry of `BalancingOpportunity`'s own two pool refs and its
 * `gapReductionPotential`, narrowed to pool identity (not the full
 * `ResourcePlanningPoolSummary` shape `BalancingOpportunitiesPage` renders —
 * an executive outlook names the candidate movement, it does not need to
 * restate each pool's own ZIC/shared-pool/capacity-gap detail a click away on
 * `BalancingOpportunitiesPage` already covers in full).
 */
export interface PlanningOutlookOpportunityEntry {
  sourcePoolId: string;
  sourcePoolName: string;
  destinationPoolId: string;
  destinationPoolName: string;
  gapReductionPotential: number;
}

/**
 * `GET /executive-intelligence/planning-outlook` — a BOUNDED executive cut of
 * `ResourcePlanningSummary`/`WorkforcePressureReport`/
 * `BalancingOpportunitiesReport`: the five headline counts (verbatim, so this
 * view stays self-sufficient — the SAME "organization + detail, one fetch"
 * posture `OrganizationHealthSnapshot` and `ResourceGapSummary` both give),
 * plus the `topPressurePools` (highest-pressure pools first, `LOW_PRESSURE`
 * excluded — only pools an executive would plausibly need to act on) and
 * `topOpportunities` (highest-`gapReductionPotential` pairings first) —
 * "what needs my attention soonest, and what's the most promising fix
 * already identified," the bounded, executive-altitude reading of the SAME
 * data `WorkforcePressurePage`/`BalancingOpportunitiesPage` show in
 * unbounded, operational depth. `EXECUTIVE_OUTLOOK_LIMIT` (see the service)
 * is the ONLY new constant this entire phase introduces — a presentation
 * bound, not a business-rule threshold; see that constant's own header for
 * why a bound here is honest rather than arbitrary.
 */
export interface PlanningOutlook {
  totalShortagePools: number;
  totalSurplusPools: number;
  totalCriticalPools: number;
  totalPlanningFocusShortages: number;
  totalBalancingOpportunities: number;
  topPressurePools: PlanningOutlookPressureEntry[];
  topOpportunities: PlanningOutlookOpportunityEntry[];
}
