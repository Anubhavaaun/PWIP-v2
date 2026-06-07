import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  EmployeePoolTreeRecord,
  EmployeeWithActiveAllocationsRecord,
  OrganizationQueryRepository,
  PoolWithActiveAllocationsRecord,
  ProjectWithActiveAllocationsRecord,
  SbgTreeRecord,
} from './organization-query.repository';
import {
  EmployeeAllocationSummary,
  OrganizationTree,
  OrgRefSummary,
  OrgTreeEmployee,
  OrgTreeEmployeePool,
  PoolCapacitySummary,
  ProjectStaffingSummary,
  UtilizationAggregate,
  UtilizationAggregationLevel,
  UtilizationSummary,
} from './organization-query.types';

/** Minimal shape every "active allocation" projection shares — see `ACTIVE_ALLOCATION_SELECT` in the repository. */
interface ActiveAllocationLike {
  id: string;
  allocationPercent: Prisma.Decimal | number;
  employeeId: string;
  projectId: string;
}

/** Minimal shape every "employee with active allocations" projection shares — what every `compute*`/aggregation helper below actually needs. */
interface EmployeeWithAllocationsLike {
  id: string;
  isActive: boolean;
  allocations: ActiveAllocationLike[];
}

/**
 * OrganizationQueryService
 * =============================================================================
 * The Phase 1.3 "Organization Query Layer" — five read-optimized aggregation
 * queries that will become the data source for dashboards, workforce planning,
 * gap analysis, transfer recommendations, and executive reporting (the spec's
 * own framing). No new tables, no schema changes, no business-intelligence
 * calculations beyond the straightforward counts/sums/averages the spec
 * names explicitly — this is a SHAPING layer, not a forecasting one.
 *
 * Every public `get*` method follows the same two-step split, mirroring the
 * `AllocationService` test pattern (mock the repository, assert on computed
 * output): step 1 is a single bulk repository fetch (N+1-proof by
 * construction — see `OrganizationQueryRepository`'s header), step 2 is a
 * PURE `compute*`/`build*`/`aggregate*` function over plain data. Keeping the
 * arithmetic pure and separate from I/O is what lets the spec's required
 * "Organization tree generation / Pool utilization calculations / Project
 * staffing calculations / Employee utilization calculations / Aggregation
 * calculations" tests construct fixtures directly — including raw
 * `Prisma.Decimal` values — without mocking Prisma's query builder at all.
 *
 * Rounding: every percentage in every response is rounded to 2 decimal places
 * via `round2` — `allocationPercent` itself is `@db.Decimal(5,2)`, so anything
 * derived from it should report at the same precision its inputs actually
 * carry; raw floating-point sums (e.g. `33.33 + 33.33 + 33.34`) would
 * otherwise leak binary-fraction noise (`100.00000000000001`) into a read API
 * whose entire purpose is to be a clean, stable foundation for further math.
 * =============================================================================
 */
@Injectable()
export class OrganizationQueryService {
  constructor(private readonly repository: OrganizationQueryRepository) {}

  // ===========================================================================
  // Query 1 — Organization Tree
  // ===========================================================================

  async getOrganizationTree(): Promise<OrganizationTree> {
    const [sbgs, sharedPools] = await Promise.all([
      this.repository.findSbgTree(),
      this.repository.findSharedEmployeePools(),
    ]);
    return this.buildOrganizationTree(sbgs, sharedPools);
  }

  buildOrganizationTree(sbgs: SbgTreeRecord[], sharedPools: EmployeePoolTreeRecord[]): OrganizationTree {
    return {
      sbgs: sbgs.map((sbg) => ({
        id: sbg.id,
        code: sbg.code,
        name: sbg.name,
        isActive: sbg.isActive,
        zics: sbg.zics.map((zic) => ({
          id: zic.id,
          code: zic.code,
          name: zic.name,
          isActive: zic.isActive,
          employeePools: zic.employeePools.map((pool) => this.mapTreePool(pool)),
        })),
      })),
      sharedEmployeePools: sharedPools.map((pool) => this.mapTreePool(pool)),
    };
  }

