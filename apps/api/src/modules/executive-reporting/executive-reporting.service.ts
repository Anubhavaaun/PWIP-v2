import { Injectable, NotFoundException } from '@nestjs/common';
import { Project, ProjectScheduleMetric } from '@prisma/client';
import { CalculatedMetricsService } from '../calculated-metrics/calculated-metrics.service';
import { ProjectService } from '../organization/project/project.service';
import { ResourceGapService } from '../resource-gap/resource-gap.service';
import { ResourcePlanningService } from '../resource-planning/resource-planning.service';
import { ResourcePlanningSummary } from '../resource-planning/resource-planning.types';
import { TransferIntelligenceQueryService } from '../transfer-intelligence-query/transfer-intelligence-query.service';
import {
  TransferAgingAnalysis,
  TransferIntelligenceSummary,
  TransferPipelineSummary,
  TransferPoolAggregate,
  TransferSourceDestinationAnalytics,
} from '../transfer-intelligence-query/transfer-intelligence-query.types';
import { ExecutiveIntelligenceService } from '../executive-intelligence/executive-intelligence.service';
import { ExecutiveAlert, ExecutiveAlertsReport, ExecutiveSummary } from '../executive-intelligence/executive-intelligence.types';
import {
  ExecutiveReportEnvelope,
  ExecutiveReportType,
  ExecutiveSummaryReport,
  PortfolioProjectCensus,
  PortfolioReport,
  PortfolioWorkforceContext,
  ProjectLifecycleStatus,
  PROJECT_LIFECYCLE_STATUSES,
  ScheduleStressCensus,
  ScheduleStressClassification,
  SCHEDULE_STRESS_CLASSIFICATIONS,
  TransferAgingSummary,
  TransferFlowEntry,
  TransferReport,
  TransferTrends,
  WorkforceReport,
} from './executive-reporting.types';

