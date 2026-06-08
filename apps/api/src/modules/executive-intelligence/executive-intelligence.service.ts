import { Injectable } from '@nestjs/common';
import { OrganizationQueryService } from '../organization-query/organization-query.service';
import { PoolCapacitySummary, UtilizationSummary } from '../organization-query/organization-query.types';
import { TransferIntelligenceQueryService } from '../transfer-intelligence-query/transfer-intelligence-query.service';
import { TransferIntelligenceSummary } from '../transfer-intelligence-query/transfer-intelligence-query.types';
import { ResourceGapService } from '../resource-gap/resource-gap.service';
import { PoolResourceGap, ResourceGapSummary } from '../resource-gap/resource-gap.types';
import { ResourcePlanningService } from '../resource-planning/resource-planning.service';
import {
  BalancingOpportunitiesReport,
  BalancingOpportunity,
  PlanningFocusRisk,
  PlanningFocusRiskReport,
  ResourcePlanningSummary,
  WorkforcePressure,
  WorkforcePressureReport,
} from '../resource-planning/resource-planning.types';
import {
  ExecutiveAlert,
  ExecutiveAlertsReport,
  ExecutiveOrganizationSnapshot,
  ExecutivePlanningSnapshot,
  ExecutiveResourceGapSnapshot,
  ExecutiveSummary,
  ExecutiveTransferSnapshot,
  OrganizationHealthPool,
  OrganizationHealthSnapshot,
  PlanningOutlook,
  PlanningOutlookOpportunityEntry,
  PlanningOutlookPressureEntry,
} from './executive-intelligence.types';

/**
 * ExecutiveIntelligenceService
 * =============================================================================
 * The Phase 5.1 "Executive Intelligence & Reporting Foundation" engine — a
 * pure COMPOSING façade over FOUR already-built sibling services
 * (`OrganizationQueryService`, `TransferIntelligenceQueryService`,
 * `ResourceGapService`, `ResourcePlanningService`), re-projecting their
 * already-computed outputs into the headline figures, per-pool rollup,
 * cross-domain alert feed, and bounded planning outlook an executive reviewer
 * needs in ONE place.
 *
 * === Why composition, not a new analytics engine — restated at the service
 * level, generalized one composition hop further than `ResourcePlanning
 * Service`'s own identical posture ===
 * Every number, classification, and ranking surfaced below was ALREADY
 * computed — and already exhaustively documented — by one of the four
 * injected services: utilization by `OrganizationQueryService`, transfer
 * volume/outcome by `TransferIntelligenceQueryService`, demand/supply/gap by
 * `ResourceGapService`, pressure/risk/balancing by `ResourcePlanningService`.
 * This service queries NOTHING directly (no `PrismaService`, no repository —
 * see `ExecutiveIntelligenceModule`'s header for the structural proof), and
 * invents NO new business-rule thresholds (see "Why these four alert rules,
 * and no others," below, and `PlanningOutlook`'s own header for the one
 * deliberate exception — a presentation BOUND, not a threshold). It is,
 * byte-for-byte, an assembly of four sibling services' already-loaded
 * outputs — the "compose a sibling SERVICE, never re-derive its logic"
 * posture `ProjectIntelligenceQueryService` established and
 * `ResourcePlanningService` restated, generalized here from one composed
 * engine to four.
 *
 * === Why these four alert rules, and no others ===
 * `identifyAlerts` raises an `ExecutiveAlert` for exactly four
 * already-named classifications — never a figure this layer computes itself:
 *
 *   1. `CRITICAL` — `PoolResourceGap.status === 'CRITICAL_SHORTAGE'`
 *      (Resource Gap's own most severe verdict).
 *   2. `CRITICAL` — `PlanningFocusRisk.riskClassification === 'SEVERE'`
 *      (Planning's own most severe planning-focus verdict — a DISTINCT
 *      dimension from #1: a pool can be `CRITICAL_SHORTAGE` on overall
 *      capacity while its planning-focus headcount is healthy, or vice
 *      versa; see `PlanningFocusRiskLevel`'s header for why these two
 *      verdicts are independent, not nested).
 *   3. `WARNING` — `WorkforcePressure.pressure === 'HIGH_PRESSURE'`
 *      (the SECOND-most-severe pressure tier — deliberately NOT
 *      `CRITICAL_PRESSURE`: `classifyWorkforcePressure`'s own header
 *      documents that `CRITICAL_PRESSURE` is mathematically IDENTICAL to,
 *      and therefore raised for EXACTLY the same pools as,
 *      `CRITICAL_SHORTAGE` — alerting on both would silently double-count
 *      the same pool under two titles, the precise "two copies that can
 *      drift" anti-pattern this whole layer exists to avoid. Rule #1
 *      already covers that population; rule #3 covers the next tier down).
 *   4. `WARNING` — `PlanningFocusRisk.riskClassification === 'ELEVATED'`
 *      (the middle planning-focus tier — `WATCH`, the mildest, raises no
 *      alert at all: an executive feed exists to surface what NEEDS
 *      attention, not to restate every figure that merely EXISTS — the SAME
 *      "only pools with an actual shortfall appear" narrowing
 *      `PlanningFocusRiskReport` itself already applies one tier up, applied
 *      again here one tier further).
 *
 * Every other classification — `BALANCED`/`SURPLUS`/`SHORTAGE` resource-gap
 * statuses, `LOW_PRESSURE`/`MEDIUM_PRESSURE`, `WATCH` planning-focus risk —
 * generates no alert: they describe pools an executive does not need
 * escalated to them. This is a SELECTION over already-closed vocabularies,
 * not an invention of new ones.
 * =============================================================================
 */