  private mapTreePool(pool: EmployeePoolTreeRecord): OrgTreeEmployeePool {
    return {
      id: pool.id,
      code: pool.code,
      name: pool.name,
      isActive: pool.isActive,
      employees: pool.employees.map(
        (employee): OrgTreeEmployee => ({
          id: employee.id,
          employeeCode: employee.employeeCode,
          name: employee.name,
          isActive: employee.isActive,
        }),
      ),
    };
  }

  // ===========================================================================
  // Query 2 — Pool Capacity Summary
  // ===========================================================================

  async getPoolCapacitySummary(): Promise<PoolCapacitySummary[]> {
    const pools = await this.repository.findPoolsWithActiveAllocations();
    return pools.map((pool) => this.computePoolCapacitySummary(pool));
  }

  computePoolCapacitySummary(pool: PoolWithActiveAllocationsRecord): PoolCapacitySummary {
    const activeEmployees = pool.employees.filter((employee) => employee.isActive);
    // "Allocated" = holds at least one currently-active allocation. Filtering
    // to ACTIVE employees first (then partitioning into allocated/available)
    // is what makes `allocatedEmployees + availableEmployees === activeEmployees`
    // a clean identity — an inactive employee with a stale active-status
    // allocation would otherwise inflate "allocated" without ever being
    // countable as "available", silently breaking that partition.
    const allocatedEmployees = activeEmployees.filter((employee) => employee.allocations.length > 0);

    return {
      poolId: pool.id,
      poolCode: pool.code,
      poolName: pool.name,
      zic: pool.zic ? toRefSummary(pool.zic) : null,
      totalEmployees: pool.employees.length,
      activeEmployees: activeEmployees.length,
      allocatedEmployees: allocatedEmployees.length,
      availableEmployees: activeEmployees.length - allocatedEmployees.length,
      averageUtilizationPercent: averageUtilizationPercent(activeEmployees),
      isSharedPool: pool.zic === null,
    };
  }

  // ===========================================================================
  // Query 3 — Project Staffing Summary
  // ===========================================================================

  async getProjectStaffingSummary(): Promise<ProjectStaffingSummary[]> {
    const projects = await this.repository.findProjectsWithActiveAllocations();
    return projects.map((project) => this.computeProjectStaffingSummary(project));
  }

  computeProjectStaffingSummary(project: ProjectWithActiveAllocationsRecord): ProjectStaffingSummary {
    const activeAllocations = project.allocations;
    const totalAssignedEmployees = new Set(activeAllocations.map((allocation) => allocation.employeeId)).size;
    const totalAllocationPercent = sumAllocationPercent(activeAllocations);

    return {
      projectId: project.id,
      projectCode: project.code,
      projectName: project.name,
      projectValue: toNumber(project.projectValue),
      status: project.status,
      totalAssignedEmployees,
      activeAllocations: activeAllocations.length,
      totalAllocationPercent: round2(totalAllocationPercent),
      // Mean SIZE of an allocation row — "how big is a typical commitment here".
      averageAllocationPercent: round2(safeDivide(totalAllocationPercent, activeAllocations.length)),
      // Share of assigned people's FULL capacity this project currently holds —
      // "how much of these people does this project have". The two diverge
      // exactly when someone holds >1 active allocation to the same project
      // (e.g. a PRIMARY 60% + a SECONDARY 20% on the same project): that
      // person contributes 80 to `totalAllocationPercent` from TWO rows but
      // counts as only ONE assigned employee — so `allocationUtilizationPercent`
      // (80/1 = 80, "this project occupies 80% of this person") correctly
      // exceeds `averageAllocationPercent` (80/2 = 40, "a typical row here is
      // 40-sized"). Both are real, complementary answers to different questions.
      allocationUtilizationPercent: round2(safeDivide(totalAllocationPercent, totalAssignedEmployees)),
    };
  }

  // ===========================================================================
  // Query 4 — Employee Allocation Summary
  // ===========================================================================

  async getEmployeeAllocationSummary(): Promise<EmployeeAllocationSummary[]> {
    const employees = await this.repository.findEmployeesWithActiveAllocations();
    return employees.map((employee) => this.computeEmployeeAllocationSummary(employee));
  }