/**
 * ExecutiveReportingService
 * =============================================================================
 * The Phase 5.2 "Executive Reporting & Export Center" engine — a SECOND-ORDER
 * composing façade that converts Executive Intelligence's (Phase 5.1's) own
 * already-computed outputs, plus three of its underlying source engines' raw
 * reads, into four reusable, "export-ready" management reports: Executive
 * Summary, Workforce, Transfer, and Portfolio.
 *
 * === Why composition, not a new analytics engine — restated one more
 * composition hop further than `ExecutiveIntelligenceService`'s own posture ===
 * Every figure surfaced below was ALREADY computed — and already exhaustively
 * documented — by one of SIX injected services: `ExecutiveIntelligenceService`
 * (`getSummary`/`getAlerts` — themselves a composition over four engines),
 * `ResourceGapService` (`getSummary`), `ResourcePlanningService` (`getSummary`/
 * `getPressure`/`getPlanningFocusRisk`/`getBalancingOpportunities`),
 * `TransferIntelligenceQueryService` (`getPipeline`/`getSummary`/`getAging`/
 * `getSourceDestinationAnalytics`), `CalculatedMetricsService`
 * (`getScheduleMetric` — already-persisted, already-classified per-project
 * schedule stress), and `ProjectService` (`findAll` — already-persisted
 * project master rows). This service queries NOTHING via `PrismaService`
 * directly and owns no repository — see `ExecutiveReportingModule`'s header
 * for the structural proof. It SELECTS, RENAMES-FOR-AN-AUDIENCE, BOUNDS, and
 * — in exactly two well-contained cases (the portfolio's project-status and
 * schedule-stress censuses) — TALLIES rows that are already fetched and
 * already classified. Tallying already-classified rows is composition, not
 * derivation, in the SAME sense `ExecutiveAlertsReport.totalCritical`/
 * `totalWarning` are: counting things a sibling engine already named, never
 * inventing what to call them.
 *
 * === The `tryGetScheduleMetric` design — `getScheduleMetric` THROWS, it does
 * not return `null`, for a project with no calculated schedule stress yet ===
 * `CalculatedMetricsService.getScheduleMetric(projectId): Promise<Project
 * ScheduleMetric>` is typed NON-nullable and, true to that signature, throws
 * `NotFoundException` — not "returns `null`" — when no metric has been
 * calculated for a project (see that service's own `getScheduleMetric`,
 * lines ~226-235: `assertProjectExists` then a repository lookup that, on
 * `null`, raises `NotFoundException("Project '${id}' has not had its
 * schedule stress calculated yet")`). A portfolio census, unlike a
 * single-project detail read, must survive encountering MANY projects, some
 * calculated and some not — naively `Promise.all`-ing every `getScheduleMetric`
 * call would crash the entire report on the first uncalculated project.
 * `tryGetScheduleMetric` is the narrow, honest adapter: it catches
 * SPECIFICALLY `NotFoundException` (imported from `@nestjs/common`, the exact
 * class `getScheduleMetric` throws) and maps it to `null` — which
 * `toScheduleStressCensus` then classifies as the new `NOT_CALCULATED`
 * vocabulary value (see that type's header for why "not yet assessed" is a
 * real census state, not an error to hide) — and RETHROWS any other error
 * type unchanged, so a genuine failure (a bad `projectId`, a database error)
 * still surfaces as one. This is the one new seam this layer adds; it adapts
 * an exception-shaped "not found" into a value-shaped "not yet calculated"
 * WITHOUT touching `CalculatedMetricsRepository`'s deliberately narrow
 * two-method surface (that repository's own header documents "only two
 * operations exist, by design… unlike every Phase 1.2/2.x sibling
 * repository" — a constraint this layer respects rather than overrides).
 *
 * === Two scoping decisions, made explicit (mirroring `PlanningOutlook`'s
 * own "presentation bound, not a missing business rule" framing) ===
 *   1. "Resource pressure impact" (Portfolio Report) → rendered as ORG-WIDE
 *      WORKFORCE-PRESSURE CONTEXT (`PortfolioWorkforceContext`), not a
 *      derived per-project impact score — see that type's header for the
 *      confirmed absence of any project↔pool↔pressure join anywhere in this
 *      codebase, and why inventing one here would be exactly the
 *      "re-deriving a figure no engine has computed" this whole phase exists
 *      to avoid.
 *   2. "Transfer trends" (Transfer Report) → mapped onto
 *      `TransferSourceDestinationAnalytics` (source/destination pool flow,
 *      ranked by volume) — see `TransferTrends`'s header for the confirmed
 *      absence of any calendar-period/monthly aggregation anywhere in this
 *      codebase, and why this is the one dataset that genuinely answers
 *      "where is movement trending" without inventing a new aggregation.
 *
 * === The export envelope — see `executive-reporting.types.ts`'s header ===
 * Every `getXReport` wraps its assembled report in `wrapReport`, stamping
 * `reportType` + `generatedAt` (an ISO-8601 timestamp captured at composition
 * time — `new Date().toISOString()`). That envelope alone is this phase's
 * entire "design for PDF/Excel without changing contracts" accommodation —
 * see the envelope type's own header for the full reasoning.
 * =============================================================================
 */
@Injectable()
export class ExecutiveReportingService {
  constructor(
    private readonly projectService: ProjectService,
    private readonly calculatedMetricsService: CalculatedMetricsService,
    private readonly resourceGapService: ResourceGapService,
    private readonly resourcePlanningService: ResourcePlanningService,
    private readonly transferIntelligenceQueryService: TransferIntelligenceQueryService,
    private readonly executiveIntelligenceService: ExecutiveIntelligenceService,
  ) {}