@Injectable()
export class ExecutiveIntelligenceService {
  constructor(
    private readonly organizationQueryService: OrganizationQueryService,
    private readonly transferIntelligenceQueryService: TransferIntelligenceQueryService,
    private readonly resourceGapService: ResourceGapService,
    private readonly resourcePlanningService: ResourcePlanningService,
  ) {}

  async getSummary(): Promise<ExecutiveSummary> {
    const [utilization, transferSummary, gapSummary, planningSummary] = await Promise.all([
      this.organizationQueryService.getUtilizationSummary(),
      this.transferIntelligenceQueryService.getSummary(),
      this.resourceGapService.getSummary(),
      this.resourcePlanningService.getSummary(),
    ]);

    return computeExecutiveSummary(utilization, transferSummary, gapSummary, planningSummary);
  }

  async getAlerts(): Promise<ExecutiveAlertsReport> {
    const [pools, pressureReport, riskReport] = await Promise.all([
      this.resourceGapService.getPools(),
      this.resourcePlanningService.getPressure(),
      this.resourcePlanningService.getPlanningFocusRisk(),
    ]);

    return computeAlertsReport(pools, pressureReport, riskReport);
  }

  async getOrganizationHealth(): Promise<OrganizationHealthSnapshot> {
    const [utilization, capacitySummaries, pools, pressureReport] = await Promise.all([
      this.organizationQueryService.getUtilizationSummary(),
      this.organizationQueryService.getPoolCapacitySummary(),
      this.resourceGapService.getPools(),
      this.resourcePlanningService.getPressure(),
    ]);

    return computeOrganizationHealthSnapshot(utilization, capacitySummaries, pools, pressureReport);
  }

  async getPlanningOutlook(): Promise<PlanningOutlook> {
    const [planningSummary, pressureReport, opportunitiesReport] = await Promise.all([
      this.resourcePlanningService.getSummary(),
      this.resourcePlanningService.getPressure(),
      this.resourcePlanningService.getBalancingOpportunities(),
    ]);

    return computePlanningOutlook(planningSummary, pressureReport, opportunitiesReport);
  }
}

// --- Pure derivations — separated from I/O, the SAME testing convention every
// sibling engine in this lineage establishes (see `resource-planning.service.ts`'s
// header for the fullest restatement of "why pure functions, hand-fixturable,
// with no database/Prisma mocking required"). -----------------------------------

/**
 * Selects `ExecutiveOrganizationSnapshot`'s three fields, verbatim, from
 * `UtilizationSummary.organization` and `ResourceGapSummary.totalPools` — see
 * that interface's own header for why `totalPools` is carried from the gap
 * engine rather than counted independently.
 */
export function toExecutiveOrganizationSnapshot(
  utilization: UtilizationSummary,
  gapSummary: ResourceGapSummary,
): ExecutiveOrganizationSnapshot {
  return {
    totalEmployees: utilization.organization.employeeCount,
    totalPools: gapSummary.totalPools,
    utilizationPercent: utilization.organization.utilizationPercent,
  };
}

/** Selects `ExecutiveTransferSnapshot`'s four fields, verbatim, from `TransferIntelligenceSummary`. */
export function toExecutiveTransferSnapshot(summary: TransferIntelligenceSummary): ExecutiveTransferSnapshot {
  return {
    totalRequests: summary.totalRequests,
    activeRequests: summary.activeRequests,
    approvalRate: summary.approvalRate,
    averageApprovalTimeDays: summary.averageApprovalTimeDays,
  };
}

