import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { ResourceGapRepository } from './resource-gap.repository';
import {
  CAPACITY_GAP_THRESHOLD,
  ResourceGapService,
  aggregatePoolAnalyses,
  classifyGapDirection,
  classifyResourceGapStatus,
  computeGapAnalysis,
  round2,
  sumActiveAllocationPercent,
  toNumber,
} from './resource-gap.service';
import { ResourceDemand, ResourceSupply } from './resource-gap.types';

/**
 * ResourceGapService — unit tests
 * =============================================================================
 * Mirrors `OrganizationQueryService`/`TransferIntelligenceQueryService`'s spec
 * shape — mock `ResourceGapRepository` entirely and assert on PURE calculation
 * logic (`compute*`/`classify*`/`aggregate*` and the shared helpers) against
 * hand-crafted fixtures, including raw `Prisma.Decimal` values exactly as the
 * repository would hand back. See either sibling spec's header for the full
 * "decouple 'is the bulk fetch shaped right' from 'does the service compute
 * the right numbers'" rationale this restates.
 *
 * Covers every area the spec names: Resource Demand, Resource Supply, Gap
 * Analysis (all three dimensions), Resource Gap Status (all four
 * classifications, including the documented thresholds and their edge cases),
 * and all four `GET /resource-gap/*` views.
 * =============================================================================
 */
