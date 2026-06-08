import { Test } from '@nestjs/testing';
import { OrganizationQueryService } from '../organization-query/organization-query.service';
import { PoolCapacitySummary, UtilizationSummary } from '../organization-query/organization-query.types';
import { TransferIntelligenceQueryService } from '../transfer-intelligence-query/transfer-intelligence-query.service';
import { TransferIntelligenceSummary } from '../transfer-intelligence-query/transfer-intelligence-query.types';
import { ResourceGapService } from '../resource-gap/resource-gap.service';
import { PoolResourceGap, ResourceGapStatus, ResourceGapSummary } from '../resource-gap/resource-gap.types';
import { ResourcePlanningService } from '../resource-planning/resource-planning.service';
import {
  BalancingOpportunitiesReport,
  BalancingOpportunity,
  PlanningFocusRisk,
  PlanningFocusRiskLevel,
  ResourcePlanningSummary,
  WorkforcePressure,
  WorkforcePressureLevel,
  WorkforcePressureReport,
} from '../resource-planning/resource-planning.types';
import {
  EXECUTIVE_OUTLOOK_LIMIT,
  ExecutiveIntelligenceService,
  computeAlertsReport,
  computeExecutiveSummary,
  computeOrganizationHealthSnapshot,
  computePlanningOutlook,
  selectTopOpportunities,
  selectTopPressurePools,
  toExecutiveOrganizationSnapshot,
  toExecutivePlanningSnapshot,
  toExecutiveResourceGapSnapshot,
  toExecutiveTransferSnapshot,
} from './executive-intelligence.service';

/**
 * ExecutiveIntelligenceService — unit tests
 * =============================================================================
 * Mirrors `ResourcePlanningService`/`ProjectIntelligenceQueryService`'s spec
 * shape one composition layer further out: mock all FOUR sibling services
 * ENTIRELY (never their repositories, never Prisma — see this service's own
 * header, "compose a sibling SERVICE, never re-derive its logic", generalized
 * to four) and assert on PURE derivations (`to*`/`compute*`/`select*`)
 * against hand-built fixtures shaped exactly like each sibling's own
 * already-documented response types.
 *
 * Covers every view the spec names: the cross-domain Executive Summary (all
 * four snapshot selections), the Executive Alerts feed (all four alert rules,
 * their severity/title mapping, the deliberate `CRITICAL_PRESSURE` exclusion,
 * sort order, and zero-filled census), the Organization Health Snapshot (the
 * three-way per-pool join and its cross-engine-drift guard), the Planning
 * Outlook (the `EXECUTIVE_OUTLOOK_LIMIT` bound, ranking, and verbatim summary
 * counts), and all four composing `GET /executive-intelligence/*` service
 * methods.
 * =============================================================================
 */
