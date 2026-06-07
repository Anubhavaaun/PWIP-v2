import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TERMINAL_ALLOCATION_STATUSES } from '../organization/allocation/allocation.repository';

/**
 * OrganizationQueryRepository
 * =============================================================================
 * Read-only data-access layer for the Phase 1.3 "Organization Query Layer".
 *
 * This is NOT a thin per-entity wrapper like the Phase 1.2 repositories —
 * each method here is a deliberately-shaped, N+1-avoiding bulk fetch that
 * hands `OrganizationQueryService` exactly the nested shape its calculations
 * need, in one (or two, for the tree's shared pools) round trip. Prisma's
 * nested `select` does the join server-side; we never loop-and-query.
 *
 * `ACTIVE_ALLOCATION_FILTER` is shared by every method that needs "this
 * employee/project's currently-occupying allocations" — it is the read-side
 * mirror of `TERMINAL_ALLOCATION_STATUSES` (imported from `AllocationRepository`,
 * the single source of truth for "which statuses no longer occupy capacity";
 * see that file's header for the rationale this repository inherits verbatim).
 * =============================================================================
 */
const ACTIVE_ALLOCATION_FILTER = { status: { notIn: TERMINAL_ALLOCATION_STATUSES } } as const;

/** Allocation projection shared by every "active allocations" nested-select below — just enough for the service's arithmetic, never the full row. */
const ACTIVE_ALLOCATION_SELECT = {
  where: ACTIVE_ALLOCATION_FILTER,
  select: {
    id: true,
    allocationPercent: true,
    employeeId: true,
    projectId: true,
  },
} as const;

export type SbgTreeRecord = Prisma.SBGGetPayload<{
  select: {
    id: true;
    code: true;
    name: true;
    isActive: true;
    zics: {
      select: {
        id: true;
        code: true;
        name: true;
        isActive: true;
        employeePools: {
          select: {
            id: true;
            code: true;
            name: true;
            isActive: true;
            employees: {
              select: { id: true; employeeCode: true; name: true; isActive: true };
            };
          };
        };
      };
    };
  };
}>;

export type EmployeePoolTreeRecord = SbgTreeRecord['zics'][number]['employeePools'][number];

export type PoolWithActiveAllocationsRecord = Prisma.EmployeePoolGetPayload<{
  select: {
    id: true;
    code: true;
    name: true;
    isActive: true;
    zic: {
      select: {
        id: true;
        code: true;
        name: true;
        sbg: { select: { id: true; code: true; name: true } };
      };
    };
    employees: {
      select: {
        id: true;
        isActive: true;
        allocations: { select: { id: true; allocationPercent: true; employeeId: true; projectId: true } };
      };
    };
  };
}>;

export type ProjectWithActiveAllocationsRecord = Prisma.ProjectGetPayload<{
  select: {
    id: true;
    code: true;
    name: true;
    projectValue: true;
    status: true;
    allocations: { select: { id: true; allocationPercent: true; employeeId: true; projectId: true } };
  };
}>;

export type EmployeeWithActiveAllocationsRecord = Prisma.EmployeeGetPayload<{
  select: {
    id: true;
    employeeCode: true;
    name: true;
    grade: { select: { id: true; code: true; name: true } };
    pool: { select: { id: true; code: true; name: true } };
    allocations: { select: { id: true; allocationPercent: true; employeeId: true; projectId: true } };
  };
}>;

@Injectable()
export class OrganizationQueryRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Query 1 (part A) — every SBG with its full `zics → employeePools →
   * employees` chain, in a SINGLE query via nested `select`. This is the
   * textbook N+1 trap (org tree = SBG×ZIC×Pool×Employee) collapsed into one
   * round trip; Prisma emits the joins, we just shape the `select`.
   */
  async findSbgTree(): Promise<SbgTreeRecord[]> {
    return this.prisma.sBG.findMany({
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        isActive: true,
        zics: {
          orderBy: { code: 'asc' },
          select: {
            id: true,
            code: true,
            name: true,
            isActive: true,
            employeePools: {
              orderBy: { code: 'asc' },
              select: {
                id: true,
                code: true,
                name: true,
                isActive: true,
                employees: {
                  orderBy: { employeeCode: 'asc' },
                  select: { id: true, employeeCode: true, name: true, isActive: true },
                },
              },
            },
          },
        },
      },
    });
  }

  /**
   * Query 1 (part B) — pools with `zicId: null`, i.e. "shared, organization-
   * wide" pools (see `OrganizationTree.sharedEmployeePools`'s doc comment for
   * why these can't live inside the SBG branch `findSbgTree` returns). A
   * second query is unavoidable here — they are, by definition, outside the
   * SBG→ZIC subtree the first query walks — but it is still exactly one query,
   * with the same nested-employees `select` shape, so no N+1 risk is introduced.
   */
  async findSharedEmployeePools(): Promise<EmployeePoolTreeRecord[]> {
    return this.prisma.employeePool.findMany({
      where: { zicId: null },
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        isActive: true,
        employees: {
          orderBy: { employeeCode: 'asc' },
          select: { id: true, employeeCode: true, name: true, isActive: true },
        },
      },
    });
  }

  /**
   * Query 2 + Query 5 — every EmployeePool (shared or ZIC-owned) with its
   * `zic.sbg` chain (for utilization roll-ups) and every employee's currently-
   * ACTIVE allocations (for both pool capacity and utilization math). One
   * query serves both `getPoolCapacitySummary` and `getUtilizationSummary` —
   * they are, after all, the same underlying "people and their current
   * commitments, grouped by pool" data, viewed through two different lenses.
   */
  async findPoolsWithActiveAllocations(): Promise<PoolWithActiveAllocationsRecord[]> {
    return this.prisma.employeePool.findMany({
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        isActive: true,
        zic: {
          select: {
            id: true,
            code: true,
            name: true,
            sbg: { select: { id: true, code: true, name: true } },
          },
        },
        employees: {
          select: {
            id: true,
            isActive: true,
            allocations: ACTIVE_ALLOCATION_SELECT,
          },
        },
      },
    });
  }

  /**
   * Query 3 — every Project with its currently-ACTIVE allocations (each
   * carrying `employeeId` so the service can derive `totalAssignedEmployees`
   * as a distinct-employee count without a further query).
   */
  async findProjectsWithActiveAllocations(): Promise<ProjectWithActiveAllocationsRecord[]> {
    return this.prisma.project.findMany({
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        projectValue: true,
        status: true,
        allocations: ACTIVE_ALLOCATION_SELECT,
      },
    });
  }

  /**
   * Query 4 — every Employee with `grade`, `pool`, and currently-ACTIVE
   * allocations (each carrying `projectId` so the service can derive
   * `activeProjects` as a distinct-project count without a further query).
   */
  async findEmployeesWithActiveAllocations(): Promise<EmployeeWithActiveAllocationsRecord[]> {
    return this.prisma.employee.findMany({
      orderBy: { employeeCode: 'asc' },
      select: {
        id: true,
        employeeCode: true,
        name: true,
        grade: { select: { id: true, code: true, name: true } },
        pool: { select: { id: true, code: true, name: true } },
        allocations: ACTIVE_ALLOCATION_SELECT,
      },
    });
  }
}