  /**
   * `GET /executive-reporting/executive-summary` — the spec's front-door
   * management bundle. Composes `ExecutiveIntelligenceService.getSummary`/
   * `getAlerts` (the organization/workforce/transfer headlines and the alert
   * feed — every figure carried verbatim or selected-and-bounded, never
   * recomputed) alongside this layer's own portfolio composition (the SAME
   * project list + per-project schedule metrics `getPortfolioReport` uses —
   * see `getPortfolioComposition` for why the two reports share this read).
   */
  async getExecutiveSummaryReport(): Promise<ExecutiveReportEnvelope<ExecutiveSummaryReport>> {
    const [executiveSummary, alerts, { projects, scheduleMetrics }] = await Promise.all([
      this.executiveIntelligenceService.getSummary(),
      this.executiveIntelligenceService.getAlerts(),
      this.getPortfolioComposition(),
    ]);
    return wrapReport(
      'EXECUTIVE_SUMMARY',
      computeExecutiveSummaryReport(executiveSummary, alerts, projects, scheduleMetrics),
    );
  }

  /**
   * `GET /executive-reporting/workforce` — a direct, four-way bundle of
   * already-built planning-engine reads, each carried through in full (see
   * `WorkforceReport`'s header for why this is the most direct "report = a
   * named bundle of existing reads" shape in this whole phase — there is
   * nothing here to derive, narrow, or bound).
   */
  async getWorkforceReport(): Promise<ExecutiveReportEnvelope<WorkforceReport>> {
    const [resourceGapSummary, pressureDistribution, planningFocusRisks, balancingOpportunities] = await Promise.all([
      this.resourceGapService.getSummary(),
      this.resourcePlanningService.getPressure(),
      this.resourcePlanningService.getPlanningFocusRisk(),
      this.resourcePlanningService.getBalancingOpportunities(),
    ]);
    return wrapReport('WORKFORCE', { resourceGapSummary, pressureDistribution, planningFocusRisks, balancingOpportunities });
  }

  /**
   * `GET /executive-reporting/transfers` — composes all four
   * `TransferIntelligenceQueryService` reads this report's five named
   * sections require: pipeline counts, approval/rejection rate (selected from
   * `getSummary`), an aging summary (a narrow selection from `getAging`), and
   * transfer trends (`computeTransferTrends` over `getSourceDestination
   * Analytics` — see that function's header for the bounded, ranked cut).
   */
  async getTransferReport(): Promise<ExecutiveReportEnvelope<TransferReport>> {
    const [pipeline, summary, aging, sourceDestination] = await Promise.all([
      this.transferIntelligenceQueryService.getPipeline(),
      this.transferIntelligenceQueryService.getSummary(),
      this.transferIntelligenceQueryService.getAging(),
      this.transferIntelligenceQueryService.getSourceDestinationAnalytics(),
    ]);
    return wrapReport('TRANSFER', computeTransferReport(pipeline, summary, aging, sourceDestination));
  }

  /**
   * `GET /executive-reporting/portfolio` — composes this layer's own
   * portfolio reads (project list + per-project schedule metrics, see
   * `getPortfolioComposition`) with `ResourcePlanningService.getSummary`
   * (the workforce-pressure CONTEXT — see `PortfolioWorkforceContext`'s
   * header for why this is context, not a derived impact score) and
   * `ExecutiveIntelligenceService.getAlerts` (carried verbatim — see
   * `PortfolioReport`'s header for why narrowing it would require a join
   * that does not exist).
   */
  async getPortfolioReport(): Promise<ExecutiveReportEnvelope<PortfolioReport>> {
    const [{ projects, scheduleMetrics }, planningSummary, alerts] = await Promise.all([
      this.getPortfolioComposition(),
      this.resourcePlanningService.getSummary(),
      this.executiveIntelligenceService.getAlerts(),
    ]);
    return wrapReport('PORTFOLIO', computePortfolioReport(projects, scheduleMetrics, planningSummary, alerts));
  }

  /**
   * Shared portfolio composition read — fetches the active project master
   * list (`ProjectService.findAll()`, the conventional "active master
   * records" default every other read layer uses) AND, for each project, its
   * already-persisted schedule-stress classification (or `null` if none has
   * been calculated yet — see `tryGetScheduleMetric`). Both
   * `getExecutiveSummaryReport` and `getPortfolioReport` need the SAME two
   * censuses (`toProjectStatusCensus`/`toScheduleStressCensus` over the SAME
   * row set) — sharing this read keeps that composition DRY and guarantees
   * the two reports' portfolio figures can never silently disagree.
   */
  private async getPortfolioComposition(): Promise<{
    projects: Project[];
    scheduleMetrics: ReadonlyArray<ProjectScheduleMetric | null>;
  }> {
    const projects = await this.projectService.findAll();
    const scheduleMetrics = await Promise.all(projects.map((project) => this.tryGetScheduleMetric(project.id)));
    return { projects, scheduleMetrics };
  }