  computeEmployeeAllocationSummary(employee: EmployeeWithActiveAllocationsRecord): EmployeeAllocationSummary {
    const totalAllocationPercent = round2(sumAllocationPercent(employee.allocations));

    return {
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      employeeName: employee.name,
      grade: employee.grade ? toRefSummary(employee.grade) : null,
      pool: employee.pool ? toRefSummary(employee.pool) : null,
      activeProjects: new Set(employee.allocations.map((allocation) => allocation.projectId)).size,
      totalAllocationPercent,
      // Identical value, distinct name — see `EmployeeAllocationSummary.utilizationPercent`'s
      // doc comment for why an individual employee has no separate denominator
      // to normalize against (their full capacity literally IS 100%).
      utilizationPercent: totalAllocationPercent,
      overallocated: totalAllocationPercent > 100,
    };
  }

  // ===========================================================================
  // Query 5 — Utilization Summary
  // ===========================================================================

  async getUtilizationSummary(): Promise<UtilizationSummary> {
    const pools = await this.repository.findPoolsWithActiveAllocations();
    return this.computeUtilizationSummary(pools);
  }

  computeUtilizationSummary(pools: PoolWithActiveAllocationsRecord[]): UtilizationSummary {
    // Roll every pool's ACTIVE employees up through its `zic.sbg` chain using
    // Maps keyed by record id — the standard "group by parent, accumulate
    // children" shape, done once in a single pass rather than once per level.
    //
    // Shared pools (`zic === null`) have no SBG/ZIC to roll into. They are
    // included at ORGANIZATION (every employee in the org belongs there) and
    // at EMPLOYEE_POOL (every pool gets its own row, full stop) — but
    // deliberately EXCLUDED from SBG/ZIC rows, because attributing a shared
    // pool's people to any one SBG/ZIC would overstate that unit's real
    // headcount and double-count the same people if rolled into more than
    // one. This mirrors `OrganizationTree.sharedEmployeePools` keeping shared
    // pools out of the SBG→ZIC hierarchy for the same reason: they aren't
    // owned by any single branch, so no single branch should claim them.
    const sbgAccumulators = new Map<string, { ref: OrgRefSummary; employees: EmployeeWithAllocationsLike[] }>();
    const zicAccumulators = new Map<
      string,
      { ref: OrgRefSummary; sbgId: string; employees: EmployeeWithAllocationsLike[] }
    >();
    const allOrganizationEmployees: EmployeeWithAllocationsLike[] = [];
    const poolAggregates: UtilizationAggregate[] = [];

    for (const pool of pools) {
      const activeEmployees = pool.employees.filter((employee) => employee.isActive);
      allOrganizationEmployees.push(...activeEmployees);
      poolAggregates.push(aggregateUtilization('EMPLOYEE_POOL', pool.id, pool.code, pool.name, activeEmployees));

      if (pool.zic) {
        const zic = pool.zic;

        let zicAccumulator = zicAccumulators.get(zic.id);
        if (!zicAccumulator) {
          zicAccumulator = { ref: toRefSummary(zic), sbgId: zic.sbg.id, employees: [] };
          zicAccumulators.set(zic.id, zicAccumulator);
        }
        zicAccumulator.employees.push(...activeEmployees);

        let sbgAccumulator = sbgAccumulators.get(zic.sbg.id);
        if (!sbgAccumulator) {
          sbgAccumulator = { ref: toRefSummary(zic.sbg), employees: [] };
          sbgAccumulators.set(zic.sbg.id, sbgAccumulator);
        }
        sbgAccumulator.employees.push(...activeEmployees);
      }
    }

    const sbgAggregates: UtilizationAggregate[] = [...sbgAccumulators.values()].map((accumulator) =>
      aggregateUtilization('SBG', accumulator.ref.id, accumulator.ref.code, accumulator.ref.name, accumulator.employees),
    );
    const zicAggregates: UtilizationAggregate[] = [...zicAccumulators.values()].map((accumulator) =>
      aggregateUtilization('ZIC', accumulator.ref.id, accumulator.ref.code, accumulator.ref.name, accumulator.employees),
    );
    const organizationAggregate = aggregateUtilization(
      'ORGANIZATION',
      null,
      null,
      'Organization',
      allOrganizationEmployees,
    );

    return {
      organization: organizationAggregate,
      sbgs: sbgAggregates,
      zics: zicAggregates,
      employeePools: poolAggregates,
    };
  }
}

