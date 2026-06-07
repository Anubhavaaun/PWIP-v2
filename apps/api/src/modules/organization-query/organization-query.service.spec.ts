import { Prisma } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { OrganizationQueryRepository } from './organization-query.repository';
import {
  OrganizationQueryService,
  aggregateUtilization,
  averageUtilizationPercent,
  round2,
  sumAllocationPercent,
  toNumber,
} from './organization-query.service';

/**
 * OrganizationQueryService — unit tests
 * =============================================================================
 * Mirrors the `AllocationService` pattern: mock `OrganizationQueryRepository`
 * entirely and test PURE calculation logic (`compute*`/`build*`/`aggregate*`
 * and the shared helpers) against hand-crafted fixtures — including raw
 * `Prisma.Decimal` values, exactly as the repository would hand back. This
 * decouples "is the bulk fetch shaped correctly" (a repository/integration
 * concern, unverifiable without a live database — see the file header notes
 * elsewhere on "no live PostgreSQL") from "does the service compute the right
 * numbers given what the repository returns" (a pure-function concern this
 * suite covers exhaustively).
 *
 * Covers every area the spec names: "Organization tree generation, Pool
 * utilization calculations, Project staffing calculations, Employee
 * utilization calculations, Aggregation calculations".
 * =============================================================================
 */
