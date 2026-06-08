import { Test } from '@nestjs/testing';
import { ResourceGapService } from '../resource-gap/resource-gap.service';
import { PoolResourceGap, ResourceGapStatus } from '../resource-gap/resource-gap.types';
import {
  PLANNING_FOCUS_RISK_THRESHOLDS,
  PRESSURE_WATCH_THRESHOLD,
  ResourcePlanningService,
  classifyPlanningFocusRisk,
  classifyWorkforcePressure,
  computeCapacityGapRatio,
  computeOrganizationPlanningSummary,
  computeWorkforcePressure,
  countByPressure,
  identifyBalancingOpportunities,
  identifyPlanningFocusRisks,
  toPoolSummary,
} from './resource-planning.service';

/**
 * ResourcePlanningService — unit tests
 * =============================================================================
 * Mirrors `ResourceGapService`/`ProjectIntelligenceQueryService`'s spec shape
 * one layer of composition further out: mock `ResourceGapService` ENTIRELY
 * (never `ResourceGapRepository`, never Prisma — see this service's own
 * header, "compose a sibling SERVICE, never re-derive its logic") and assert
 * on PURE calculation logic (`compute*`/`classify*`/`identify*`/`count*`)
 * against hand-built `PoolResourceGap[]` fixtures — the exact plain,
 * fully-computed shape `ResourceGapService.getPools` returns.
 *
 * Covers every recommendation type the spec names: Workforce Pressure
 * Analysis (all four classifications, including documented thresholds and
 * their edge cases), Planning-Focus Risk Analysis (all three classifications
 * and the "only pools with an actual shortfall appear" membership rule),
 * Pool Balancing Opportunities (the surplus×shortage pairing rule and the
 * `gapReductionPotential` derivation), the Organization Planning Summary (all
 * five named counts plus `pressureCounts`), and all four composing
 * `GET /resource-planning/*` service methods.
 * =============================================================================
 */