describe('ExecutiveIntelligenceService', () => {
  let service: ExecutiveIntelligenceService;
  let organizationQueryService: { getUtilizationSummary: jest.Mock; getPoolCapacitySummary: jest.Mock };
  let transferIntelligenceQueryService: { getSummary: jest.Mock };
  let resourceGapService: { getSummary: jest.Mock; getPools: jest.Mock };
  let resourcePlanningService: {
    getSummary: jest.Mock;
    getPressure: jest.Mock;
    getPlanningFocusRisk: jest.Mock;
    getBalancingOpportunities: jest.Mock;
  };

  // ===========================================================================
  // Fixture builders — hand-built shapes mirroring each sibling's own,
  // already-documented response types. No `Prisma.Decimal`, no raw rows, no
  // database — this layer never sees any of the three.
  // ===========================================================================

  const ref = (id: string, code: string, name: string) => ({ id, code, name });

  const utilizationFixture = (overrides: Partial<UtilizationSummary['organization']> = {}): UtilizationSummary => ({
    organization: {
      level: 'ORGANIZATION',
      id: null,
      code: null,
      name: 'Organization',
      employeeCount: 100,
      allocatedCount: 80,
      availableCount: 20,
      utilizationPercent: 72.5,
      ...overrides,
    },
    sbgs: [],
    zics: [],
    employeePools: [],
  });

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

  const poolGapFixture = (
    poolId: string,
    poolCode: string,
    poolName: string,
    status: ResourceGapStatus,
    utilizationCapacityGap = 0,
  ): PoolResourceGap => ({
    poolId,
    poolCode,
    poolName,
    zic: ref(`zic-${poolId}`, `ZIC-${poolCode}`, `${poolName} ZIC`),
    isSharedPool: false,
    demand: { requiredEmployees: 10, requiredPlanningFocusEmployees: 4, requiredUtilizationCapacity: 100 },
    supply: { availableEmployees: 10, availablePlanningFocusEmployees: 4, availableUtilizationCapacity: 100 + utilizationCapacityGap },
    gap: { headcountGap: 0, planningFocusGap: 0, utilizationCapacityGap },
    status,
  });

  const capacitySummaryFixture = (poolId: string, poolCode: string, poolName: string, averageUtilizationPercent: number): PoolCapacitySummary => ({
    poolId,
    poolCode,
    poolName,
    zic: ref(`zic-${poolId}`, `ZIC-${poolCode}`, `${poolName} ZIC`),
    totalEmployees: 12,
    activeEmployees: 10,
    allocatedEmployees: 8,
    availableEmployees: 2,
    averageUtilizationPercent,
    isSharedPool: false,
  });

  const pressureFixture = (poolId: string, poolCode: string, poolName: string, pressure: WorkforcePressureLevel, capacityGapRatio = 0): WorkforcePressure => ({
    poolId,
    poolCode,
    poolName,
    zic: ref(`zic-${poolId}`, `ZIC-${poolCode}`, `${poolName} ZIC`),
    isSharedPool: false,
    resourceGapStatus: 'BALANCED',
    capacityGapRatio,
    pressure,
  });

  const riskFixture = (poolId: string, poolCode: string, poolName: string, riskClassification: PlanningFocusRiskLevel, shortageSeverity = 0): PlanningFocusRisk => ({
    poolId,
    poolCode,
    poolName,
    zic: ref(`zic-${poolId}`, `ZIC-${poolCode}`, `${poolName} ZIC`),
    isSharedPool: false,
    requiredPlanningFocusEmployees: 10,
    availablePlanningFocusEmployees: 10 - Math.round(shortageSeverity * 10),
    planningFocusShortfall: Math.round(shortageSeverity * 10),
    shortageSeverity,
    riskClassification,
  });

  const poolSummaryRef = (poolId: string, poolCode: string, poolName: string, utilizationCapacityGap: number) => ({
    poolId,
    poolCode,
    poolName,
    zic: ref(`zic-${poolId}`, `ZIC-${poolCode}`, `${poolName} ZIC`),
    isSharedPool: false,
    utilizationCapacityGap,
  });

  const opportunityFixture = (
    sourceId: string,
    sourceName: string,
    destId: string,
    destName: string,
    gapReductionPotential: number,
  ): BalancingOpportunity => ({
    sourcePool: poolSummaryRef(sourceId, `POOL-${sourceId}`, sourceName, 50),
    destinationPool: poolSummaryRef(destId, `POOL-${destId}`, destName, -50),
    gapReductionPotential,
  });

  beforeEach(async () => {
    organizationQueryService = { getUtilizationSummary: jest.fn(), getPoolCapacitySummary: jest.fn() };
    transferIntelligenceQueryService = { getSummary: jest.fn() };
    resourceGapService = { getSummary: jest.fn(), getPools: jest.fn() };
    resourcePlanningService = {
      getSummary: jest.fn(),
      getPressure: jest.fn(),
      getPlanningFocusRisk: jest.fn(),
      getBalancingOpportunities: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ExecutiveIntelligenceService,
        { provide: OrganizationQueryService, useValue: organizationQueryService },
        { provide: TransferIntelligenceQueryService, useValue: transferIntelligenceQueryService },
        { provide: ResourceGapService, useValue: resourceGapService },
        { provide: ResourcePlanningService, useValue: resourcePlanningService },
      ],
    }).compile();

    service = moduleRef.get(ExecutiveIntelligenceService);
  });

  // ===========================================================================
  // toExecutive*Snapshot — verbatim selection
  // ===========================================================================

  describe('toExecutiveOrganizationSnapshot', () => {
    it('selects employeeCount/utilizationPercent from UtilizationSummary.organization and totalPools from ResourceGapSummary', () => {
      const snapshot = toExecutiveOrganizationSnapshot(utilizationFixture({ employeeCount: 250, utilizationPercent: 61.4 }), gapSummaryFixture({ totalPools: 9 }));
      expect(snapshot).toEqual({ totalEmployees: 250, totalPools: 9, utilizationPercent: 61.4 });
    });
  });

  describe('toExecutiveTransferSnapshot', () => {
    it('selects all four fields verbatim, including null carry-through', () => {
      expect(toExecutiveTransferSnapshot(transferSummaryFixture())).toEqual({
        totalRequests: 40,
        activeRequests: 10,
        approvalRate: 83.3,
        averageApprovalTimeDays: 4.2,
      });
      expect(toExecutiveTransferSnapshot(transferSummaryFixture({ approvalRate: null, averageApprovalTimeDays: null }))).toEqual(
        expect.objectContaining({ approvalRate: null, averageApprovalTimeDays: null }),
      );
    });
  });

  describe('toExecutiveResourceGapSnapshot', () => {
    it('selects organizationStatus and statusCounts verbatim', () => {
      const summary = gapSummaryFixture();
      expect(toExecutiveResourceGapSnapshot(summary)).toEqual({
        organizationStatus: 'SHORTAGE',
        statusCounts: { BALANCED: 1, SHORTAGE: 1, SURPLUS: 1, CRITICAL_SHORTAGE: 1 },
      });
    });
  });

  describe('toExecutivePlanningSnapshot', () => {
    it('carries all five named counts through verbatim', () => {
      expect(toExecutivePlanningSnapshot(planningSummaryFixture())).toEqual({
        totalShortagePools: 2,
        totalSurplusPools: 1,
        totalCriticalPools: 1,
        totalPlanningFocusShortages: 1,
        totalBalancingOpportunities: 1,
      });
    });
  });

  describe('computeExecutiveSummary', () => {
    it('assembles all four snapshots side by side', () => {
      const summary = computeExecutiveSummary(utilizationFixture(), transferSummaryFixture(), gapSummaryFixture(), planningSummaryFixture());
      expect(summary.organization.totalEmployees).toBe(100);
      expect(summary.transfers.totalRequests).toBe(40);
      expect(summary.resourceGap.organizationStatus).toBe('SHORTAGE');
      expect(summary.planning.totalCriticalPools).toBe(1);
    });
  });

  // ===========================================================================
  // computeAlertsReport — the four membership rules
  // ===========================================================================

  describe('computeAlertsReport', () => {
    it('raises a CRITICAL alert for CRITICAL_SHORTAGE pools (rule #1)', () => {
      const pools = [poolGapFixture('p1', 'POOL-1', 'Pool One', 'CRITICAL_SHORTAGE', -120), poolGapFixture('p2', 'POOL-2', 'Pool Two', 'BALANCED', 0)];
      const report = computeAlertsReport(pools, { pools: [] }, { pools: [] });
      expect(report.alerts).toHaveLength(1);
      expect(report.alerts[0]).toEqual(
        expect.objectContaining({ domain: 'RESOURCE_GAP', severity: 'CRITICAL', title: 'Critical resource shortage', poolId: 'p1' }),
      );
      expect(report.alerts[0].description).toContain('Pool One');
      expect(report.alerts[0].description).toContain('CRITICAL_SHORTAGE');
    });

    it('raises a CRITICAL alert for SEVERE planning-focus risk (rule #2) and a WARNING for ELEVATED (rule #4), but nothing for WATCH', () => {
      const risks = [
        riskFixture('p1', 'POOL-1', 'Severe Pool', 'SEVERE', 0.6),
        riskFixture('p2', 'POOL-2', 'Elevated Pool', 'ELEVATED', 0.3),
        riskFixture('p3', 'POOL-3', 'Watch Pool', 'WATCH', 0.05),
      ];
      const report = computeAlertsReport([], { pools: [] }, { pools: risks });
      expect(report.alerts).toHaveLength(2);
      expect(report.alerts.find((a) => a.poolId === 'p1')).toEqual(
        expect.objectContaining({ domain: 'PLANNING_FOCUS_RISK', severity: 'CRITICAL', title: 'Severe planning-focus shortfall' }),
      );
      expect(report.alerts.find((a) => a.poolId === 'p2')).toEqual(
        expect.objectContaining({ domain: 'PLANNING_FOCUS_RISK', severity: 'WARNING', title: 'Elevated planning-focus risk' }),
      );
      expect(report.alerts.find((a) => a.poolId === 'p3')).toBeUndefined();
    });

    it('raises a WARNING for HIGH_PRESSURE pools (rule #3) but NOT for CRITICAL_PRESSURE (already covered by rule #1, avoiding double-counting)', () => {
      const pools = [poolGapFixture('p2', 'POOL-2', 'Critical Pool', 'CRITICAL_SHORTAGE', -200)];
      const pressures = [
        pressureFixture('p1', 'POOL-1', 'High Pressure Pool', 'HIGH_PRESSURE', -0.15),
        pressureFixture('p2', 'POOL-2', 'Critical Pool', 'CRITICAL_PRESSURE', -0.4),
        pressureFixture('p3', 'POOL-3', 'Low Pressure Pool', 'LOW_PRESSURE', 0.2),
      ];
      const report = computeAlertsReport(pools, { pools: pressures }, { pools: [] });

      // Exactly one alert per pool — p2 gets ONE alert (RESOURCE_GAP/CRITICAL), not two.
      expect(report.alerts.filter((a) => a.poolId === 'p2')).toHaveLength(1);
      expect(report.alerts.find((a) => a.poolId === 'p2')?.domain).toBe('RESOURCE_GAP');

      expect(report.alerts.find((a) => a.poolId === 'p1')).toEqual(
        expect.objectContaining({ domain: 'WORKFORCE_PRESSURE', severity: 'WARNING', title: 'High workforce pressure' }),
      );
      expect(report.alerts.find((a) => a.poolId === 'p3')).toBeUndefined();
    });

    it('sorts CRITICAL before WARNING, ties broken by pool name, and zero-fills the closed severity census', () => {
      const pools = [poolGapFixture('p1', 'POOL-1', 'Zeta Pool', 'CRITICAL_SHORTAGE', -100), poolGapFixture('p2', 'POOL-2', 'Alpha Pool', 'CRITICAL_SHORTAGE', -90)];
      const pressures = [pressureFixture('p3', 'POOL-3', 'Beta Pool', 'HIGH_PRESSURE', -0.12)];
      const report = computeAlertsReport(pools, { pools: pressures }, { pools: [] });

      expect(report.alerts.map((a) => a.poolName)).toEqual(['Alpha Pool', 'Zeta Pool', 'Beta Pool']);
      expect(report.alerts.map((a) => a.severity)).toEqual(['CRITICAL', 'CRITICAL', 'WARNING']);
      expect(report.totalCritical).toBe(2);
      expect(report.totalWarning).toBe(1);
    });

    it('returns an empty, zero-filled report when no pool meets any rule', () => {
      const pools = [poolGapFixture('p1', 'POOL-1', 'Healthy Pool', 'BALANCED', 5), poolGapFixture('p2', 'POOL-2', 'Surplus Pool', 'SURPLUS', 80)];
      const pressures = [pressureFixture('p1', 'POOL-1', 'Healthy Pool', 'LOW_PRESSURE', 0.1), pressureFixture('p2', 'POOL-2', 'Surplus Pool', 'LOW_PRESSURE', 0.5)];
      const risks: PlanningFocusRisk[] = [];
      const report = computeAlertsReport(pools, { pools: pressures }, { pools: risks });

      expect(report.alerts).toEqual([]);
      expect(report.totalCritical).toBe(0);
      expect(report.totalWarning).toBe(0);
    });
  });

  // ===========================================================================
  // computeOrganizationHealthSnapshot — the three-way per-pool join
  // ===========================================================================

  describe('computeOrganizationHealthSnapshot', () => {
    it('joins utilization × resource-gap status × pressure by poolId into one row per pool', () => {
      const utilization = utilizationFixture({ employeeCount: 60, utilizationPercent: 70 });
      const capacities = [capacitySummaryFixture('p1', 'POOL-1', 'Pool One', 88.5), capacitySummaryFixture('p2', 'POOL-2', 'Pool Two', 40.0)];
      const pools = [poolGapFixture('p1', 'POOL-1', 'Pool One', 'CRITICAL_SHORTAGE', -120), poolGapFixture('p2', 'POOL-2', 'Pool Two', 'SURPLUS', 60)];
      const pressureReport = { pools: [pressureFixture('p1', 'POOL-1', 'Pool One', 'CRITICAL_PRESSURE', -0.4), pressureFixture('p2', 'POOL-2', 'Pool Two', 'LOW_PRESSURE', 0.3)] };

      const snapshot = computeOrganizationHealthSnapshot(utilization, capacities, pools, pressureReport);

      expect(snapshot.organization).toEqual({ totalEmployees: 60, totalPools: 2, utilizationPercent: 70 });
      expect(snapshot.pools).toEqual([
        { poolId: 'p1', poolCode: 'POOL-1', poolName: 'Pool One', isSharedPool: false, utilizationPercent: 88.5, resourceGapStatus: 'CRITICAL_SHORTAGE', pressure: 'CRITICAL_PRESSURE' },
        { poolId: 'p2', poolCode: 'POOL-2', poolName: 'Pool Two', isSharedPool: false, utilizationPercent: 40.0, resourceGapStatus: 'SURPLUS', pressure: 'LOW_PRESSURE' },
      ]);
    });

    it('throws on cross-engine drift — a pool present in capacity summaries but absent from the gap/pressure census', () => {
      const utilization = utilizationFixture();
      const capacities = [capacitySummaryFixture('p1', 'POOL-1', 'Orphan Pool', 50)];
      expect(() => computeOrganizationHealthSnapshot(utilization, capacities, [], { pools: [] })).toThrow(/Cross-engine drift/);
    });

    it('returns an empty pools array for an empty organization', () => {
      const snapshot = computeOrganizationHealthSnapshot(utilizationFixture({ employeeCount: 0, utilizationPercent: 0 }), [], [], { pools: [] });
      expect(snapshot.pools).toEqual([]);
      expect(snapshot.organization.totalPools).toBe(0);
    });
  });

  // ===========================================================================
  // selectTopPressurePools / selectTopOpportunities / computePlanningOutlook
  // ===========================================================================

  describe('selectTopPressurePools', () => {
    it('excludes LOW_PRESSURE, ranks CRITICAL > HIGH > MEDIUM, and applies the limit', () => {
      const report: WorkforcePressureReport = {
        pools: [
          pressureFixture('p1', 'POOL-1', 'Low Pool', 'LOW_PRESSURE', 0.2),
          pressureFixture('p2', 'POOL-2', 'Medium Pool', 'MEDIUM_PRESSURE', -0.05),
          pressureFixture('p3', 'POOL-3', 'High Pool', 'HIGH_PRESSURE', -0.15),
          pressureFixture('p4', 'POOL-4', 'Critical Pool', 'CRITICAL_PRESSURE', -0.4),
        ],
      };
      const top = selectTopPressurePools(report, 2);
      expect(top.map((p) => p.poolId)).toEqual(['p4', 'p3']);
      expect(top.map((p) => p.pressure)).toEqual(['CRITICAL_PRESSURE', 'HIGH_PRESSURE']);
    });

    it('returns an empty list when every pool is LOW_PRESSURE', () => {
      const report: WorkforcePressureReport = { pools: [pressureFixture('p1', 'POOL-1', 'Pool One', 'LOW_PRESSURE', 0.6)] };
      expect(selectTopPressurePools(report, EXECUTIVE_OUTLOOK_LIMIT)).toEqual([]);
    });
  });

  describe('selectTopOpportunities', () => {
    it('narrows to identity fields and applies the limit without re-sorting', () => {
      const report: BalancingOpportunitiesReport = {
        opportunities: [
          opportunityFixture('s1', 'Source One', 'd1', 'Dest One', 80),
          opportunityFixture('s2', 'Source Two', 'd2', 'Dest Two', 50),
          opportunityFixture('s3', 'Source Three', 'd3', 'Dest Three', 10),
        ],
      };
      const top = selectTopOpportunities(report, 2);
      expect(top).toEqual([
        { sourcePoolId: 's1', sourcePoolName: 'Source One', destinationPoolId: 'd1', destinationPoolName: 'Dest One', gapReductionPotential: 80 },
        { sourcePoolId: 's2', sourcePoolName: 'Source Two', destinationPoolId: 'd2', destinationPoolName: 'Dest Two', gapReductionPotential: 50 },
      ]);
    });
  });

  describe('computePlanningOutlook', () => {
    it('assembles the five verbatim counts plus the two bounded selections', () => {
      const summary = planningSummaryFixture({ totalCriticalPools: 3 });
      const pressureReport: WorkforcePressureReport = { pools: [pressureFixture('p1', 'POOL-1', 'Critical Pool', 'CRITICAL_PRESSURE', -0.4)] };
      const opportunitiesReport: BalancingOpportunitiesReport = { opportunities: [opportunityFixture('s1', 'Source', 'd1', 'Dest', 30)] };

      const outlook = computePlanningOutlook(summary, pressureReport, opportunitiesReport);

      expect(outlook.totalCriticalPools).toBe(3);
      expect(outlook.totalShortagePools).toBe(2);
      expect(outlook.topPressurePools).toHaveLength(1);
      expect(outlook.topPressurePools[0].poolId).toBe('p1');
      expect(outlook.topOpportunities).toHaveLength(1);
      expect(outlook.topOpportunities[0].sourcePoolId).toBe('s1');
    });
  });

  // ===========================================================================
  // Composing service methods — delegate-once-per-dependency assertions
  // ===========================================================================

  describe('getSummary', () => {
    it('fetches each sibling summary once and composes them into ExecutiveSummary', async () => {
      organizationQueryService.getUtilizationSummary.mockResolvedValue(utilizationFixture());
      transferIntelligenceQueryService.getSummary.mockResolvedValue(transferSummaryFixture());
      resourceGapService.getSummary.mockResolvedValue(gapSummaryFixture());
      resourcePlanningService.getSummary.mockResolvedValue(planningSummaryFixture());

      const result = await service.getSummary();

      expect(organizationQueryService.getUtilizationSummary).toHaveBeenCalledTimes(1);
      expect(transferIntelligenceQueryService.getSummary).toHaveBeenCalledTimes(1);
      expect(resourceGapService.getSummary).toHaveBeenCalledTimes(1);
      expect(resourcePlanningService.getSummary).toHaveBeenCalledTimes(1);
      expect(result.organization.totalEmployees).toBe(100);
      expect(result.transfers.totalRequests).toBe(40);
      expect(result.resourceGap.organizationStatus).toBe('SHORTAGE');
      expect(result.planning.totalCriticalPools).toBe(1);
    });
  });

  describe('getAlerts', () => {
    it('fetches pools/pressure/risk once each and composes the alerts report', async () => {
      resourceGapService.getPools.mockResolvedValue([poolGapFixture('p1', 'POOL-1', 'Pool One', 'CRITICAL_SHORTAGE', -50)]);
      resourcePlanningService.getPressure.mockResolvedValue({ pools: [] });
      resourcePlanningService.getPlanningFocusRisk.mockResolvedValue({ pools: [] });

      const result = await service.getAlerts();

      expect(resourceGapService.getPools).toHaveBeenCalledTimes(1);
      expect(resourcePlanningService.getPressure).toHaveBeenCalledTimes(1);
      expect(resourcePlanningService.getPlanningFocusRisk).toHaveBeenCalledTimes(1);
      expect(result.alerts).toHaveLength(1);
      expect(result.totalCritical).toBe(1);
    });
  });

  describe('getOrganizationHealth', () => {
    it('fetches utilization/capacity/pools/pressure once each and composes the rollup', async () => {
      organizationQueryService.getUtilizationSummary.mockResolvedValue(utilizationFixture());
      organizationQueryService.getPoolCapacitySummary.mockResolvedValue([capacitySummaryFixture('p1', 'POOL-1', 'Pool One', 75)]);
      resourceGapService.getPools.mockResolvedValue([poolGapFixture('p1', 'POOL-1', 'Pool One', 'BALANCED', 0)]);
      resourcePlanningService.getPressure.mockResolvedValue({ pools: [pressureFixture('p1', 'POOL-1', 'Pool One', 'LOW_PRESSURE', 0)] });

      const result = await service.getOrganizationHealth();

      expect(organizationQueryService.getUtilizationSummary).toHaveBeenCalledTimes(1);
      expect(organizationQueryService.getPoolCapacitySummary).toHaveBeenCalledTimes(1);
      expect(resourceGapService.getPools).toHaveBeenCalledTimes(1);
      expect(resourcePlanningService.getPressure).toHaveBeenCalledTimes(1);
      expect(result.pools).toHaveLength(1);
      expect(result.pools[0]).toEqual(expect.objectContaining({ poolId: 'p1', resourceGapStatus: 'BALANCED', pressure: 'LOW_PRESSURE' }));
    });
  });

  describe('getPlanningOutlook', () => {
    it('fetches summary/pressure/opportunities once each and composes the bounded outlook', async () => {
      resourcePlanningService.getSummary.mockResolvedValue(planningSummaryFixture());
      resourcePlanningService.getPressure.mockResolvedValue({ pools: [pressureFixture('p1', 'POOL-1', 'Pool One', 'HIGH_PRESSURE', -0.15)] });
      resourcePlanningService.getBalancingOpportunities.mockResolvedValue({ opportunities: [opportunityFixture('s1', 'Source', 'd1', 'Dest', 25)] });

      const result = await service.getPlanningOutlook();

      expect(resourcePlanningService.getSummary).toHaveBeenCalledTimes(1);
      expect(resourcePlanningService.getPressure).toHaveBeenCalledTimes(1);
      expect(resourcePlanningService.getBalancingOpportunities).toHaveBeenCalledTimes(1);
      expect(result.totalCriticalPools).toBe(1);
      expect(result.topPressurePools).toHaveLength(1);
      expect(result.topOpportunities).toHaveLength(1);
    });
  });
});
