import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Project, ProjectScheduleMetric } from '@prisma/client';
import { CalculatedMetricsService } from '../calculated-metrics/calculated-metrics.service';
import { ProjectService } from '../organization/project/project.service';
import { ResourceGapService } from '../resource-gap/resource-gap.service';
import { ResourceGapSummary } from '../resource-gap/resource-gap.types';
import { ResourcePlanningService } from '../resource-planning/resource-planning.service';
import {
  BalancingOpportunitiesReport,
  PlanningFocusRiskReport,
  ResourcePlanningSummary,
  WorkforcePressureReport,
} from '../resource-planning/resource-planning.types';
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
  EXECUTIVE_REPORT_HIGHLIGHT_LIMIT,
  ExecutiveReportingService,
  computeExecutiveSummaryReport,
  computePortfolioReport,
  computeTransferReport,
  computeTransferTrends,
  selectAgingSummary,
  toPortfolioWorkforceContext,
  toProjectStatusCensus,
  toScheduleStressCensus,
  wrapReport,
} from './executive-reporting.service';

/**
 * ExecutiveReportingService — unit tests
 * =============================================================================
 * Mirrors `ExecutiveIntelligenceService`'s spec shape one composition layer
 * further out: mock all SIX sibling services ENTIRELY (never their
 * repositories, never Prisma — see this service's own header, "compose a
 * sibling SERVICE, never re-derive its logic", generalized to six) and assert
 * on PURE derivations (`to*`/`compute*`/`select*`/`wrapReport`) against
 * hand-built fixtures shaped exactly like each sibling's own already-
 * documented response types.
 *
 * Covers every report the spec names: the Executive Summary Report (all five
 * sections, including the shared portfolio composition), the Workforce
 * Report (the direct four-way bundle), the Transfer Report (pipeline/rate/
 * aging/trends), the Portfolio Report (both censuses, the workforce-pressure
 * context, and the alert carry-through), the export envelope (`wrapReport`),
 * and the `tryGetScheduleMetric` `NotFoundException`-to-`null` adapter.
 * =============================================================================
 */