describe('ResourcePlanningService', () => {
  let service: ResourcePlanningService;
  let resourceGapService: { getPools: jest.Mock };

  // ===========================================================================
  // Fixture builders — hand-built `PoolResourceGap` shapes, the exact plain,
  // fully-computed tuple `ResourceGapService.getPools` already returns. No
  // `Prisma.Decimal`, no raw rows — this layer never sees either.
  // ===========================================================================

  const ref = (overrides: Partial<{ id: string; code: string; name: string }> = {}) => ({
    id: overrides.id ?? 'zic-default',
    code: overrides.code ?? 'ZIC-DEFAULT',
    name: overrides.name ?? 'Default ZIC',
  });

  const poolFixture = (
    overrides: Partial<{
      poolId: string;
      poolCode: string;
      poolName: string;
      zic: ReturnType<typeof ref> | null;
      isSharedPool: boolean;
      requiredEmployees: number;
      requiredPlanningFocusEmployees: number;
      requiredUtilizationCapacity: number;
      availableEmployees: number;
      availablePlanningFocusEmployees: number;
      availableUtilizationCapacity: number;
      status: ResourceGapStatus;
    }> = {},
  ): PoolResourceGap => {
    const requiredUtilizationCapacity = overrides.requiredUtilizationCapacity ?? 0;
    const availableUtilizationCapacity = overrides.availableUtilizationCapacity ?? 0;
    const requiredEmployees = overrides.requiredEmployees ?? 0;
    const availableEmployees = overrides.availableEmployees ?? 0;
    const requiredPlanningFocusEmployees = overrides.requiredPlanningFocusEmployees ?? 0;
    const availablePlanningFocusEmployees = overrides.availablePlanningFocusEmployees ?? 0;

    const utilizationCapacityGap = availableUtilizationCapacity - requiredUtilizationCapacity;
    const headcountGap = availableEmployees - requiredEmployees;
    const planningFocusHeadcountGap = availablePlanningFocusEmployees - requiredPlanningFocusEmployees;

    const directionOf = (gap: number) => (gap > 0 ? 'SURPLUS' : gap < 0 ? 'SHORTAGE' : 'BALANCED');

    return {
      poolId: overrides.poolId ?? 'pool-default',
      poolCode: overrides.poolCode ?? 'POOL-DEFAULT',
      poolName: overrides.poolName ?? 'Default Pool',
      zic: overrides.zic === undefined ? ref() : overrides.zic,
      isSharedPool: overrides.isSharedPool ?? false,
      demand: {
        requiredEmployees,
        requiredPlanningFocusEmployees,
        requiredUtilizationCapacity,
      },
      supply: {
        availableEmployees,
        availablePlanningFocusEmployees,
        availableUtilizationCapacity,
      },
      gap: {
        headcountGap,
        headcountGapDirection: directionOf(headcountGap),
        planningFocusHeadcountGap,
        planningFocusHeadcountGapDirection: directionOf(planningFocusHeadcountGap),
        utilizationCapacityGap,
        utilizationCapacityGapDirection: directionOf(utilizationCapacityGap),
      },
      status: overrides.status ?? 'BALANCED',
    };
  };

  beforeEach(async () => {
    resourceGapService = { getPools: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [ResourcePlanningService, { provide: ResourceGapService, useValue: resourceGapService }],
    }).compile();

    service = moduleRef.get(ResourcePlanningService);
  });

  // ===========================================================================
  // toPoolSummary — the shared narrow projection
  // ===========================================================================

  describe('toPoolSummary', () => {
    it('projects identity, ZIC scope, and the single signed capacity-gap figure — nothing else', () => {
      const pool = poolFixture({
        poolId: 'pool-1',
        poolCode: 'POOL-1',
        poolName: 'Pool One',
        zic: ref({ id: 'zic-1', code: 'ZIC-1', name: 'ZIC One' }),
        isSharedPool: false,
        availableUtilizationCapacity: 300,
        requiredUtilizationCapacity: 200,
      });

      expect(toPoolSummary(pool)).toEqual({
        poolId: 'pool-1',
        poolCode: 'POOL-1',
        poolName: 'Pool One',
        zic: { id: 'zic-1', code: 'ZIC-1', name: 'ZIC One' },
        isSharedPool: false,
        utilizationCapacityGap: 100,
      });
    });

    it('carries a `null` ZIC through unchanged for shared pools', () => {
      const pool = poolFixture({ zic: null, isSharedPool: true });
      expect(toPoolSummary(pool).zic).toBeNull();
    });
  });

  // ===========================================================================
  // Workforce Pressure Analysis
  // ===========================================================================

  describe('computeCapacityGapRatio', () => {
    it('divides the signed capacity gap by available capacity', () => {
      const pool = poolFixture({ availableUtilizationCapacity: 400, requiredUtilizationCapacity: 500 });
      expect(computeCapacityGapRatio(pool)).toBeCloseTo(-0.25);
    });

    it('returns 0 for the structural zero-supply edge case (an empty, untouched pool)', () => {
      const pool = poolFixture({ availableUtilizationCapacity: 0, requiredUtilizationCapacity: 0 });
      expect(computeCapacityGapRatio(pool)).toBe(0);
    });
  });

  describe('classifyWorkforcePressure', () => {
    it('classifies any non-negative ratio (balanced or surplus) as LOW_PRESSURE', () => {
      expect(classifyWorkforcePressure(0)).toBe('LOW_PRESSURE');
      expect(classifyWorkforcePressure(0.1)).toBe('LOW_PRESSURE');
      expect(classifyWorkforcePressure(1)).toBe('LOW_PRESSURE');
    });

    it('classifies a mild shortage (less than 10% of capacity short) as MEDIUM_PRESSURE', () => {
      expect(classifyWorkforcePressure(-0.01)).toBe('MEDIUM_PRESSURE');
      expect(classifyWorkforcePressure(-0.0999)).toBe('MEDIUM_PRESSURE');
    });

    it('classifies a significant shortage (10% to 25% of capacity short, inclusive) as HIGH_PRESSURE', () => {
      expect(classifyWorkforcePressure(-PRESSURE_WATCH_THRESHOLD)).toBe('HIGH_PRESSURE');
      expect(classifyWorkforcePressure(-0.15)).toBe('HIGH_PRESSURE');
      expect(classifyWorkforcePressure(-0.25)).toBe('HIGH_PRESSURE');
    });

    it('classifies a shortage exceeding 25% of capacity as CRITICAL_PRESSURE — exactly the CRITICAL_SHORTAGE threshold, by design', () => {
      expect(classifyWorkforcePressure(-0.2501)).toBe('CRITICAL_PRESSURE');
      expect(classifyWorkforcePressure(-1)).toBe('CRITICAL_PRESSURE');
    });
  });

  describe('computeWorkforcePressure', () => {
    it('maps every pool through ratio computation and classification, carrying the underlying status through', () => {
      const pools = [
        poolFixture({ poolId: 'pool-low', availableUtilizationCapacity: 500, requiredUtilizationCapacity: 400, status: 'SURPLUS' }),
        poolFixture({ poolId: 'pool-critical', availableUtilizationCapacity: 400, requiredUtilizationCapacity: 600, status: 'CRITICAL_SHORTAGE' }),
      ];

      const result = computeWorkforcePressure(pools);

      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({ poolId: 'pool-low', pressure: 'LOW_PRESSURE', resourceGapStatus: 'SURPLUS' });
      expect(result[1]).toMatchObject({ poolId: 'pool-critical', pressure: 'CRITICAL_PRESSURE', resourceGapStatus: 'CRITICAL_SHORTAGE' });
      expect(result[1].capacityGapRatio).toBeCloseTo(-0.5);
    });
  });

  describe('countByPressure', () => {
    it('produces a zero-filled census over the full, closed WorkforcePressureLevel vocabulary', () => {
      const pools = [
        poolFixture({ poolId: 'a', availableUtilizationCapacity: 100, requiredUtilizationCapacity: 80 }), // LOW
        poolFixture({ poolId: 'b', availableUtilizationCapacity: 100, requiredUtilizationCapacity: 105 }), // MEDIUM
      ];

      const counts = countByPressure(computeWorkforcePressure(pools));

      expect(counts).toEqual({
        LOW_PRESSURE: 1,
        MEDIUM_PRESSURE: 1,
        HIGH_PRESSURE: 0,
        CRITICAL_PRESSURE: 0,
      });
    });
  });

  // ===========================================================================
  // Planning-Focus Risk Analysis
  // ===========================================================================

  describe('classifyPlanningFocusRisk', () => {
    it('classifies a shortfall of up to 25% of demand as WATCH', () => {
      expect(classifyPlanningFocusRisk(0.01)).toBe('WATCH');
      expect(classifyPlanningFocusRisk(PLANNING_FOCUS_RISK_THRESHOLDS.watchCeiling)).toBe('WATCH');
    });

    it('classifies a shortfall of more than 25% but at most 50% of demand as ELEVATED', () => {
      expect(classifyPlanningFocusRisk(0.26)).toBe('ELEVATED');
      expect(classifyPlanningFocusRisk(PLANNING_FOCUS_RISK_THRESHOLDS.elevatedCeiling)).toBe('ELEVATED');
    });

    it('classifies a shortfall of more than 50% of demand as SEVERE', () => {
      expect(classifyPlanningFocusRisk(0.51)).toBe('SEVERE');
      expect(classifyPlanningFocusRisk(1)).toBe('SEVERE');
    });
  });

  describe('identifyPlanningFocusRisks', () => {
    it('includes ONLY pools where required planning-focus headcount exceeds available — the spec\'s membership rule, verbatim', () => {
      const pools = [
        poolFixture({ poolId: 'short', requiredPlanningFocusEmployees: 10, availablePlanningFocusEmployees: 6 }),
        poolFixture({ poolId: 'balanced', requiredPlanningFocusEmployees: 5, availablePlanningFocusEmployees: 5 }),
        poolFixture({ poolId: 'surplus', requiredPlanningFocusEmployees: 3, availablePlanningFocusEmployees: 8 }),
      ];

      const risks = identifyPlanningFocusRisks(pools);

      expect(risks).toHaveLength(1);
      expect(risks[0]).toMatchObject({
        poolId: 'short',
        requiredPlanningFocusEmployees: 10,
        availablePlanningFocusEmployees: 6,
        planningFocusShortfall: 4,
        shortageSeverity: 0.4,
        riskClassification: 'ELEVATED',
      });
    });

    it('sorts by shortageSeverity descending — most-severe-first', () => {
      const pools = [
        poolFixture({ poolId: 'mild', requiredPlanningFocusEmployees: 10, availablePlanningFocusEmployees: 9 }), // severity 0.1 → WATCH
        poolFixture({ poolId: 'severe', requiredPlanningFocusEmployees: 10, availablePlanningFocusEmployees: 2 }), // severity 0.8 → SEVERE
        poolFixture({ poolId: 'elevated', requiredPlanningFocusEmployees: 10, availablePlanningFocusEmployees: 6 }), // severity 0.4 → ELEVATED
      ];

      const risks = identifyPlanningFocusRisks(pools);

      expect(risks.map((risk) => risk.poolId)).toEqual(['severe', 'elevated', 'mild']);
      expect(risks.map((risk) => risk.riskClassification)).toEqual(['SEVERE', 'ELEVATED', 'WATCH']);
    });

    it('produces an empty report when no pool is short on planning-focus headcount', () => {
      const pools = [poolFixture({ requiredPlanningFocusEmployees: 5, availablePlanningFocusEmployees: 5 })];
      expect(identifyPlanningFocusRisks(pools)).toEqual([]);
    });
  });

  // ===========================================================================
  // Pool Balancing Opportunities
  // ===========================================================================

  describe('identifyBalancingOpportunities', () => {
    it('pairs every surplus pool with every shortage pool, scored by gap reduction potential', () => {
      const pools = [
        poolFixture({ poolId: 'surplus-big', availableUtilizationCapacity: 600, requiredUtilizationCapacity: 300 }), // +300
        poolFixture({ poolId: 'surplus-small', availableUtilizationCapacity: 250, requiredUtilizationCapacity: 200 }), // +50
        poolFixture({ poolId: 'shortage-big', availableUtilizationCapacity: 200, requiredUtilizationCapacity: 500 }), // -300
        poolFixture({ poolId: 'shortage-small', availableUtilizationCapacity: 180, requiredUtilizationCapacity: 200 }), // -20
        poolFixture({ poolId: 'balanced', availableUtilizationCapacity: 100, requiredUtilizationCapacity: 100 }), // 0 — excluded entirely
      ];

      const opportunities = identifyBalancingOpportunities(pools);

      // 2 surplus pools × 2 shortage pools = 4 pairings; the balanced pool
      // participates as neither source nor destination.
      expect(opportunities).toHaveLength(4);
      expect(opportunities.every((o) => o.sourcePool.poolId !== 'balanced' && o.destinationPool.poolId !== 'balanced')).toBe(true);

      // min(300, 300) = 300 — the largest possible pairing, sorted first.
      expect(opportunities[0]).toMatchObject({
        sourcePool: { poolId: 'surplus-big' },
        destinationPool: { poolId: 'shortage-big' },
        gapReductionPotential: 300,
      });

      // min(50, 20) = 20 — the smallest pairing, sorted last.
      expect(opportunities[opportunities.length - 1]).toMatchObject({
        sourcePool: { poolId: 'surplus-small' },
        destinationPool: { poolId: 'shortage-small' },
        gapReductionPotential: 20,
      });
    });

    it('is sorted by gapReductionPotential descending — most-actionable-first', () => {
      const pools = [
        poolFixture({ poolId: 'surplus', availableUtilizationCapacity: 400, requiredUtilizationCapacity: 100 }), // +300
        poolFixture({ poolId: 'shortage-small', availableUtilizationCapacity: 290, requiredUtilizationCapacity: 300 }), // -10
        poolFixture({ poolId: 'shortage-big', availableUtilizationCapacity: 100, requiredUtilizationCapacity: 350 }), // -250
      ];

      const opportunities = identifyBalancingOpportunities(pools);

      expect(opportunities.map((o) => o.gapReductionPotential)).toEqual([250, 10]);
      expect(opportunities[0].destinationPool.poolId).toBe('shortage-big');
    });

    it('produces an empty report when no pool runs a surplus, no pool runs a shortage, or both', () => {
      const allShortages = [
        poolFixture({ poolId: 'a', availableUtilizationCapacity: 100, requiredUtilizationCapacity: 200 }),
        poolFixture({ poolId: 'b', availableUtilizationCapacity: 100, requiredUtilizationCapacity: 150 }),
      ];
      expect(identifyBalancingOpportunities(allShortages)).toEqual([]);

      const allBalanced = [poolFixture({ poolId: 'c', availableUtilizationCapacity: 100, requiredUtilizationCapacity: 100 })];
      expect(identifyBalancingOpportunities(allBalanced)).toEqual([]);
    });
  });

  // ===========================================================================
  // Organization Planning Summary
  // ===========================================================================

  describe('computeOrganizationPlanningSummary', () => {
    it('rolls up all five named counts plus the pressure census from the other pure functions’ own outputs — never a second, parallel scan', () => {
      const pools = [
        // CRITICAL_SHORTAGE + CRITICAL_PRESSURE (the documented equivalence)
        poolFixture({ poolId: 'critical', availableUtilizationCapacity: 100, requiredUtilizationCapacity: 200, status: 'CRITICAL_SHORTAGE' }),
        // plain SHORTAGE
        poolFixture({ poolId: 'shortage', availableUtilizationCapacity: 190, requiredUtilizationCapacity: 200, status: 'SHORTAGE' }),
        // SURPLUS — also a balancing-opportunity source
        poolFixture({ poolId: 'surplus', availableUtilizationCapacity: 600, requiredUtilizationCapacity: 100, status: 'SURPLUS' }),
        // BALANCED, but short on planning-focus headcount
        poolFixture({
          poolId: 'pf-short',
          availableUtilizationCapacity: 200,
          requiredUtilizationCapacity: 200,
          status: 'BALANCED',
          requiredPlanningFocusEmployees: 10,
          availablePlanningFocusEmployees: 4,
        }),
      ];

      const summary = computeOrganizationPlanningSummary(pools);

      expect(summary.totalShortagePools).toBe(2); // critical + shortage
      expect(summary.totalSurplusPools).toBe(1);
      expect(summary.totalCriticalPools).toBe(1);
      expect(summary.totalPlanningFocusShortages).toBe(1);
      expect(summary.totalBalancingOpportunities).toBe(identifyBalancingOpportunities(pools).length);
      expect(summary.totalBalancingOpportunities).toBeGreaterThan(0);

      // The documented `CRITICAL_PRESSURE === CRITICAL_SHORTAGE` equivalence:
      expect(summary.pressureCounts.CRITICAL_PRESSURE).toBe(summary.totalCriticalPools);
      expect(
        summary.pressureCounts.LOW_PRESSURE +
          summary.pressureCounts.MEDIUM_PRESSURE +
          summary.pressureCounts.HIGH_PRESSURE +
          summary.pressureCounts.CRITICAL_PRESSURE,
      ).toBe(pools.length);
    });

    it('returns all-zero counts for an empty organization', () => {
      const summary = computeOrganizationPlanningSummary([]);

      expect(summary).toEqual({
        totalShortagePools: 0,
        totalSurplusPools: 0,
        totalCriticalPools: 0,
        totalPlanningFocusShortages: 0,
        totalBalancingOpportunities: 0,
        pressureCounts: { LOW_PRESSURE: 0, MEDIUM_PRESSURE: 0, HIGH_PRESSURE: 0, CRITICAL_PRESSURE: 0 },
      });
    });
  });

  // ===========================================================================
  // The composing service — thin delegation over `ResourceGapService.getPools`
  // ===========================================================================

  describe('composing service methods', () => {
    const samplePools = [
      poolFixture({ poolId: 'a', availableUtilizationCapacity: 600, requiredUtilizationCapacity: 100, status: 'SURPLUS' }),
      poolFixture({
        poolId: 'b',
        availableUtilizationCapacity: 100,
        requiredUtilizationCapacity: 600,
        status: 'CRITICAL_SHORTAGE',
        requiredPlanningFocusEmployees: 8,
        availablePlanningFocusEmployees: 3,
      }),
    ];

    beforeEach(() => {
      resourceGapService.getPools.mockResolvedValue(samplePools);
    });

    it('getSummary fetches pools once from ResourceGapService and derives the planning summary', async () => {
      const summary = await service.getSummary();
      expect(resourceGapService.getPools).toHaveBeenCalledTimes(1);
      expect(summary).toEqual(computeOrganizationPlanningSummary(samplePools));
    });

    it('getPressure fetches pools once and derives the workforce-pressure report', async () => {
      const report = await service.getPressure();
      expect(resourceGapService.getPools).toHaveBeenCalledTimes(1);
      expect(report).toEqual({ pools: computeWorkforcePressure(samplePools) });
    });

    it('getPlanningFocusRisk fetches pools once and derives the planning-focus risk report', async () => {
      const report = await service.getPlanningFocusRisk();
      expect(resourceGapService.getPools).toHaveBeenCalledTimes(1);
      expect(report).toEqual({ pools: identifyPlanningFocusRisks(samplePools) });
    });

    it('getBalancingOpportunities fetches pools once and derives the balancing-opportunities report', async () => {
      const report = await service.getBalancingOpportunities();
      expect(resourceGapService.getPools).toHaveBeenCalledTimes(1);
      expect(report).toEqual({ opportunities: identifyBalancingOpportunities(samplePools) });
    });
  });
});