  /**
   * Adapts `CalculatedMetricsService.getScheduleMetric`'s exception-shaped
   * "not found" into a value-shaped "not yet calculated" — see this
   * service's header for the full rationale (`getScheduleMetric` THROWS
   * `NotFoundException`, it does not return `null`). Catches SPECIFICALLY
   * `NotFoundException` and maps it to `null`; rethrows every other error
   * type unchanged, so a genuine failure still surfaces as one.
   */
  private async tryGetScheduleMetric(projectId: string): Promise<ProjectScheduleMetric | null> {
    try {
      return await this.calculatedMetricsService.getScheduleMetric(projectId);
    } catch (error) {
      if (error instanceof NotFoundException) {
        return null;
      }
      throw error;
    }
  }
}

/** The presentation bound for every "top N" cut this layer renders (`topAlerts`, `topSourcePools`, `topDestinationPools`) — a NEW, deliberately separate constant from Phase 5.1's `EXECUTIVE_OUTLOOK_LIMIT` (different domain, different meaning; reusing it would imply a coupling that does not exist). Always paired with an unbounded total carried alongside — the same "no silent caps" posture `EXECUTIVE_OUTLOOK_LIMIT` documents. */
export const EXECUTIVE_REPORT_HIGHLIGHT_LIMIT = 5;

/** Wraps an assembled report body in the shared export envelope — `reportType` names the template, `generatedAt` (`new Date().toISOString()`) timestamps the render. See `ExecutiveReportEnvelope`'s header for why this one wrapper is this phase's entire "design for PDF/Excel without changing contracts" accommodation. */
export function wrapReport<TReport>(reportType: ExecutiveReportType, report: TReport): ExecutiveReportEnvelope<TReport> {
  return { reportType, generatedAt: new Date().toISOString(), report };
}

/**
 * The spec's "Project counts" — a zero-filled census over the closed
 * `PROJECT_LIFECYCLE_STATUSES` vocabulary, tallying each project's own
 * ALREADY-PERSISTED `status` column. Throws — loudly, with a documented
 * message — if a status outside that closed vocabulary appears: the SAME
 * "Cross-engine drift" non-defensive guard `computeOrganizationHealthSnapshot`
 * establishes (a missing match here would mean `WorkflowService.
 * WORKFLOW_DEFINITIONS`'s `'Project'` transition graph and this census's
 * restated vocabulary have drifted apart — a genuine bug to surface, not an
 * absence to swallow).
 */
export function toProjectStatusCensus(projects: Project[]): PortfolioProjectCensus {
  const statusCounts = PROJECT_LIFECYCLE_STATUSES.reduce(
    (acc, status) => ({ ...acc, [status]: 0 }),
    {} as Record<ProjectLifecycleStatus, number>,
  );
  for (const project of projects) {
    const status = project.status as ProjectLifecycleStatus;
    if (!(status in statusCounts)) {
      throw new Error(
        `Unrecognized project lifecycle status '${project.status}' on project ${project.code} — the closed PROJECT_LIFECYCLE_STATUSES vocabulary may be out of date with WorkflowService's WORKFLOW_DEFINITIONS`,
      );
    }
    statusCounts[status] += 1;
  }
  return { totalProjects: projects.length, statusCounts };
}

/**
 * The spec's "Schedule stress distribution" — a zero-filled census over the
 * closed `SCHEDULE_STRESS_CLASSIFICATIONS` vocabulary (the four bands
 * `computeScheduleStress` already assigns, plus this layer's own
 * `NOT_CALCULATED` for the `null` entries `tryGetScheduleMetric` produces).
 * Throws — the SAME documented "Cross-engine drift" guard
 * `toProjectStatusCensus` applies — if a classification outside that closed
 * vocabulary appears.
 */