describe('OrganizationQueryService', () => {
  let service: OrganizationQueryService;
  let repository: {
    findSbgTree: jest.Mock;
    findSharedEmployeePools: jest.Mock;
    findPoolsWithActiveAllocations: jest.Mock;
    findProjectsWithActiveAllocations: jest.Mock;
    findEmployeesWithActiveAllocations: jest.Mock;
  };

  const decimal = (value: string | number) => new Prisma.Decimal(value);

  const allocation = (overrides: Partial<{ id: string; allocationPercent: Prisma.Decimal; employeeId: string; projectId: string }> = {}) => ({
    id: 'alloc-default',
    allocationPercent: decimal('40.00'),
    employeeId: 'emp-default',
    projectId: 'project-default',
    ...overrides,
  });

  beforeEach(async () => {
    repository = {
      findSbgTree: jest.fn(),
      findSharedEmployeePools: jest.fn(),
      findPoolsWithActiveAllocations: jest.fn(),
      findProjectsWithActiveAllocations: jest.fn(),
      findEmployeesWithActiveAllocations: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [OrganizationQueryService, { provide: OrganizationQueryRepository, useValue: repository }],
    }).compile();

    service = moduleRef.get(OrganizationQueryService);
  });

  // ===========================================================================
  // Shared helpers
  // ===========================================================================

  describe('helpers', () => {
    it('round2 rounds to 2 decimal places, eliminating binary-fraction noise', () => {
      expect(round2(33.33 + 33.33 + 33.34)).toBe(100);
      expect(round2(1 / 3)).toBe(0.33);
      expect(round2(100)).toBe(100);
    });

    it('toNumber converts both Prisma.Decimal and plain numbers', () => {
      expect(toNumber(decimal('40.00'))).toBe(40);
      expect(toNumber(55)).toBe(55);
    });

    it('sumAllocationPercent sums Decimal allocationPercent values, converting once at the boundary', () => {
      const allocations = [
        allocation({ allocationPercent: decimal('30.00') }),
        allocation({ allocationPercent: decimal('25.50') }),
      ];
      expect(sumAllocationPercent(allocations)).toBe(55.5);
      expect(sumAllocationPercent([])).toBe(0);
    });

    it('averageUtilizationPercent counts 0 for unallocated employees (a true utilization read, not a commitment-size read)', () => {
      const employees = [
        { id: 'e1', isActive: true, allocations: [allocation({ allocationPercent: decimal('80.00') })] },
        { id: 'e2', isActive: true, allocations: [] },
      ];
      // (80 + 0) / 2 = 40 — NOT 80 (which an "average among the allocated" read would wrongly produce)
      expect(averageUtilizationPercent(employees)).toBe(40);
    });

    it('averageUtilizationPercent returns 0 for an empty employee set (no division by zero)', () => {
      expect(averageUtilizationPercent([])).toBe(0);
    });

    it('aggregateUtilization mirrors the pool-capacity active/allocated/available partition', () => {
      const employees = [
        { id: 'e1', isActive: true, allocations: [allocation({ allocationPercent: decimal('50.00') })] },
        { id: 'e2', isActive: true, allocations: [] },
        { id: 'e3', isActive: true, allocations: [allocation({ allocationPercent: decimal('30.00') })] },
      ];
      const aggregate = aggregateUtilization('ZIC', 'zic-1', 'Z1', 'Zone 1', employees);

      expect(aggregate).toEqual({
        level: 'ZIC',
        id: 'zic-1',
        code: 'Z1',
        name: 'Zone 1',
        employeeCount: 3,
        allocatedCount: 2,
        availableCount: 1,
        // (50 + 0 + 30) / 3 = 26.666... → 26.67
        utilizationPercent: 26.67,
      });
      // allocated + available cleanly partitions employeeCount
      expect(aggregate.allocatedCount + aggregate.availableCount).toBe(aggregate.employeeCount);
    });
  });

  // ===========================================================================
  // Query 1 — Organization Tree generation
  // ===========================================================================

  describe('buildOrganizationTree', () => {
    const emp = (id: string, code: string, isActive = true) => ({ id, employeeCode: code, name: `Employee ${code}`, isActive });
    const pool = (id: string, code: string, employees: ReturnType<typeof emp>[] = [], isActive = true) => ({
      id,
      code,
      name: `Pool ${code}`,
      isActive,
      employees,
    });

    it('nests SBG → ZIC → EmployeePool → Employee, preserving ids/names/codes/active flags', () => {
      const sbgs = [
        {
          id: 'sbg-1',
          code: 'S1',
          name: 'SBG One',
          isActive: true,
          zics: [
            {
              id: 'zic-1',
              code: 'Z1',
              name: 'Zone 1',
              isActive: true,
              employeePools: [pool('pool-1', 'P1', [emp('emp-1', 'E001'), emp('emp-2', 'E002', false)])],
            },
          ],
        },
      ];

      const tree = service.buildOrganizationTree(sbgs as any, []);

      expect(tree.sbgs).toHaveLength(1);
      expect(tree.sbgs[0]).toMatchObject({ id: 'sbg-1', code: 'S1', name: 'SBG One', isActive: true });
      expect(tree.sbgs[0].zics[0]).toMatchObject({ id: 'zic-1', code: 'Z1', name: 'Zone 1', isActive: true });
      expect(tree.sbgs[0].zics[0].employeePools[0]).toMatchObject({ id: 'pool-1', code: 'P1', name: 'Pool P1', isActive: true });
      expect(tree.sbgs[0].zics[0].employeePools[0].employees).toEqual([
        { id: 'emp-1', employeeCode: 'E001', name: 'Employee E001', isActive: true },
        { id: 'emp-2', employeeCode: 'E002', name: 'Employee E002', isActive: false },
      ]);
    });

    it('surfaces shared (zicId === null) pools in their own top-level array, not nested under any SBG/ZIC', () => {
      const sharedPools = [pool('shared-1', 'SHARED', [emp('emp-9', 'E009')])];

      const tree = service.buildOrganizationTree([], sharedPools as any);

      expect(tree.sbgs).toEqual([]);
      expect(tree.sharedEmployeePools).toHaveLength(1);
      expect(tree.sharedEmployeePools[0]).toMatchObject({ id: 'shared-1', code: 'SHARED' });
      expect(tree.sharedEmployeePools[0].employees[0]).toEqual({
        id: 'emp-9',
        employeeCode: 'E009',
        name: 'Employee E009',
        isActive: true,
      });
    });

    it('getOrganizationTree wires the repository fetches into the builder (N+1-proof: exactly one call per source)', async () => {
      repository.findSbgTree.mockResolvedValue([]);
      repository.findSharedEmployeePools.mockResolvedValue([]);

      const tree = await service.getOrganizationTree();

      expect(repository.findSbgTree).toHaveBeenCalledTimes(1);
      expect(repository.findSharedEmployeePools).toHaveBeenCalledTimes(1);
      expect(tree).toEqual({ sbgs: [], sharedEmployeePools: [] });
    });
  });

  // ===========================================================================
  // Query 2 — Pool capacity / utilization calculations
  // ===========================================================================

  describe('computePoolCapacitySummary', () => {
    const zicRef = { id: 'zic-1', code: 'Z1', name: 'Zone 1', sbg: { id: 'sbg-1', code: 'S1', name: 'SBG One' } };

    it('partitions active employees into allocated/available and computes average utilization (counting 0 for the unallocated)', () => {
      const poolRecord = {
        id: 'pool-1',
        code: 'P1',
        name: 'Pool One',
        isActive: true,
        zic: zicRef,
        employees: [
          { id: 'e1', isActive: true, allocations: [allocation({ allocationPercent: decimal('60.00') })] },
          { id: 'e2', isActive: true, allocations: [] },
          { id: 'e3', isActive: false, allocations: [allocation({ allocationPercent: decimal('100.00') })] }, // inactive — excluded entirely
        ],
      };

      const summary = service.computePoolCapacitySummary(poolRecord as any);

      expect(summary.totalEmployees).toBe(3);
      expect(summary.activeEmployees).toBe(2);
      expect(summary.allocatedEmployees).toBe(1);
      expect(summary.availableEmployees).toBe(1);
      // (60 + 0) / 2 = 30 — the inactive employee's 100% never enters the average
      expect(summary.averageUtilizationPercent).toBe(30);
      expect(summary.zic).toEqual({ id: 'zic-1', code: 'Z1', name: 'Zone 1' });
      expect(summary.isSharedPool).toBe(false);
    });

    it('flags zicId === null pools as shared, with a null zic reference', () => {
      const poolRecord = {
        id: 'pool-shared',
        code: 'SHARED',
        name: 'Shared Pool',
        isActive: true,
        zic: null,
        employees: [],
      };

      const summary = service.computePoolCapacitySummary(poolRecord as any);

      expect(summary.isSharedPool).toBe(true);
      expect(summary.zic).toBeNull();
    });

    it('sums MULTIPLE active allocations per employee into that employee’s utilization contribution', () => {
      const poolRecord = {
        id: 'pool-2',
        code: 'P2',
        name: 'Pool Two',
        isActive: true,
        zic: zicRef,
        employees: [
          {
            id: 'e1',
            isActive: true,
            allocations: [
              allocation({ id: 'a', allocationPercent: decimal('50.00') }),
              allocation({ id: 'b', allocationPercent: decimal('40.00') }),
            ],
          },
        ],
      };

      const summary = service.computePoolCapacitySummary(poolRecord as any);

      expect(summary.allocatedEmployees).toBe(1);
      expect(summary.averageUtilizationPercent).toBe(90); // (50 + 40) / 1
    });

    it('reports zero-employee pools cleanly (no division by zero)', () => {
      const summary = service.computePoolCapacitySummary({
        id: 'pool-empty',
        code: 'EMPTY',
        name: 'Empty Pool',
        isActive: true,
        zic: zicRef,
        employees: [],
      } as any);

      expect(summary).toMatchObject({
        totalEmployees: 0,
        activeEmployees: 0,
        allocatedEmployees: 0,
        availableEmployees: 0,
        averageUtilizationPercent: 0,
      });
    });
  });

  // ===========================================================================
  // Query 3 — Project staffing calculations
  // ===========================================================================

  describe('computeProjectStaffingSummary', () => {
    const baseProject = {
      id: 'project-1',
      code: 'PRJ-001',
      name: 'Project One',
      projectValue: decimal('1500000.00'),
      status: 'ACTIVE',
    };

    it('computes distinct-employee counts and the three percentage metrics from active allocations', () => {
      const project = {
        ...baseProject,
        allocations: [
          allocation({ id: 'a1', employeeId: 'emp-1', allocationPercent: decimal('60.00') }),
          allocation({ id: 'a2', employeeId: 'emp-2', allocationPercent: decimal('40.00') }),
        ],
      };

      const summary = service.computeProjectStaffingSummary(project as any);

      expect(summary.projectId).toBe('project-1');
      expect(summary.projectCode).toBe('PRJ-001');
      expect(summary.projectName).toBe('Project One');
      expect(summary.projectValue).toBe(1500000);
      expect(summary.status).toBe('ACTIVE');
      expect(summary.totalAssignedEmployees).toBe(2);
      expect(summary.activeAllocations).toBe(2);
      expect(summary.totalAllocationPercent).toBe(100);
      expect(summary.averageAllocationPercent).toBe(50); // 100 / 2 rows
      expect(summary.allocationUtilizationPercent).toBe(50); // 100 / 2 distinct employees — equal here
    });

    it('diverges averageAllocationPercent from allocationUtilizationPercent when one employee holds multiple allocations on the same project', () => {
      const project = {
        ...baseProject,
        allocations: [
          allocation({ id: 'a1', employeeId: 'emp-1', allocationPercent: decimal('60.00') }),
          allocation({ id: 'a2', employeeId: 'emp-1', allocationPercent: decimal('20.00') }), // same employee, second row
        ],
      };

      const summary = service.computeProjectStaffingSummary(project as any);

      expect(summary.totalAssignedEmployees).toBe(1); // distinct
      expect(summary.activeAllocations).toBe(2); // rows
      expect(summary.totalAllocationPercent).toBe(80);
      expect(summary.averageAllocationPercent).toBe(40); // 80 / 2 rows — "typical row size"
      expect(summary.allocationUtilizationPercent).toBe(80); // 80 / 1 distinct employee — "how much of this person we hold"
      expect(summary.allocationUtilizationPercent).toBeGreaterThan(summary.averageAllocationPercent);
    });

    it('reports zero-allocation projects cleanly (no division by zero)', () => {
      const summary = service.computeProjectStaffingSummary({ ...baseProject, allocations: [] } as any);

      expect(summary).toMatchObject({
        totalAssignedEmployees: 0,
        activeAllocations: 0,
        totalAllocationPercent: 0,
        averageAllocationPercent: 0,
        allocationUtilizationPercent: 0,
      });
    });

    it('converts projectValue from Prisma.Decimal to a plain number at the boundary', () => {
      const summary = service.computeProjectStaffingSummary({ ...baseProject, projectValue: decimal('250000.50'), allocations: [] } as any);
      expect(summary.projectValue).toBe(250000.5);
      expect(typeof summary.projectValue).toBe('number');
    });
  });

  // ===========================================================================
  // Query 4 — Employee utilization calculations
  // ===========================================================================

  describe('computeEmployeeAllocationSummary', () => {
    const baseEmployee = {
      id: 'emp-1',
      employeeCode: 'E001',
      name: 'Jane Doe',
      grade: { id: 'grade-1', code: 'G1', name: 'Grade One' },
      pool: { id: 'pool-1', code: 'P1', name: 'Pool One' },
    };

    it('sums active allocation percentages into totalAllocationPercent, mirrored exactly as utilizationPercent', () => {
      const employee = {
        ...baseEmployee,
        allocations: [
          allocation({ id: 'a1', projectId: 'proj-1', allocationPercent: decimal('50.00') }),
          allocation({ id: 'a2', projectId: 'proj-2', allocationPercent: decimal('30.00') }),
        ],
      };

      const summary = service.computeEmployeeAllocationSummary(employee as any);

      expect(summary.activeProjects).toBe(2);
      expect(summary.totalAllocationPercent).toBe(80);
      expect(summary.utilizationPercent).toBe(summary.totalAllocationPercent);
      expect(summary.overallocated).toBe(false);
      expect(summary.grade).toEqual({ id: 'grade-1', code: 'G1', name: 'Grade One' });
      expect(summary.pool).toEqual({ id: 'pool-1', code: 'P1', name: 'Pool One' });
    });

    it('flags overallocated strictly when the sum exceeds 100 — exactly 100 is NOT overallocated', () => {
      const exactly100 = service.computeEmployeeAllocationSummary({
        ...baseEmployee,
        allocations: [allocation({ allocationPercent: decimal('100.00') })],
      } as any);
      expect(exactly100.totalAllocationPercent).toBe(100);
      expect(exactly100.overallocated).toBe(false);

      const over100 = service.computeEmployeeAllocationSummary({
        ...baseEmployee,
        allocations: [
          allocation({ id: 'a1', projectId: 'proj-1', allocationPercent: decimal('70.00') }),
          allocation({ id: 'a2', projectId: 'proj-2', allocationPercent: decimal('40.00') }),
        ],
      } as any);
      expect(over100.totalAllocationPercent).toBe(110);
      expect(over100.overallocated).toBe(true);
    });

    it('counts DISTINCT projects even when multiple allocations target the same project', () => {
      const employee = {
        ...baseEmployee,
        allocations: [
          allocation({ id: 'a1', projectId: 'proj-1', allocationPercent: decimal('30.00') }),
          allocation({ id: 'a2', projectId: 'proj-1', allocationPercent: decimal('20.00') }),
        ],
      };

      const summary = service.computeEmployeeAllocationSummary(employee as any);

      expect(summary.activeProjects).toBe(1);
      expect(summary.totalAllocationPercent).toBe(50);
    });

    it('reports an unallocated employee cleanly (zeros, not overallocated, no division by zero)', () => {
      const summary = service.computeEmployeeAllocationSummary({ ...baseEmployee, allocations: [] } as any);

      expect(summary).toMatchObject({
        activeProjects: 0,
        totalAllocationPercent: 0,
        utilizationPercent: 0,
        overallocated: false,
      });
    });
  });

  // ===========================================================================
  // Query 5 — Aggregation calculations (Organization / SBG / ZIC / Pool)
  // ===========================================================================

  describe('computeUtilizationSummary', () => {
    const sbgRef = (id: string, code: string) => ({ id, code, name: `SBG ${code}` });
    const zicRef = (id: string, code: string, sbg: { id: string; code: string; name: string }) => ({
      id,
      code,
      name: `Zone ${code}`,
      sbg,
    });
    const empWithAlloc = (id: string, percent: string | null, isActive = true) => ({
      id,
      isActive,
      allocations: percent === null ? [] : [allocation({ allocationPercent: decimal(percent) })],
    });

    it('rolls ZIC-owned pools up through zic → sbg, keeping shared pools out of SBG/ZIC rows but in ORGANIZATION and EMPLOYEE_POOL rows', () => {
      const sbg1 = sbgRef('sbg-1', 'S1');
      const zic1 = zicRef('zic-1', 'Z1', sbg1);

      const pools = [
        {
          id: 'pool-1',
          code: 'P1',
          name: 'Pool One',
          isActive: true,
          zic: zic1,
          employees: [empWithAlloc('e1', '80.00'), empWithAlloc('e2', null)],
        },
        {
          id: 'pool-shared',
          code: 'SHARED',
          name: 'Shared Pool',
          isActive: true,
          zic: null,
          employees: [empWithAlloc('e3', '50.00')],
        },
      ];

      const summary = service.computeUtilizationSummary(pools as any);

      // ORGANIZATION includes everyone — ZIC-owned AND shared
      expect(summary.organization).toMatchObject({
        level: 'ORGANIZATION',
        id: null,
        code: null,
        employeeCount: 3,
        allocatedCount: 2,
        availableCount: 1,
      });
      // (80 + 0 + 50) / 3 = 43.333... → 43.33
      expect(summary.organization.utilizationPercent).toBe(43.33);

      // SBG/ZIC rows reflect ONLY the ZIC-owned pool — shared pool excluded
      expect(summary.sbgs).toHaveLength(1);
      expect(summary.sbgs[0]).toMatchObject({ level: 'SBG', id: 'sbg-1', code: 'S1', employeeCount: 2, allocatedCount: 1, availableCount: 1 });
      expect(summary.zics).toHaveLength(1);
      expect(summary.zics[0]).toMatchObject({ level: 'ZIC', id: 'zic-1', code: 'Z1', employeeCount: 2, allocatedCount: 1, availableCount: 1 });

      // EMPLOYEE_POOL rows include every pool — ZIC-owned AND shared
      expect(summary.employeePools).toHaveLength(2);
      expect(summary.employeePools.map((p) => p.id)).toEqual(['pool-1', 'pool-shared']);
    });

    it('aggregates employees from MULTIPLE pools under the same ZIC/SBG into one combined row each', () => {
      const sbg1 = sbgRef('sbg-1', 'S1');
      const zic1 = zicRef('zic-1', 'Z1', sbg1);

      const pools = [
        { id: 'pool-1', code: 'P1', name: 'Pool One', isActive: true, zic: zic1, employees: [empWithAlloc('e1', '60.00')] },
        { id: 'pool-2', code: 'P2', name: 'Pool Two', isActive: true, zic: zic1, employees: [empWithAlloc('e2', '40.00')] },
      ];

      const summary = service.computeUtilizationSummary(pools as any);

      expect(summary.zics).toHaveLength(1);
      expect(summary.zics[0]).toMatchObject({ id: 'zic-1', employeeCount: 2, allocatedCount: 2, availableCount: 0 });
      expect(summary.zics[0].utilizationPercent).toBe(50); // (60 + 40) / 2
      expect(summary.sbgs).toHaveLength(1);
      expect(summary.sbgs[0]).toMatchObject({ id: 'sbg-1', employeeCount: 2 });
    });

    it('aggregates multiple ZICs under the same SBG into one combined SBG row', () => {
      const sbg1 = sbgRef('sbg-1', 'S1');
      const zic1 = zicRef('zic-1', 'Z1', sbg1);
      const zic2 = zicRef('zic-2', 'Z2', sbg1);

      const pools = [
        { id: 'pool-1', code: 'P1', name: 'Pool One', isActive: true, zic: zic1, employees: [empWithAlloc('e1', '100.00')] },
        { id: 'pool-2', code: 'P2', name: 'Pool Two', isActive: true, zic: zic2, employees: [empWithAlloc('e2', null)] },
      ];

      const summary = service.computeUtilizationSummary(pools as any);

      expect(summary.zics).toHaveLength(2);
      expect(summary.sbgs).toHaveLength(1);
      // e1 holds an active (100%) allocation row → allocated; e2 holds none → available.
      // (Note: "allocated" means "holds ≥1 active allocation row", independent of its
      // percentage — a 0%-allocation row would still count as allocated. Using `null`
      // here, not '0.00', is what actually produces an "available" employee.)
      expect(summary.sbgs[0]).toMatchObject({ id: 'sbg-1', employeeCount: 2, allocatedCount: 1, availableCount: 1 });
    });

    it('excludes inactive employees from every level’s counts', () => {
      const sbg1 = sbgRef('sbg-1', 'S1');
      const zic1 = zicRef('zic-1', 'Z1', sbg1);

      const pools = [
        {
          id: 'pool-1',
          code: 'P1',
          name: 'Pool One',
          isActive: true,
          zic: zic1,
          employees: [empWithAlloc('e1', '80.00', true), empWithAlloc('e2', '100.00', false)],
        },
      ];

      const summary = service.computeUtilizationSummary(pools as any);

      expect(summary.organization.employeeCount).toBe(1);
      expect(summary.zics[0].employeeCount).toBe(1);
      expect(summary.employeePools[0].employeeCount).toBe(1);
    });

    it('handles an empty organization cleanly — a single ORGANIZATION row with all-zero metrics, no SBG/ZIC/pool rows', () => {
      const summary = service.computeUtilizationSummary([]);

      expect(summary.organization).toEqual({
        level: 'ORGANIZATION',
        id: null,
        code: null,
        name: 'Organization',
        employeeCount: 0,
        allocatedCount: 0,
        availableCount: 0,
        utilizationPercent: 0,
      });
      expect(summary.sbgs).toEqual([]);
      expect(summary.zics).toEqual([]);
      expect(summary.employeePools).toEqual([]);
    });
  });

  // ===========================================================================
  // Public get* wiring — repository call shape (kept thin; arithmetic is
  // covered exhaustively above against the pure compute* methods)
  // ===========================================================================

  describe('public getters', () => {
    it('getPoolCapacitySummary fetches once and maps every pool through computePoolCapacitySummary', async () => {
      const poolRecord = { id: 'pool-1', code: 'P1', name: 'Pool One', isActive: true, zic: null, employees: [] };
      repository.findPoolsWithActiveAllocations.mockResolvedValue([poolRecord]);

      const result = await service.getPoolCapacitySummary();

      expect(repository.findPoolsWithActiveAllocations).toHaveBeenCalledTimes(1);
      expect(result).toEqual([service.computePoolCapacitySummary(poolRecord as any)]);
    });

    it('getProjectStaffingSummary fetches once and maps every project through computeProjectStaffingSummary', async () => {
      const projectRecord = { id: 'project-1', code: 'PRJ-1', name: 'P1', projectValue: decimal('1.00'), status: 'ACTIVE', allocations: [] };
      repository.findProjectsWithActiveAllocations.mockResolvedValue([projectRecord]);

      const result = await service.getProjectStaffingSummary();

      expect(repository.findProjectsWithActiveAllocations).toHaveBeenCalledTimes(1);
      expect(result).toEqual([service.computeProjectStaffingSummary(projectRecord as any)]);
    });

    it('getEmployeeAllocationSummary fetches once and maps every employee through computeEmployeeAllocationSummary', async () => {
      const employeeRecord = { id: 'emp-1', employeeCode: 'E001', name: 'Jane', grade: null, pool: null, allocations: [] };
      repository.findEmployeesWithActiveAllocations.mockResolvedValue([employeeRecord]);

      const result = await service.getEmployeeAllocationSummary();

      expect(repository.findEmployeesWithActiveAllocations).toHaveBeenCalledTimes(1);
      expect(result).toEqual([service.computeEmployeeAllocationSummary(employeeRecord as any)]);
    });

    it('getUtilizationSummary fetches the SAME pool dataset getPoolCapacitySummary uses (one shared source for two views)', async () => {
      repository.findPoolsWithActiveAllocations.mockResolvedValue([]);

      await service.getUtilizationSummary();

      expect(repository.findPoolsWithActiveAllocations).toHaveBeenCalledTimes(1);
    });
  });
});