describe('ResourceGapService', () => {
  let service: ResourceGapService;
  let repository: {
    findPoolsWithGapInputs: jest.Mock;
    findPoolWithGapInputsById: jest.Mock;
  };

  const decimal = (value: string | number) => new Prisma.Decimal(value);

  const allocation = (allocationPercent: string | number, overrides: Partial<{ id: string; employeeId: string; projectId: string }> = {}) => ({
    id: 'alloc-default',
    allocationPercent: decimal(allocationPercent),
    employeeId: 'employee-default',
    projectId: 'project-default',
    ...overrides,
  });

  const employee = (
    overrides: Partial<{ id: string; isActive: boolean; isPlanningFocus: boolean; allocations: ReturnType<typeof allocation>[] }> = {},
  ) => ({
    id: overrides.id ?? 'employee-default',
    isActive: overrides.isActive ?? true,
    grade: { id: 'grade-default', isPlanningFocus: overrides.isPlanningFocus ?? false },
    allocations: overrides.allocations ?? [],
  });

  const pool = (
    overrides: Partial<{ id: string; code: string; name: string; zic: { id: string; code: string; name: string } | null; employees: ReturnType<typeof employee>[] }> = {},
  ) => ({
    id: overrides.id ?? 'pool-default',
    code: overrides.code ?? 'POOL-DEFAULT',
    name: overrides.name ?? 'Default Pool',
    zic: overrides.zic ?? null,
    employees: overrides.employees ?? [],
  });

  beforeEach(async () => {
    repository = {
      findPoolsWithGapInputs: jest.fn(),
      findPoolWithGapInputsById: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [ResourceGapService, { provide: ResourceGapRepository, useValue: repository }],
    }).compile();

    service = moduleRef.get(ResourceGapService);
  });

  // ===========================================================================
  // Shared helpers
  // ===========================================================================

  describe('helpers', () => {
    it('round2 rounds to 2 decimal places, eliminating binary-fraction noise', () => {
      expect(round2(33.33 + 33.33 + 33.34)).toBe(100);
      expect(round2(1 / 3)).toBe(0.33);
    });

    it('toNumber converts both Prisma.Decimal and plain numbers', () => {
      expect(toNumber(decimal('40.00'))).toBe(40);
      expect(toNumber(55)).toBe(55);
    });

    it('sumActiveAllocationPercent sums every active allocation across a set of employees, converting Decimals once at the boundary', () => {
      const employees = [
        employee({ id: 'e1', allocations: [allocation('40.00'), allocation('20.00')] }),
        employee({ id: 'e2', allocations: [allocation('25.50')] }),
        employee({ id: 'e3', allocations: [] }),
      ];
      expect(sumActiveAllocationPercent(employees)).toBe(85.5);
      expect(sumActiveAllocationPercent([])).toBe(0);
    });

    it('classifyGapDirection reads the sign of available - required', () => {
      expect(classifyGapDirection(3)).toBe('SURPLUS');
      expect(classifyGapDirection(-2)).toBe('SHORTAGE');
      expect(classifyGapDirection(0)).toBe('BALANCED');
    });
  });

  // ===========================================================================
  // computeGapAnalysis — the three-dimension Gap Analysis triad
  // ===========================================================================

  describe('computeGapAnalysis', () => {
    it('computes available - required for each dimension, with its own GapDirection', () => {
      const supply: ResourceSupply = { availableEmployees: 10, availablePlanningFocusEmployees: 4, availableUtilizationCapacity: 1000 };
      const demand: ResourceDemand = { requiredEmployees: 7, requiredPlanningFocusEmployees: 5, requiredUtilizationCapacity: 650 };

      expect(computeGapAnalysis(supply, demand)).toEqual({
        headcountGap: 3,
        headcountGapDirection: 'SURPLUS',
        planningFocusHeadcountGap: -1,
        planningFocusHeadcountGapDirection: 'SHORTAGE',
        utilizationCapacityGap: 350,
        utilizationCapacityGapDirection: 'SURPLUS',
      });
    });

    it('reads an exact match as BALANCED on every dimension', () => {
      const supply: ResourceSupply = { availableEmployees: 5, availablePlanningFocusEmployees: 2, availableUtilizationCapacity: 500 };
      const demand: ResourceDemand = { requiredEmployees: 5, requiredPlanningFocusEmployees: 2, requiredUtilizationCapacity: 500 };

      const gap = computeGapAnalysis(supply, demand);
      expect(gap.headcountGapDirection).toBe('BALANCED');
      expect(gap.planningFocusHeadcountGapDirection).toBe('BALANCED');
      expect(gap.utilizationCapacityGapDirection).toBe('BALANCED');
    });
  });

  // ===========================================================================
  // classifyResourceGapStatus — the documented four-tier thresholds
  // ===========================================================================

  describe('classifyResourceGapStatus', () => {
    const supplyOf = (employees: number): ResourceSupply => ({
      availableEmployees: employees,
      availablePlanningFocusEmployees: 0,
      availableUtilizationCapacity: employees * 100,
    });
    const demandOf = (capacity: number): ResourceDemand => ({
      requiredEmployees: 0,
      requiredPlanningFocusEmployees: 0,
      requiredUtilizationCapacity: capacity,
    });

    it('classifies BALANCED at an exact match (ratio 0)', () => {
      const supply = supplyOf(10);
      const demand = demandOf(1000);
      expect(classifyResourceGapStatus(supply, demand, computeGapAnalysis(supply, demand))).toBe('BALANCED');
    });

    it(`classifies BALANCED up to and including the +${CAPACITY_GAP_THRESHOLD * 100}% headroom boundary`, () => {
      const supply = supplyOf(10); // 1000 capacity points
      const demand = demandOf(1000 - CAPACITY_GAP_THRESHOLD * 1000); // ratio === +0.25 exactly
      expect(classifyResourceGapStatus(supply, demand, computeGapAnalysis(supply, demand))).toBe('BALANCED');
    });

    it(`classifies SURPLUS just beyond the +${CAPACITY_GAP_THRESHOLD * 100}% boundary`, () => {
      const supply = supplyOf(10);
      const demand = demandOf(1000 - CAPACITY_GAP_THRESHOLD * 1000 - 1); // ratio just over +0.25
      expect(classifyResourceGapStatus(supply, demand, computeGapAnalysis(supply, demand))).toBe('SURPLUS');
    });

    it('classifies SHORTAGE for any shortfall up to (but not including) the -25% boundary', () => {
      const supply = supplyOf(10); // 1000
      const demand = demandOf(1100); // ratio === -0.10
      expect(classifyResourceGapStatus(supply, demand, computeGapAnalysis(supply, demand))).toBe('SHORTAGE');
    });

    it(`classifies SHORTAGE exactly AT the -${CAPACITY_GAP_THRESHOLD * 100}% boundary (boundary belongs to SHORTAGE, not CRITICAL_SHORTAGE)`, () => {
      const supply = supplyOf(10); // 1000
      const demand = demandOf(1250); // ratio === -0.25 exactly
      expect(classifyResourceGapStatus(supply, demand, computeGapAnalysis(supply, demand))).toBe('SHORTAGE');
    });

    it(`classifies CRITICAL_SHORTAGE just beyond the -${CAPACITY_GAP_THRESHOLD * 100}% boundary`, () => {
      const supply = supplyOf(10); // 1000
      const demand = demandOf(1251); // ratio just under -0.25
      expect(classifyResourceGapStatus(supply, demand, computeGapAnalysis(supply, demand))).toBe('CRITICAL_SHORTAGE');
    });

    it('treats a pool with zero active employees and zero demand as BALANCED (empty, not in crisis)', () => {
      const supply = supplyOf(0);
      const demand = demandOf(0);
      expect(classifyResourceGapStatus(supply, demand, computeGapAnalysis(supply, demand))).toBe('BALANCED');
    });

    it('treats zero supply as BALANCED regardless of the (structurally-impossible-to-be-positive) demand figure passed in — see classifyResourceGapStatus\'s "zero-supply edge case" comment for why requiredUtilizationCapacity is GUARANTEED to be 0 whenever availableUtilizationCapacity is 0', () => {
      const supply = supplyOf(0);
      // `demandOf(40)` is a hand-built fixture exercising the function in
      // isolation — `computePoolResourceGap` itself can never actually
      // produce this (supply=0, demand>0) combination, by construction
      // (demand is always summed over the SAME activeEmployees population
      // supply is sized from). The function still resolves it deterministically
      // to BALANCED rather than dividing by zero — defensive, not reachable.
      const demand = demandOf(40);
      expect(classifyResourceGapStatus(supply, demand, computeGapAnalysis(supply, demand))).toBe('BALANCED');
    });
  });

  // ===========================================================================
  // computePoolResourceGap — the complete per-pool derivation
  // ===========================================================================

  describe('computePoolResourceGap', () => {
    it('derives demand from currently-engaged employees and supply from total active headcount', () => {
      const fixture = pool({
        id: 'pool-1',
        code: 'POOL-1',
        name: 'Engineering Pool',
        zic: { id: 'zic-1', code: 'ZIC-1', name: 'Zone 1' },
        employees: [
          // Engaged, planning-focus, 60% allocated
          employee({ id: 'e1', isPlanningFocus: true, allocations: [allocation('60.00')] }),
          // Engaged, not planning-focus, two allocations summing to 90%
          employee({ id: 'e2', isPlanningFocus: false, allocations: [allocation('50.00'), allocation('40.00')] }),
          // Active, unengaged (zero allocations) — counts toward supply, not demand
          employee({ id: 'e3', isPlanningFocus: true, allocations: [] }),
          // Inactive — excluded from BOTH supply and demand entirely
          employee({ id: 'e4', isActive: false, isPlanningFocus: true, allocations: [allocation('100.00')] }),
        ],
      });

      const analysis = service.computePoolResourceGap(fixture);

      expect(analysis.poolId).toBe('pool-1');
      expect(analysis.zic).toEqual({ id: 'zic-1', code: 'ZIC-1', name: 'Zone 1' });
      expect(analysis.isSharedPool).toBe(false);

      // Supply: 3 active employees (e1, e2, e3) — e4 is inactive and excluded
      expect(analysis.supply).toEqual({
        availableEmployees: 3,
        availablePlanningFocusEmployees: 2, // e1, e3
        availableUtilizationCapacity: 300,
      });

      // Demand: 2 engaged employees (e1, e2) — e3 holds zero allocations, e4 is inactive
      expect(analysis.demand).toEqual({
        requiredEmployees: 2,
        requiredPlanningFocusEmployees: 1, // e1 only — e2 is not planning-focus
        requiredUtilizationCapacity: 150, // 60 + 50 + 40
      });

      expect(analysis.gap).toEqual({
        headcountGap: 1,
        headcountGapDirection: 'SURPLUS',
        planningFocusHeadcountGap: 1,
        planningFocusHeadcountGapDirection: 'SURPLUS',
        utilizationCapacityGap: 150,
        utilizationCapacityGapDirection: 'SURPLUS',
      });

      // ratio = 150 / 300 = +0.50 → beyond the +0.25 threshold → SURPLUS
      expect(analysis.status).toBe('SURPLUS');
    });

    it('marks a pool with no `zic` as a shared pool, with a `null` zic reference', () => {
      const fixture = pool({ id: 'pool-shared', zic: null, employees: [employee({ id: 'e1' })] });
      const analysis = service.computePoolResourceGap(fixture);
      expect(analysis.zic).toBeNull();
      expect(analysis.isSharedPool).toBe(true);
    });

    it('is total over an empty pool — zero employees yields a complete, well-defined, BALANCED analysis', () => {
      const fixture = pool({ id: 'pool-empty', employees: [] });
      const analysis = service.computePoolResourceGap(fixture);

      expect(analysis.supply).toEqual({ availableEmployees: 0, availablePlanningFocusEmployees: 0, availableUtilizationCapacity: 0 });
      expect(analysis.demand).toEqual({ requiredEmployees: 0, requiredPlanningFocusEmployees: 0, requiredUtilizationCapacity: 0 });
      expect(analysis.status).toBe('BALANCED');
    });

    it('flags a pool whose active projects draw on more than it can supply as a shortage', () => {
      const fixture = pool({
        id: 'pool-stretched',
        employees: [
          employee({ id: 'e1', allocations: [allocation('90.00')] }),
          employee({ id: 'e2', allocations: [allocation('85.00')] }),
        ],
      });

      const analysis = service.computePoolResourceGap(fixture);
      // supply = 200, demand = 175, gap = +25, ratio = +0.125 → BALANCED (within the +25% headroom band)
      expect(analysis.status).toBe('BALANCED');

      const overcommitted = pool({
        id: 'pool-overcommitted',
        employees: [
          employee({ id: 'e1', allocations: [allocation('90.00'), allocation('40.00')] }), // overallocated individually — still just one ENGAGED employee
          employee({ id: 'e2', allocations: [allocation('95.00')] }),
        ],
      });
      const overcommittedAnalysis = service.computePoolResourceGap(overcommitted);
      // supply = 200, demand = 225, gap = -25, ratio = -0.125 → SHORTAGE
      expect(overcommittedAnalysis.demand.requiredUtilizationCapacity).toBe(225);
      expect(overcommittedAnalysis.demand.requiredEmployees).toBe(2);
      expect(overcommittedAnalysis.status).toBe('SHORTAGE');
    });
  });

  // ===========================================================================
  // aggregatePoolAnalyses — organization-wide rollup
  // ===========================================================================

  describe('aggregatePoolAnalyses', () => {
    it('sums demand and supply across pools, then re-derives gap and status from the rolled-up totals (never averages categorical statuses)', () => {
      const poolA = service.computePoolResourceGap(
        pool({ id: 'pool-a', employees: [employee({ id: 'e1', isPlanningFocus: true, allocations: [allocation('50.00')] })] }),
      );
      const poolB = service.computePoolResourceGap(
        pool({
          id: 'pool-b',
          employees: [
            employee({ id: 'e2', allocations: [allocation('80.00')] }),
            employee({ id: 'e3', isPlanningFocus: true, allocations: [] }),
          ],
        }),
      );

      const rollup = aggregatePoolAnalyses([poolA, poolB]);

      // supply: (1 + 2) employees = 300 capacity points; demand: (50) + (80) = 130
      expect(rollup.supply).toEqual({ availableEmployees: 3, availablePlanningFocusEmployees: 2, availableUtilizationCapacity: 300 });
      expect(rollup.demand).toEqual({ requiredEmployees: 2, requiredPlanningFocusEmployees: 1, requiredUtilizationCapacity: 130 });
      expect(rollup.gap.utilizationCapacityGap).toBe(170);
      // ratio = 170 / 300 ≈ +0.567 → SURPLUS
      expect(rollup.status).toBe('SURPLUS');
    });

    it('is total over an empty set of pools', () => {
      const rollup = aggregatePoolAnalyses([]);
      expect(rollup.supply.availableUtilizationCapacity).toBe(0);
      expect(rollup.demand.requiredUtilizationCapacity).toBe(0);
      expect(rollup.status).toBe('BALANCED');
    });
  });

  // ===========================================================================
  // Service methods — repository wiring + response shaping
  // ===========================================================================

  describe('getSummary', () => {
    it('builds a zero-filled status census across the closed ResourceGapStatus vocabulary, plus the organization rollup', async () => {
      const balanced = pool({ id: 'pool-balanced', employees: [employee({ id: 'e1', allocations: [allocation('100.00')] })] });
      const surplus = pool({ id: 'pool-surplus', employees: [employee({ id: 'e2', allocations: [] }), employee({ id: 'e3', allocations: [] })] });
      repository.findPoolsWithGapInputs.mockResolvedValue([balanced, surplus]);

      const summary = await service.getSummary();

      expect(summary.totalPools).toBe(2);
      expect(summary.statusCounts).toEqual({ BALANCED: 1, SHORTAGE: 0, SURPLUS: 1, CRITICAL_SHORTAGE: 0 });
      expect(summary.organization.supply.availableEmployees).toBe(3);
      expect(summary.organization.demand.requiredEmployees).toBe(1);
    });
  });

  describe('getPools', () => {
    it('maps every pool through the same per-pool derivation', async () => {
      repository.findPoolsWithGapInputs.mockResolvedValue([pool({ id: 'pool-1' }), pool({ id: 'pool-2' })]);
      const pools = await service.getPools();
      expect(pools.map((p) => p.poolId)).toEqual(['pool-1', 'pool-2']);
    });
  });

  describe('getPoolById', () => {
    it('returns the gap analysis for an existing pool', async () => {
      repository.findPoolWithGapInputsById.mockResolvedValue(pool({ id: 'pool-1' }));
      const analysis = await service.getPoolById('pool-1');
      expect(analysis.poolId).toBe('pool-1');
      expect(repository.findPoolWithGapInputsById).toHaveBeenCalledWith('pool-1');
    });

    it('throws NotFoundException for a pool id that does not exist', async () => {
      repository.findPoolWithGapInputsById.mockResolvedValue(null);
      await expect(service.getPoolById('missing-pool')).rejects.toThrow(NotFoundException);
    });
  });

  describe('getCritical', () => {
    it('returns ONLY pools whose overall status is CRITICAL_SHORTAGE — not the broader SHORTAGE band', async () => {
      // CRITICAL_SHORTAGE: one active employee carrying 140% combined allocation
      // → supply = 100 (1 × 100), demand = 140 (80 + 60), gap = -40,
      // ratio = -40 / 100 = -0.40 — beyond the -25% CRITICAL_SHORTAGE boundary.
      // (NOT a "zero supply, positive demand" fixture: that combination is
      // structurally unreachable through computePoolResourceGap — see
      // classifyResourceGapStatus's "zero-supply edge case" comment — so the
      // genuinely-reachable over-allocation scenario is what's exercised here.)
      const critical = pool({
        id: 'pool-critical',
        employees: [employee({ id: 'e1', allocations: [allocation('80.00'), allocation('60.00')] })],
      });
      // SHORTAGE: supply = 200, demand = 220 → ratio = -0.10 (within -25%, not critical)
      const shortage = pool({
        id: 'pool-shortage',
        employees: [
          employee({ id: 'e2', allocations: [allocation('130.00')] }),
          employee({ id: 'e3', allocations: [allocation('90.00')] }),
        ],
      });
      const balanced = pool({ id: 'pool-balanced', employees: [employee({ id: 'e4', allocations: [allocation('100.00')] })] });
      repository.findPoolsWithGapInputs.mockResolvedValue([critical, shortage, balanced]);

      const report = await service.getCritical();

      expect(report.pools).toHaveLength(1);
      expect(report.pools[0].poolId).toBe('pool-critical');
      expect(report.pools[0].status).toBe('CRITICAL_SHORTAGE');
    });

    it('returns an empty array when no pool is in critical shortage', async () => {
      repository.findPoolsWithGapInputs.mockResolvedValue([pool({ id: 'pool-balanced', employees: [employee({ id: 'e1', allocations: [allocation('100.00')] })] })]);
      const report = await service.getCritical();
      expect(report.pools).toEqual([]);
    });
  });
});