// =============================================================================
// Pure helpers — shared arithmetic primitives, kept free of NestJS/Prisma I/O
// so they (and everything built on them) stay trivially unit-testable.
// =============================================================================

/** Rounds to 2 decimal places — `allocationPercent`'s own DB precision (`@db.Decimal(5,2)`); see the service header for why every derived percentage reports at that same precision rather than leaking float noise. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Normalizes a `Prisma.Decimal | number` to `number` at the query-layer boundary — see `organization-query.types.ts`'s header for why that conversion belongs here, once, rather than in every consumer. */
export function toNumber(value: Prisma.Decimal | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

/** `numerator / denominator`, defined as `0` when the denominator is `0` — the only sane reading of "average size of zero things" / "utilization of zero people", and what keeps every `compute*` method total over empty inputs (a pool/project with no current allocations is a normal, expected state, not an error). */
function safeDivide(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

/** Sums `allocationPercent` across a set of active-allocation projections, converting each `Prisma.Decimal` once at the boundary. */
export function sumAllocationPercent(allocations: ActiveAllocationLike[]): number {
  return allocations.reduce((total, allocation) => total + toNumber(allocation.allocationPercent), 0);
}

/** Maps any `{id, code, name}`-shaped record (SBG/ZIC/GradeMaster/EmployeePool) to the shared `OrgRefSummary` projection — the one normalized "reference to a named, coded org entity" shape every summary query embeds. */
function toRefSummary(record: { id: string; code: string; name: string }): OrgRefSummary {
  return { id: record.id, code: record.code, name: record.name };
}

/**
 * Mean, across a set of (typically active) employees, of each one's summed
 * active-allocation percentage — counting `0` for an employee with no current
 * allocations. This "0-counts" choice is what makes the metric a genuine
 * UTILIZATION read ("on average, how full are this pool's people") rather than
 * an "average commitment size among the already-committed" read, which would
 * silently ignore the very people whose spare capacity the metric exists to
 * surface. `getUtilizationSummary`'s per-level `utilizationPercent` reuses
 * this exact definition (see `aggregateUtilization`) — one shared meaning of
 * "utilization" across both queries, not two subtly different ones.
 */
export function averageUtilizationPercent(employees: EmployeeWithAllocationsLike[]): number {
  if (employees.length === 0) {
    return 0;
  }
  const totalUtilization = employees.reduce(
    (total, employee) => total + sumAllocationPercent(employee.allocations),
    0,
  );
  return round2(safeDivide(totalUtilization, employees.length));
}

/**
 * Builds one `UtilizationAggregate` row for a given level/identity over a set
 * of (already level-scoped, already-active) employees.
 *
 * `employeeCount`/`allocatedCount`/`availableCount` deliberately mirror
 * `computePoolCapacitySummary`'s active/allocated/available partition (same
 * basis — ACTIVE employees only — same "holds ≥1 active allocation" test for
 * "allocated") precisely so the two queries agree when they describe the same
 * population: a single-pool ZIC's `UtilizationAggregate` and that pool's
 * `PoolCapacitySummary` should — and do — report the same three counts.
 *
 * `utilizationPercent` reuses `averageUtilizationPercent` — the same
 * "mean commitment across all in-scope active employees, 0 for the
 * uncommitted" definition `PoolCapacitySummary.averageUtilizationPercent`
 * uses — so "pool capacity" and "utilization summary" describe one
 * organization through one consistent vocabulary, not two.
 */
export function aggregateUtilization(
  level: UtilizationAggregationLevel,
  id: string | null,
  code: string | null,
  name: string,
  employees: EmployeeWithAllocationsLike[],
): UtilizationAggregate {
  const allocatedCount = employees.filter((employee) => employee.allocations.length > 0).length;

  return {
    level,
    id,
    code,
    name,
    employeeCount: employees.length,
    allocatedCount,
    availableCount: employees.length - allocatedCount,
    utilizationPercent: averageUtilizationPercent(employees),
  };
}