export function toScheduleStressCensus(scheduleMetrics: ReadonlyArray<ProjectScheduleMetric | null>): ScheduleStressCensus {
  const classificationCounts = SCHEDULE_STRESS_CLASSIFICATIONS.reduce(
    (acc, classification) => ({ ...acc, [classification]: 0 }),
    {} as Record<ScheduleStressClassification, number>,
  );
  for (const metric of scheduleMetrics) {
    // `metric === null` → no `ProjectScheduleMetric` row exists at all (never
    // calculated — `getScheduleMetric` threw `NotFoundException`, caught by
    // `tryGetScheduleMetric`). `metric.classification === null` → a row DOES
    // exist but `computeScheduleStress` itself returned `classification: null`
    // (the project has zero non-cancelled milestones to score — see that
    // function's own header, "no milestones, nothing to measure"). Both are
    // honestly the SAME observable state from a portfolio census's vantage
    // point — "this project carries no schedule-stress verdict to report" —
    // so both fold into the one new `NOT_CALCULATED` value this layer adds;
    // distinguishing "never run" from "run, nothing to score" would be a
    // distinction `ScheduleStressClassification`'s closed vocabulary does not
    // make either, and inventing a sixth value here to draw it would be new
    // derivation, not composition.
    const classification = (metric?.classification ?? 'NOT_CALCULATED') as ScheduleStressClassification;
    if (!(classification in classificationCounts)) {
      throw new Error(
        `Unrecognized schedule stress classification '${metric?.classification}' — the closed SCHEDULE_STRESS_CLASSIFICATIONS vocabulary may be out of date with computeScheduleStress's own classification bands`,
      );
    }
    classificationCounts[classification] += 1;
  }
  return { totalProjects: scheduleMetrics.length, classificationCounts };
}

/** Selects the two `ResourcePlanningSummary` fields that make up "the workforce-pressure backdrop the portfolio is currently delivering against" — see `PortfolioWorkforceContext`'s header for why this is context, not a derived per-project impact score. */
export function toPortfolioWorkforceContext(planningSummary: ResourcePlanningSummary): PortfolioWorkforceContext {
  return { pressureCounts: planningSummary.pressureCounts, totalCriticalPools: planningSummary.totalCriticalPools };
}

/** Assembles the Portfolio Report's four named sections — two censuses over the shared portfolio composition, the workforce-pressure context, and the verbatim alert feed. See `PortfolioReport`'s header for why each shape is exactly this. */
export function computePortfolioReport(
  projects: Project[],
  scheduleMetrics: ReadonlyArray<ProjectScheduleMetric | null>,
  planningSummary: ResourcePlanningSummary,
  alerts: ExecutiveAlertsReport,
): PortfolioReport {
  return {
    projectCounts: toProjectStatusCensus(projects),
    scheduleStressDistribution: toScheduleStressCensus(scheduleMetrics),
    resourcePressureContext: toPortfolioWorkforceContext(planningSummary),
    executiveAlerts: alerts,
  };
}

/** Narrows `TransferAgingAnalysis` to the spec's "aging summary" — `asOf` plus the zero-filled bucket census, without the full per-request roster `TransferAgingPage` carries. See `TransferAgingSummary`'s header for the "headline here, full breakdown one click away" framing this restates. */
export function selectAgingSummary(aging: TransferAgingAnalysis): TransferAgingSummary {
  return { asOf: aging.asOf, bucketCounts: aging.bucketCounts };
}

/** Flattens one `TransferPoolAggregate`'s nested `pool` ref into the flat `TransferFlowEntry` row shape — the same flattening `OrganizationHealthPool`/`PlanningOutlookPressureEntry` apply to their own pool refs. */
function toFlowEntry(aggregate: TransferPoolAggregate): TransferFlowEntry {
  return {
    poolId: aggregate.pool.id,
    poolCode: aggregate.pool.code,
    poolName: aggregate.pool.name,
    totalRequests: aggregate.totalRequests,
    approved: aggregate.approved,
    rejected: aggregate.rejected,
    cancelled: aggregate.cancelled,
  };
}