describe('ExecutiveReportingService', () => {
  let service: ExecutiveReportingService;
  let projectService: { findAll: jest.Mock };
  let calculatedMetricsService: { getScheduleMetric: jest.Mock };
  let resourceGapService: { getSummary: jest.Mock };
  let resourcePlanningService: {
    getSummary: jest.Mock;
    getPressure: jest.Mock;
    getPlanningFocusRisk: jest.Mock;
    getBalancingOpportunities: jest.Mock;
  };
  let transferIntelligenceQueryService: {
    getPipeline: jest.Mock;
    getSummary: jest.Mock;
    getAging: jest.Mock;
    getSourceDestinationAnalytics: jest.Mock;
  };
  let executiveIntelligenceService: { getSummary: jest.Mock; getAlerts: jest.Mock };

  // ===========================================================================
  // Fixture builders — hand-built shapes mirroring each sibling's own,
  // already-documented response types. No `Prisma.Decimal`, no raw rows, no
  // database — this layer never sees any of the three.
  // ===========================================================================

  const ref = (id: string, code: string, name: string) => ({ id, code, name });

  const projectFixture = (id: string, code: string, status: string): Project =>
    ({
      id,
      code,
      name: `Project ${code}`,
      description: null,
      projectValue: null,
      status,
      isActive: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      plannedStartDate: null,
      plannedEndDate: null,
    }) as unknown as Project;

  const scheduleMetricFixture = (
    id: string,
    classification: ProjectScheduleMetric['classification'],
  ): ProjectScheduleMetric =>
    ({
      id: `metric-${id}`,
      projectId: id,
      totalMilestones: 4,
      totalDelayedDays: 2,
      totalOverdueDays: 1,
      scheduleStressScore: null,
      classification,
      calculatedAt: new Date('2026-06-01T00:00:00.000Z'),
      calculatedByUserId: 'user-1',
    }) as unknown as ProjectScheduleMetric;

  const gapSummaryFixture = (overrides: Partial<ResourceGapSummary> = {}): ResourceGapSummary => ({
    totalPools: 4,
    statusCounts: { BALANCED: 1, SHORTAGE: 1, SURPLUS: 1, CRITICAL_SHORTAGE: 1 },
    organization: {
      demand: { requiredEmployees: 100, requiredPlanningFocusEmployees: 40, requiredUtilizationCapacity: 1000 },
      supply: { availableEmployees: 90, availablePlanningFocusEmployees: 35, availableUtilizationCapacity: 900 },
      gap: { headcountGap: -10, planningFocusGap: -5, utilizationCapacityGap: -100 },
      status: 'SHORTAGE',
    },
    ...overrides,
  });

  const planningSummaryFixture = (overrides: Partial<ResourcePlanningSummary> = {}): ResourcePlanningSummary => ({
    totalShortagePools: 2,
    totalSurplusPools: 1,
    totalCriticalPools: 1,
    totalPlanningFocusShortages: 1,
    totalBalancingOpportunities: 1,
    pressureCounts: { LOW_PRESSURE: 1, MEDIUM_PRESSURE: 1, HIGH_PRESSURE: 1, CRITICAL_PRESSURE: 1 },
    ...overrides,
  });

  const pressureReportFixture: WorkforcePressureReport = { pools: [] };
  const planningFocusRiskReportFixture: PlanningFocusRiskReport = { pools: [] };
  const balancingOpportunitiesReportFixture: BalancingOpportunitiesReport = { opportunities: [] };

  const transferSummaryFixture = (overrides: Partial<TransferIntelligenceSummary> = {}): TransferIntelligenceSummary => ({
    totalRequests: 40,
    activeRequests: 10,
    approvedRequests: 25,
    rejectedRequests: 5,
    cancelledRequests: 0,
    approvalRate: 83.3,
    rejectionRate: 16.7,
    averageApprovalTimeDays: 4.2,
    ...overrides,
  });

  const pipelineFixture: TransferPipelineSummary = {
    counts: [
      { status: 'DRAFT', count: 1 },
      { status: 'SUBMITTED', count: 2 },
      { status: 'APPROVED', count: 3 },
      { status: 'REJECTED', count: 1 },
      { status: 'CANCELLED', count: 0 },
    ],
    total: 7,
  };

  const agingFixture = (asOf: Date): TransferAgingAnalysis => ({
    asOf,
    requests: [],
    bucketCounts: { '0-7': 2, '8-15': 1, '16-30': 0, '30+': 0 },
  });

  const poolAggregateFixture = (
    poolId: string,
    poolCode: string,
    poolName: string,
    totalRequests: number,
  ): TransferPoolAggregate => ({
    pool: ref(poolId, poolCode, poolName),
    totalRequests,
    approved: Math.max(totalRequests - 1, 0),
    rejected: 1,
    cancelled: 0,
  });

  const sourceDestinationFixture = (
    bySourcePool: TransferPoolAggregate[],
    byDestinationPool: TransferPoolAggregate[],
  ): TransferSourceDestinationAnalytics => ({ bySourcePool, byDestinationPool });

  const executiveSummaryFixture = (overrides: Partial<ExecutiveSummary> = {}): ExecutiveSummary => ({
    organization: { totalEmployees: 100, totalPools: 4, utilizationPercent: 72.5 },
    transfers: { totalRequests: 40, activeRequests: 10, approvalRate: 83.3, averageApprovalTimeDays: 4.2 },
    resourceGap: { organizationStatus: 'SHORTAGE', statusCounts: { BALANCED: 1, SHORTAGE: 1, SURPLUS: 1, CRITICAL_SHORTAGE: 1 } },
    planning: {
      totalShortagePools: 2,
      totalSurplusPools: 1,
      totalCriticalPools: 1,
      totalPlanningFocusShortages: 1,
      totalBalancingOpportunities: 1,
    },
    ...overrides,
  });

  const alertFixture = (severity: 'CRITICAL' | 'WARNING', title: string): ExecutiveAlert => ({
    domain: 'RESOURCE_GAP',
    severity,
    title,
    description: `${title} description`,
    poolId: 'p1',
    poolCode: 'POOL-1',
    poolName: 'Pool One',
  });

  const alertsReportFixture = (alerts: ExecutiveAlert[]): ExecutiveAlertsReport => ({
    alerts,
    totalCritical: alerts.filter((a) => a.severity === 'CRITICAL').length,
    totalWarning: alerts.filter((a) => a.severity === 'WARNING').length,
  });

  beforeEach(async () => {
    projectService = { findAll: jest.fn() };
    calculatedMetricsService = { getScheduleMetric: jest.fn() };
    resourceGapService = { getSummary: jest.fn() };
    resourcePlanningService = {
      getSummary: jest.fn(),
      getPressure: jest.fn(),
      getPlanningFocusRisk: jest.fn(),
      getBalancingOpportunities: jest.fn(),
    };
    transferIntelligenceQueryService = {
      getPipeline: jest.fn(),
      getSummary: jest.fn(),
      getAging: jest.fn(),
      getSourceDestinationAnalytics: jest.fn(),
    };
    executiveIntelligenceService = { getSummary: jest.fn(), getAlerts: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ExecutiveReportingService,
        { provide: ProjectService, useValue: projectService },
        { provide: CalculatedMetricsService, useValue: calculatedMetricsService },
        { provide: ResourceGapService, useValue: resourceGapService },
        { provide: ResourcePlanningService, useValue: resourcePlanningService },
        { provide: TransferIntelligenceQueryService, useValue: transferIntelligenceQueryService },
        { provide: ExecutiveIntelligenceService, useValue: executiveIntelligenceService },
      ],
    }).compile();

    service = moduleRef.get(ExecutiveReportingService);
  });

  // ===========================================================================
  // wrapReport
  // ===========================================================================

  describe('wrapReport', () => {
    it('wraps a report body in the shared envelope with reportType and an ISO-8601 generatedAt', () => {
      const envelope = wrapReport('WORKFORCE', { hello: 'world' });
      expect(envelope.reportType).toBe('WORKFORCE');
      expect(envelope.report).toEqual({ hello: 'world' });
      expect(() => new Date(envelope.generatedAt).toISOString()).not.toThrow();
      expect(new Date(envelope.generatedAt).toISOString()).toBe(envelope.generatedAt);
    });
  });

  // ===========================================================================
  // toProjectStatusCensus
  // ===========================================================================

  describe('toProjectStatusCensus', () => {
    it('zero-fills every lifecycle status and tallies the persisted status column', () => {
      const projects = [
        projectFixture('p1', 'PRJ-1', 'ACTIVE'),
        projectFixture('p2', 'PRJ-2', 'ACTIVE'),
        projectFixture('p3', 'PRJ-3', 'PLANNED'),
        projectFixture('p4', 'PRJ-4', 'COMPLETED'),
      ];

      const census = toProjectStatusCensus(projects);

      expect(census.totalProjects).toBe(4);
      expect(census.statusCounts).toEqual({
        DRAFT: 0,
        PLANNED: 1,
        ACTIVE: 2,
        ON_HOLD: 0,
        COMPLETED: 1,
        CANCELLED: 0,
      });
    });

    it('returns a fully zero-filled census for an empty project list', () => {
      const census = toProjectStatusCensus([]);
      expect(census.totalProjects).toBe(0);
      expect(census.statusCounts).toEqual({ DRAFT: 0, PLANNED: 0, ACTIVE: 0, ON_HOLD: 0, COMPLETED: 0, CANCELLED: 0 });
    });

    it('throws a documented drift error for a status outside the closed vocabulary', () => {
      const projects = [projectFixture('p1', 'PRJ-1', 'SOMETHING_NEW')];
      expect(() => toProjectStatusCensus(projects)).toThrow(/Unrecognized project lifecycle status 'SOMETHING_NEW'/);
    });
  });

  // ===========================================================================
  // toScheduleStressCensus
  // ===========================================================================

  describe('toScheduleStressCensus', () => {
    it('zero-fills every classification band and tallies persisted classifications', () => {
      const census = toScheduleStressCensus([
        scheduleMetricFixture('p1', 'ON_TRACK'),
        scheduleMetricFixture('p2', 'HIGH_RISK'),
        scheduleMetricFixture('p3', 'HIGH_RISK'),
      ]);

      expect(census.totalProjects).toBe(3);
      expect(census.classificationCounts).toEqual({
        ON_TRACK: 1,
        LOW_RISK: 0,
        MEDIUM_RISK: 0,
        HIGH_RISK: 2,
        NOT_CALCULATED: 0,
      });
    });

    it('counts a missing metric (null) as NOT_CALCULATED', () => {
      const census = toScheduleStressCensus([scheduleMetricFixture('p1', 'ON_TRACK'), null]);
      expect(census.totalProjects).toBe(2);
      expect(census.classificationCounts.NOT_CALCULATED).toBe(1);
      expect(census.classificationCounts.ON_TRACK).toBe(1);
    });

    it('counts a metric whose own classification is persisted as null as NOT_CALCULATED (no milestones to score)', () => {
      const census = toScheduleStressCensus([scheduleMetricFixture('p1', null)]);
      expect(census.totalProjects).toBe(1);
      expect(census.classificationCounts.NOT_CALCULATED).toBe(1);
    });

    it('throws a documented drift error for a classification outside the closed vocabulary', () => {
      const rogue = scheduleMetricFixture('p1', 'OFF_TRACK' as unknown as ProjectScheduleMetric['classification']);
      expect(() => toScheduleStressCensus([rogue])).toThrow(/Unrecognized schedule stress classification 'OFF_TRACK'/);
    });
  });

  // ===========================================================================
  // toPortfolioWorkforceContext
  // ===========================================================================

  describe('toPortfolioWorkforceContext', () => {
    it('selects pressureCounts and totalCriticalPools verbatim from ResourcePlanningSummary', () => {
      const context = toPortfolioWorkforceContext(planningSummaryFixture({ totalCriticalPools: 3 }));
      expect(context).toEqual({
        pressureCounts: { LOW_PRESSURE: 1, MEDIUM_PRESSURE: 1, HIGH_PRESSURE: 1, CRITICAL_PRESSURE: 1 },
        totalCriticalPools: 3,
      });
    });
  });

  // ===========================================================================
  // computePortfolioReport
  // ===========================================================================

  describe('computePortfolioReport', () => {
    it('assembles all four named sections from the composed reads', () => {
      const projects = [projectFixture('p1', 'PRJ-1', 'ACTIVE')];
      const scheduleMetrics = [scheduleMetricFixture('p1', 'LOW_RISK')];
      const planningSummary = planningSummaryFixture({ totalCriticalPools: 2 });
      const alerts = alertsReportFixture([alertFixture('CRITICAL', 'Critical resource shortage')]);

      const report = computePortfolioReport(projects, scheduleMetrics, planningSummary, alerts);

      expect(report.projectCounts.totalProjects).toBe(1);
      expect(report.projectCounts.statusCounts.ACTIVE).toBe(1);
      expect(report.scheduleStressDistribution.classificationCounts.LOW_RISK).toBe(1);
      expect(report.resourcePressureContext).toEqual({
        pressureCounts: { LOW_PRESSURE: 1, MEDIUM_PRESSURE: 1, HIGH_PRESSURE: 1, CRITICAL_PRESSURE: 1 },
        totalCriticalPools: 2,
      });
      expect(report.executiveAlerts).toBe(alerts);
    });
  });

  // ===========================================================================
  // selectAgingSummary / computeTransferTrends / computeTransferReport
  // ===========================================================================

  describe('selectAgingSummary', () => {
    it('narrows to asOf and bucketCounts, dropping the per-request roster', () => {
      const asOf = new Date('2026-06-08T12:00:00.000Z');
      const summary = selectAgingSummary(agingFixture(asOf));
      expect(summary).toEqual({ asOf, bucketCounts: { '0-7': 2, '8-15': 1, '16-30': 0, '30+': 0 } });
      expect(summary).not.toHaveProperty('requests');
    });
  });

  describe('computeTransferTrends', () => {
    it('ranks by totalRequests, bounds the cut at EXECUTIVE_REPORT_HIGHLIGHT_LIMIT, and carries unbounded totals', () => {
      const bySourcePool = [
        poolAggregateFixture('p1', 'POOL-1', 'Pool One', 5),
        poolAggregateFixture('p2', 'POOL-2', 'Pool Two', 50),
        poolAggregateFixture('p3', 'POOL-3', 'Pool Three', 20),
        poolAggregateFixture('p4', 'POOL-4', 'Pool Four', 10),
        poolAggregateFixture('p5', 'POOL-5', 'Pool Five', 30),
        poolAggregateFixture('p6', 'POOL-6', 'Pool Six', 1),
      ];
      const byDestinationPool = [poolAggregateFixture('d1', 'POOL-D1', 'Dest One', 7)];

      const trends = computeTransferTrends(sourceDestinationFixture(bySourcePool, byDestinationPool));

      expect(trends.totalSourcePools).toBe(6);
      expect(trends.totalDestinationPools).toBe(1);
      expect(trends.topSourcePools).toHaveLength(EXECUTIVE_REPORT_HIGHLIGHT_LIMIT);
      expect(trends.topSourcePools.map((e) => e.poolId)).toEqual(['p2', 'p5', 'p3', 'p4', 'p1']);
      expect(trends.topSourcePools[0]).toEqual({
        poolId: 'p2',
        poolCode: 'POOL-2',
        poolName: 'Pool Two',
        totalRequests: 50,
        approved: 49,
        rejected: 1,
        cancelled: 0,
      });
      expect(trends.topDestinationPools).toEqual([
        { poolId: 'd1', poolCode: 'POOL-D1', poolName: 'Dest One', totalRequests: 7, approved: 6, rejected: 1, cancelled: 0 },
      ]);
    });

    it('returns empty bounded lists and zero totals when no pools have transfer activity', () => {
      const trends = computeTransferTrends(sourceDestinationFixture([], []));
      expect(trends).toEqual({ totalSourcePools: 0, totalDestinationPools: 0, topSourcePools: [], topDestinationPools: [] });
    });
  });

  describe('computeTransferReport', () => {
    it('assembles all five named sections, carrying null rates through verbatim', () => {
      const asOf = new Date('2026-06-08T12:00:00.000Z');
      const report = computeTransferReport(
        pipelineFixture,
        transferSummaryFixture({ approvalRate: null, rejectionRate: null }),
        agingFixture(asOf),
        sourceDestinationFixture([poolAggregateFixture('p1', 'POOL-1', 'Pool One', 5)], []),
      );

      expect(report.pipelineCounts).toBe(pipelineFixture);
      expect(report.approvalRate).toBeNull();
      expect(report.rejectionRate).toBeNull();
      expect(report.agingSummary).toEqual({ asOf, bucketCounts: { '0-7': 2, '8-15': 1, '16-30': 0, '30+': 0 } });
      expect(report.transferTrends.totalSourcePools).toBe(1);
    });
  });

  // ===========================================================================
  // computeExecutiveSummaryReport
  // ===========================================================================

  describe('computeExecutiveSummaryReport', () => {
    it('assembles all five named sections — verbatim carries, selections, and shared portfolio censuses', () => {
      const executiveSummary = executiveSummaryFixture();
      const alerts = alertsReportFixture([
        alertFixture('CRITICAL', 'Critical resource shortage'),
        alertFixture('CRITICAL', 'Severe planning-focus risk'),
        alertFixture('WARNING', 'Elevated workforce pressure'),
      ]);
      const projects = [projectFixture('p1', 'PRJ-1', 'ACTIVE'), projectFixture('p2', 'PRJ-2', 'PLANNED')];
      const scheduleMetrics = [scheduleMetricFixture('p1', 'ON_TRACK'), null];

      const report = computeExecutiveSummaryReport(executiveSummary, alerts, projects, scheduleMetrics);

      expect(report.organizationOverview).toBe(executiveSummary.organization);
      expect(report.workforceHealth).toEqual({ resourceGap: executiveSummary.resourceGap, planning: executiveSummary.planning });
      expect(report.transferPerformance).toBe(executiveSummary.transfers);
      expect(report.portfolioHealth.projectCounts.totalProjects).toBe(2);
      expect(report.portfolioHealth.projectCounts.statusCounts).toEqual({ DRAFT: 0, PLANNED: 1, ACTIVE: 1, ON_HOLD: 0, COMPLETED: 0, CANCELLED: 0 });
      expect(report.portfolioHealth.scheduleStressDistribution.classificationCounts).toEqual({
        ON_TRACK: 1,
        LOW_RISK: 0,
        MEDIUM_RISK: 0,
        HIGH_RISK: 0,
        NOT_CALCULATED: 1,
      });
      expect(report.criticalAlerts.totalCritical).toBe(2);
      expect(report.criticalAlerts.totalWarning).toBe(1);
      expect(report.criticalAlerts.topAlerts).toEqual(alerts.alerts.slice(0, EXECUTIVE_REPORT_HIGHLIGHT_LIMIT));
    });

    it('bounds topAlerts at EXECUTIVE_REPORT_HIGHLIGHT_LIMIT without re-sorting (preserves the source engine\'s CRITICAL-first order)', () => {
      const alerts = alertsReportFixture(
        Array.from({ length: EXECUTIVE_REPORT_HIGHLIGHT_LIMIT + 3 }, (_, i) => alertFixture(i < 4 ? 'CRITICAL' : 'WARNING', `Alert ${i}`)),
      );

      const report = computeExecutiveSummaryReport(executiveSummaryFixture(), alerts, [], []);

      expect(report.criticalAlerts.topAlerts).toHaveLength(EXECUTIVE_REPORT_HIGHLIGHT_LIMIT);
      expect(report.criticalAlerts.topAlerts).toEqual(alerts.alerts.slice(0, EXECUTIVE_REPORT_HIGHLIGHT_LIMIT));
      expect(report.criticalAlerts.totalCritical).toBe(4);
      expect(report.criticalAlerts.totalWarning).toBe(4);
    });
  });

  // ===========================================================================
  // Composing service methods — delegate-once-per-dependency assertions
  // ===========================================================================

  describe('getExecutiveSummaryReport', () => {
    it('fetches each composed read once, including the shared portfolio composition, and wraps the result', async () => {
      executiveIntelligenceService.getSummary.mockResolvedValue(executiveSummaryFixture());
      executiveIntelligenceService.getAlerts.mockResolvedValue(alertsReportFixture([]));
      projectService.findAll.mockResolvedValue([projectFixture('p1', 'PRJ-1', 'ACTIVE')]);
      calculatedMetricsService.getScheduleMetric.mockResolvedValue(scheduleMetricFixture('p1', 'ON_TRACK'));

      const envelope = await service.getExecutiveSummaryReport();

      expect(executiveIntelligenceService.getSummary).toHaveBeenCalledTimes(1);
      expect(executiveIntelligenceService.getAlerts).toHaveBeenCalledTimes(1);
      expect(projectService.findAll).toHaveBeenCalledTimes(1);
      expect(projectService.findAll).toHaveBeenCalledWith();
      expect(calculatedMetricsService.getScheduleMetric).toHaveBeenCalledTimes(1);
      expect(envelope.reportType).toBe('EXECUTIVE_SUMMARY');
      expect(envelope.report.portfolioHealth.projectCounts.totalProjects).toBe(1);
    });
  });

  describe('getWorkforceReport', () => {
    it('fetches each of the four planning-engine reads once and bundles them verbatim', async () => {
      const gapSummary = gapSummaryFixture();
      resourceGapService.getSummary.mockResolvedValue(gapSummary);
      resourcePlanningService.getPressure.mockResolvedValue(pressureReportFixture);
      resourcePlanningService.getPlanningFocusRisk.mockResolvedValue(planningFocusRiskReportFixture);
      resourcePlanningService.getBalancingOpportunities.mockResolvedValue(balancingOpportunitiesReportFixture);

      const envelope = await service.getWorkforceReport();

      expect(resourceGapService.getSummary).toHaveBeenCalledTimes(1);
      expect(resourcePlanningService.getPressure).toHaveBeenCalledTimes(1);
      expect(resourcePlanningService.getPlanningFocusRisk).toHaveBeenCalledTimes(1);
      expect(resourcePlanningService.getBalancingOpportunities).toHaveBeenCalledTimes(1);
      expect(envelope.reportType).toBe('WORKFORCE');
      expect(envelope.report).toEqual({
        resourceGapSummary: gapSummary,
        pressureDistribution: pressureReportFixture,
        planningFocusRisks: planningFocusRiskReportFixture,
        balancingOpportunities: balancingOpportunitiesReportFixture,
      });
    });
  });

  describe('getTransferReport', () => {
    it('fetches each of the four transfer-engine reads once and composes the report', async () => {
      const asOf = new Date('2026-06-08T12:00:00.000Z');
      transferIntelligenceQueryService.getPipeline.mockResolvedValue(pipelineFixture);
      transferIntelligenceQueryService.getSummary.mockResolvedValue(transferSummaryFixture());
      transferIntelligenceQueryService.getAging.mockResolvedValue(agingFixture(asOf));
      transferIntelligenceQueryService.getSourceDestinationAnalytics.mockResolvedValue(sourceDestinationFixture([], []));

      const envelope = await service.getTransferReport();

      expect(transferIntelligenceQueryService.getPipeline).toHaveBeenCalledTimes(1);
      expect(transferIntelligenceQueryService.getSummary).toHaveBeenCalledTimes(1);
      expect(transferIntelligenceQueryService.getAging).toHaveBeenCalledTimes(1);
      expect(transferIntelligenceQueryService.getSourceDestinationAnalytics).toHaveBeenCalledTimes(1);
      expect(envelope.reportType).toBe('TRANSFER');
      expect(envelope.report.pipelineCounts).toBe(pipelineFixture);
      expect(envelope.report.approvalRate).toBe(83.3);
    });
  });

  describe('getPortfolioReport', () => {
    it('fetches the portfolio composition, the planning summary, and the alerts feed once each, and composes the report', async () => {
      projectService.findAll.mockResolvedValue([projectFixture('p1', 'PRJ-1', 'ACTIVE'), projectFixture('p2', 'PRJ-2', 'COMPLETED')]);
      calculatedMetricsService.getScheduleMetric
        .mockResolvedValueOnce(scheduleMetricFixture('p1', 'MEDIUM_RISK'))
        .mockRejectedValueOnce(new NotFoundException("Project 'p2' has not had its schedule stress calculated yet"));
      resourcePlanningService.getSummary.mockResolvedValue(planningSummaryFixture({ totalCriticalPools: 2 }));
      executiveIntelligenceService.getAlerts.mockResolvedValue(alertsReportFixture([alertFixture('WARNING', 'Elevated workforce pressure')]));

      const envelope = await service.getPortfolioReport();

      expect(projectService.findAll).toHaveBeenCalledTimes(1);
      expect(calculatedMetricsService.getScheduleMetric).toHaveBeenCalledTimes(2);
      expect(resourcePlanningService.getSummary).toHaveBeenCalledTimes(1);
      expect(executiveIntelligenceService.getAlerts).toHaveBeenCalledTimes(1);
      expect(envelope.reportType).toBe('PORTFOLIO');
      expect(envelope.report.projectCounts.totalProjects).toBe(2);
      expect(envelope.report.scheduleStressDistribution.classificationCounts).toEqual({
        ON_TRACK: 0,
        LOW_RISK: 0,
        MEDIUM_RISK: 1,
        HIGH_RISK: 0,
        NOT_CALCULATED: 1,
      });
      expect(envelope.report.resourcePressureContext.totalCriticalPools).toBe(2);
      expect(envelope.report.executiveAlerts.totalWarning).toBe(1);
    });
  });

  // ===========================================================================
  // tryGetScheduleMetric (exercised indirectly via getPortfolioComposition,
  // through getPortfolioReport / getExecutiveSummaryReport)
  // ===========================================================================

  describe('tryGetScheduleMetric (via the composing reports)', () => {
    it('converts a NotFoundException into null (project not yet calculated)', async () => {
      projectService.findAll.mockResolvedValue([projectFixture('p1', 'PRJ-1', 'ACTIVE')]);
      calculatedMetricsService.getScheduleMetric.mockRejectedValue(new NotFoundException("Project 'p1' has not had its schedule stress calculated yet"));
      resourcePlanningService.getSummary.mockResolvedValue(planningSummaryFixture());
      executiveIntelligenceService.getAlerts.mockResolvedValue(alertsReportFixture([]));

      const envelope = await service.getPortfolioReport();

      expect(envelope.report.scheduleStressDistribution.classificationCounts.NOT_CALCULATED).toBe(1);
    });

    it('rethrows any error type other than NotFoundException', async () => {
      projectService.findAll.mockResolvedValue([projectFixture('p1', 'PRJ-1', 'ACTIVE')]);
      const boom = new Error('database unavailable');
      calculatedMetricsService.getScheduleMetric.mockRejectedValue(boom);
      resourcePlanningService.getSummary.mockResolvedValue(planningSummaryFixture());
      executiveIntelligenceService.getAlerts.mockResolvedValue(alertsReportFixture([]));

      await expect(service.getPortfolioReport()).rejects.toBe(boom);
    });
  });
});