/** Selects `ExecutiveResourceGapSnapshot`'s two fields, verbatim, from `ResourceGapSummary`. */
export function toExecutiveResourceGapSnapshot(summary: ResourceGapSummary): ExecutiveResourceGapSnapshot {
  return {
    organizationStatus: summary.organization.status,
    statusCounts: summary.statusCounts,
  };
}

/** Carries `ResourcePlanningSummary`'s five named counts through verbatim — see `ExecutivePlanningSnapshot`'s header for why there is nothing to SELECT here, only to re-surface. */
export function toExecutivePlanningSnapshot(summary: ResourcePlanningSummary): ExecutivePlanningSnapshot {
  return {
    totalShortagePools: summary.totalShortagePools,
    totalSurplusPools: summary.totalSurplusPools,
    totalCriticalPools: summary.totalCriticalPools,
    totalPlanningFocusShortages: summary.totalPlanningFocusShortages,
    totalBalancingOpportunities: summary.totalBalancingOpportunities,
  };
}

/** Assembles `ExecutiveSummary` from each composed engine's own already-resolved response — the four `toExecutive*Snapshot` selections, side by side. */
export function computeExecutiveSummary(
  utilization: UtilizationSummary,
  transferSummary: TransferIntelligenceSummary,
  gapSummary: ResourceGapSummary,
  planningSummary: ResourcePlanningSummary,
): ExecutiveSummary {
  return {
    organization: toExecutiveOrganizationSnapshot(utilization, gapSummary),
    transfers: toExecutiveTransferSnapshot(transferSummary),
    resourceGap: toExecutiveResourceGapSnapshot(gapSummary),
    planning: toExecutivePlanningSnapshot(planningSummary),
  };
}

/** `Math.round(ratio * 1000) / 10` — the SAME "fraction → one-decimal percent" presentation `PlanningFocusRiskPage.formatSeverity` already applies; restated here so `description` strings render the identical figure the same way. */
function percent(ratio: number): string {
  return `${Math.round(ratio * 1000) / 10}%`;
}

/** Builds the one `CRITICAL` alert rule #1 raises — see the service header's "Why these four alert rules" for the full membership rationale. */
function buildResourceGapAlert(pool: PoolResourceGap): ExecutiveAlert {
  return {
    domain: 'RESOURCE_GAP',
    severity: 'CRITICAL',
    title: 'Critical resource shortage',
    description: `${pool.poolName} (${pool.poolCode}) is in CRITICAL_SHORTAGE — its capacity gap is ${pool.gap.utilizationCapacityGap.toLocaleString()} points short of demand.`,
    poolId: pool.poolId,
    poolCode: pool.poolCode,
    poolName: pool.poolName,
  };
}

/** Builds the one `WARNING` alert rule #3 raises — see the service header for why `CRITICAL_PRESSURE` is deliberately excluded (covered by rule #1 already). */
function buildWorkforcePressureAlert(pool: WorkforcePressure): ExecutiveAlert {
  return {
    domain: 'WORKFORCE_PRESSURE',
    severity: 'WARNING',
    title: 'High workforce pressure',
    description: `${pool.poolName} (${pool.poolCode}) is under HIGH_PRESSURE — its capacity gap ratio is ${percent(pool.capacityGapRatio)} of available capacity.`,
    poolId: pool.poolId,
    poolCode: pool.poolCode,
    poolName: pool.poolName,
  };
}

/** Builds the `SEVERE`/`ELEVATED` planning-focus alerts (rules #2 and #4) — the one alert-builder that varies its own severity/title by the source classification, because both tiers share one domain and one underlying figure (`shortageSeverity`). */
function buildPlanningFocusRiskAlert(pool: PlanningFocusRisk): ExecutiveAlert {
  const severity = pool.riskClassification === 'SEVERE' ? 'CRITICAL' : 'WARNING';
  const title = pool.riskClassification === 'SEVERE' ? 'Severe planning-focus shortfall' : 'Elevated planning-focus risk';
  return {
    domain: 'PLANNING_FOCUS_RISK',
    severity,
    title,
    description: `${pool.poolName} (${pool.poolCode}) is short ${pool.planningFocusShortfall.toLocaleString()} planning-focus employee(s) — ${percent(pool.shortageSeverity)} of demand uncovered (${pool.riskClassification}).`,
    poolId: pool.poolId,
    poolCode: pool.poolCode,
    poolName: pool.poolName,
  };
}