/** Ranks pool aggregates by `totalRequests` (highest activity first — "trending" read as "where movement concentrates") and bounds the cut at `EXECUTIVE_REPORT_HIGHLIGHT_LIMIT`, mapping each survivor through `toFlowEntry`. The unbounded count is carried alongside by `computeTransferTrends` — see `TransferTrends`'s header for the "no silent caps" pairing. */
function selectTopFlowEntries(aggregates: TransferPoolAggregate[]): TransferFlowEntry[] {
  return [...aggregates]
    .sort((a, b) => b.totalRequests - a.totalRequests)
    .slice(0, EXECUTIVE_REPORT_HIGHLIGHT_LIMIT)
    .map(toFlowEntry);
}

/** Maps `TransferSourceDestinationAnalytics` (the one pre-computed dataset that genuinely answers "where is movement trending" — see `TransferTrends`'s header) onto the spec's "Transfer trends" section: unbounded totals plus a ranked, bounded cut for both source and destination pools. */
export function computeTransferTrends(analytics: TransferSourceDestinationAnalytics): TransferTrends {
  return {
    totalSourcePools: analytics.bySourcePool.length,
    totalDestinationPools: analytics.byDestinationPool.length,
    topSourcePools: selectTopFlowEntries(analytics.bySourcePool),
    topDestinationPools: selectTopFlowEntries(analytics.byDestinationPool),
  };
}

/** Assembles the Transfer Report's five named sections — pipeline counts and outcome rates carried/selected verbatim from `TransferIntelligenceQueryService`'s own already-computed reads, plus the narrowed aging summary and the trends mapping documented above. */
export function computeTransferReport(
  pipeline: TransferPipelineSummary,
  summary: TransferIntelligenceSummary,
  aging: TransferAgingAnalysis,
  sourceDestination: TransferSourceDestinationAnalytics,
): TransferReport {
  return {
    pipelineCounts: pipeline,
    approvalRate: summary.approvalRate,
    rejectionRate: summary.rejectionRate,
    agingSummary: selectAgingSummary(aging),
    transferTrends: computeTransferTrends(sourceDestination),
  };
}

/** Selects the highest-priority alerts for the Executive Summary's headline cut. `alerts.alerts` is already `CRITICAL`-first sorted by `ExecutiveIntelligenceService`'s own `computeAlertsReport` — slicing here preserves that order without re-sorting (re-sorting would risk silently diverging from the source engine's own tie-breaking, the precise "two copies that can drift" anti-pattern this whole layer exists to avoid). */
function selectTopAlerts(alerts: ExecutiveAlertsReport): ExecutiveAlert[] {
  return alerts.alerts.slice(0, EXECUTIVE_REPORT_HIGHLIGHT_LIMIT);
}

/** Assembles the Executive Summary Report's five named sections — each a verbatim carry, a selection, or (for the two portfolio censuses) a shared tally over the same composition `getPortfolioReport` uses. See `ExecutiveSummaryReport`'s header for why this is, structurally, `ExecutiveSummary` one more composition layer out. */
export function computeExecutiveSummaryReport(
  executiveSummary: ExecutiveSummary,
  alerts: ExecutiveAlertsReport,
  projects: Project[],
  scheduleMetrics: ReadonlyArray<ProjectScheduleMetric | null>,
): ExecutiveSummaryReport {
  return {
    organizationOverview: executiveSummary.organization,
    portfolioHealth: {
      projectCounts: toProjectStatusCensus(projects),
      scheduleStressDistribution: toScheduleStressCensus(scheduleMetrics),
    },
    workforceHealth: { resourceGap: executiveSummary.resourceGap, planning: executiveSummary.planning },
    transferPerformance: executiveSummary.transfers,
    criticalAlerts: {
      totalCritical: alerts.totalCritical,
      totalWarning: alerts.totalWarning,
      topAlerts: selectTopAlerts(alerts),
    },
  };
}