const ALERT_SEVERITY_SORT_ORDER: Record<ExecutiveAlert['severity'], number> = { CRITICAL: 0, WARNING: 1 };

/**
 * Runs the four membership rules (see the service header) over the three
 * already-classified inputs, builds one `ExecutiveAlert` per match, sorts
 * `CRITICAL` first (ties broken by pool name, for stable, predictable
 * ordering — the SAME "deterministic tie-break" posture
 * `identifyBalancingOpportunities` documents for its own ranking), and
 * zero-fills the closed `{CRITICAL, WARNING}` census — the SAME
 * "closed-vocabulary, `0` is a genuine count" posture `countByPressure`
 * establishes one layer down.
 */
export function computeAlertsReport(
  pools: PoolResourceGap[],
  pressureReport: WorkforcePressureReport,
  riskReport: PlanningFocusRiskReport,
): ExecutiveAlertsReport {
  const alerts: ExecutiveAlert[] = [
    ...pools.filter((pool) => pool.status === 'CRITICAL_SHORTAGE').map(buildResourceGapAlert),
    ...pressureReport.pools.filter((pool) => pool.pressure === 'HIGH_PRESSURE').map(buildWorkforcePressureAlert),
    ...riskReport.pools.filter((pool) => pool.riskClassification === 'SEVERE' || pool.riskClassification === 'ELEVATED').map(buildPlanningFocusRiskAlert),
  ];

  alerts.sort((a, b) => ALERT_SEVERITY_SORT_ORDER[a.severity] - ALERT_SEVERITY_SORT_ORDER[b.severity] || a.poolName.localeCompare(b.poolName));

  return {
    alerts,
    totalCritical: alerts.filter((alert) => alert.severity === 'CRITICAL').length,
    totalWarning: alerts.filter((alert) => alert.severity === 'WARNING').length,
  };
}

/**
 * Joins three already-separately-readable per-pool facts — utilization
 * (`PoolCapacitySummary`), resource-gap status (`PoolResourceGap`), and
 * workforce pressure (`WorkforcePressure`) — by their one shared key,
 * `poolId`, into `OrganizationHealthPool` rows. `Map`-indexes the latter two
 * (each is a closed, one-row-per-pool census — the SAME guarantee
 * `ResourceGapSummary.statusCounts`'s "every pool has exactly one status,
 * always" documents, restated here as "exactly one row per pool, joinable by
 * key with no fan-out"), then iterates `capacitySummaries` as the base list —
 * `OrganizationQueryService.getPoolCapacitySummary` and
 * `ResourceGapService.getPools` both enumerate "every active `EmployeePool`"
 * from the identical underlying table, so the three populations are
 * guaranteed identical in membership; a missing join match would indicate a
 * genuine cross-engine drift, not an expected absence — hence `find`/`get`
 * rather than a defensive optional chain that would silently mask one.
 */
export function computeOrganizationHealthSnapshot(
  utilization: UtilizationSummary,
  capacitySummaries: PoolCapacitySummary[],
  pools: PoolResourceGap[],
  pressureReport: WorkforcePressureReport,
): OrganizationHealthSnapshot {
  const gapByPoolId = new Map(pools.map((pool) => [pool.poolId, pool]));
  const pressureByPoolId = new Map(pressureReport.pools.map((pool) => [pool.poolId, pool]));

  const rows: OrganizationHealthPool[] = capacitySummaries.map((capacity) => {
    const gap = gapByPoolId.get(capacity.poolId);
    const pressure = pressureByPoolId.get(capacity.poolId);
    if (!gap || !pressure) {
      throw new Error(`Cross-engine drift: pool ${capacity.poolCode} (${capacity.poolId}) is missing from the Resource Gap/Resource Planning census.`);
    }
    return {
      poolId: capacity.poolId,
      poolCode: capacity.poolCode,
      poolName: capacity.poolName,
      isSharedPool: capacity.isSharedPool,
      utilizationPercent: capacity.averageUtilizationPercent,
      resourceGapStatus: gap.status,
      pressure: pressure.pressure,
    };
  });

  return {
    organization: {
      totalEmployees: utilization.organization.employeeCount,
      totalPools: capacitySummaries.length,
      utilizationPercent: utilization.organization.utilizationPercent,
    },
    pools: rows,
  };
}

/**
 * The ONLY new constant this entire phase introduces — and deliberately NOT a
 * business-rule threshold (it changes no classification, raises no alert,
 * alters no count): a PRESENTATION bound on how many entries
 * `PlanningOutlook.topPressurePools`/`topOpportunities` each carry. An
 * executive outlook is, by its own nature, a bounded "what's most pressing"
 * cut — `WorkforcePressurePage`/`BalancingOpportunitiesPage` already exist for
 * the unbounded operational view (and `PlanningOutlook`'s five summary counts,
 * carried verbatim, tell the caller exactly how much was left off: "see 7
 * critical pools total, here are the top 5"). `5` mirrors the conventional
 * "top-N" cut size; honest because the bound is STATED — both in this
 * constant's name and in the verbatim summary counts that accompany it — not
 * silently truncated. See `PlanningOutlook`'s header for the "no silent caps"
 * framing this restates.
 */
export const EXECUTIVE_OUTLOOK_LIMIT = 5;

const PRESSURE_OUTLOOK_SORT_ORDER: Record<WorkforcePressure['pressure'], number> = {
  CRITICAL_PRESSURE: 0,
  HIGH_PRESSURE: 1,
  MEDIUM_PRESSURE: 2,
  LOW_PRESSURE: 3,
};

/**
 * Selects the `EXECUTIVE_OUTLOOK_LIMIT` highest-pressure pools — excluding
 * `LOW_PRESSURE` entirely (a pool running a capacity surplus or exact balance
 * needs no executive attention; see `classifyWorkforcePressure`'s own
 * "`LOW_PRESSURE` if `capacityGapRatio >= 0`" definition) — ranked most
 * pressing first, ties broken by the SAME "more negative ratio = more
 * pressing" ordering `capacityGapRatio` already encodes.
 */
export function selectTopPressurePools(report: WorkforcePressureReport, limit: number): PlanningOutlookPressureEntry[] {
  return report.pools
    .filter((pool) => pool.pressure !== 'LOW_PRESSURE')
    .sort((a, b) => PRESSURE_OUTLOOK_SORT_ORDER[a.pressure] - PRESSURE_OUTLOOK_SORT_ORDER[b.pressure] || a.capacityGapRatio - b.capacityGapRatio)
    .slice(0, limit)
    .map((pool) => ({
      poolId: pool.poolId,
      poolCode: pool.poolCode,
      poolName: pool.poolName,
      pressure: pool.pressure,
      capacityGapRatio: pool.capacityGapRatio,
    }));
}

/**
 * Selects the `EXECUTIVE_OUTLOOK_LIMIT` highest-`gapReductionPotential`
 * pairings — `BalancingOpportunitiesReport.opportunities` already arrives
 * sorted most-promising-first (see `identifyBalancingOpportunities`'s own
 * documented ordering), so this is a pure narrowing `slice`, not a re-sort;
 * narrowed from each pool's full `ResourcePlanningPoolSummary` to bare
 * identity — see `PlanningOutlookOpportunityEntry`'s header for why.
 */
export function selectTopOpportunities(report: BalancingOpportunitiesReport, limit: number): PlanningOutlookOpportunityEntry[] {
  return report.opportunities.slice(0, limit).map((opportunity: BalancingOpportunity) => ({
    sourcePoolId: opportunity.sourcePool.poolId,
    sourcePoolName: opportunity.sourcePool.poolName,
    destinationPoolId: opportunity.destinationPool.poolId,
    destinationPoolName: opportunity.destinationPool.poolName,
    gapReductionPotential: opportunity.gapReductionPotential,
  }));
}

/** Assembles `PlanningOutlook` — the five verbatim summary counts plus the two bounded, ranked selections above. */
export function computePlanningOutlook(
  summary: ResourcePlanningSummary,
  pressureReport: WorkforcePressureReport,
  opportunitiesReport: BalancingOpportunitiesReport,
): PlanningOutlook {
  return {
    totalShortagePools: summary.totalShortagePools,
    totalSurplusPools: summary.totalSurplusPools,
    totalCriticalPools: summary.totalCriticalPools,
    totalPlanningFocusShortages: summary.totalPlanningFocusShortages,
    totalBalancingOpportunities: summary.totalBalancingOpportunities,
    topPressurePools: selectTopPressurePools(pressureReport, EXECUTIVE_OUTLOOK_LIMIT),
    topOpportunities: selectTopOpportunities(opportunitiesReport, EXECUTIVE_OUTLOOK_LIMIT),
  };
}
