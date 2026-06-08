import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TERMINAL_ALLOCATION_STATUSES } from '../organization/allocation/allocation.repository';

/**
 * ACTIVE_ALLOCATION_SELECT — the read-side mirror of `OrganizationQueryRepository`'s
 * identically-named/-shaped constant (see its header for the full rationale,
 * which applies here verbatim): "currently-occupying allocation" is defined as
 * "status NOT IN the terminal set", imported from `AllocationRepository`
 * (`TERMINAL_ALLOCATION_STATUSES`) — the single source of truth for that
 * vocabulary — never re-derived or hand-listed here.
 *
 * Deliberately NOT imported from `organization-query.repository` — the same
 * "small, intentional duplication, one cohesive concern per module, no
 * sibling-repository reach-across" posture `TransferIntelligenceQueryRepository`
 * documents for its own near-identical projections (see its header: "queries
 * `TransferRequest`/`Employee`/`EmployeePool` directly... the SAME posture
 * `OrganizationQueryRepository` documents... reads raw Prisma, even across
 * entities owned by sibling domain modules"). A query layer is exactly the
 * kind of module that legitimately re-states this one small constant rather
 * than import a whole sibling repository for it.
 */
const ACTIVE_ALLOCATION_FILTER = { status: { notIn: TERMINAL_ALLOCATION_STATUSES } } as const;

const ACTIVE_ALLOCATION_SELECT = {
  where: ACTIVE_ALLOCATION_FILTER,
  select: {
    id: true,
    allocationPercent: true,
    employeeId: true,
    projectId: true,
  },
} as const;

/**
 * One `EmployeePool` with exactly what `ResourceGapService.computePoolResourceGap`
 * needs: its `zic` reference (for `zic`/`isSharedPool` — mirrors
 * `PoolWithActiveAllocationsRecord.zic`), and every employee's `isActive`,
 * `grade.isPlanningFocus` (the one column `OrganizationQueryRepository`'s
 * "active allocations" projections never needed — THIS engine's "Required/
 * Available PLANNING-FOCUS employees" triad is the first read-side consumer
 * of it), and currently-active allocations (for both demand-side headcount
 * and capacity arithmetic — see `ACTIVE_ALLOCATION_SELECT`).
 *
 * One bulk fetch backs all FOUR `/resource-gap/*` routes — `getSummary`/
 * `getPools`/`getPoolById`/`getCritical` are four different SHAPINGS of the
 * exact same per-pool gap analysis, never four different queries (the same
 * "one query, several lenses" discipline `findPoolsWithActiveAllocations`
 * documents for `getPoolCapacitySummary`/`getUtilizationSummary`).
 */
export type PoolWithGapInputsRecord = Prisma.EmployeePoolGetPayload<{
  select: {
    id: true;
    code: true;
    name: true;
    zic: { select: { id: true; code: true; name: true } };
    employees: {
      select: {
        id: true;
        isActive: true;
        grade: { select: { id: true; isPlanningFocus: true } };
        allocations: { select: { id: true; allocationPercent: true; employeeId: true; projectId: true } };
      };
    };
  };
}>;

/**
 * ResourceGapRepository
 * =============================================================================
 * Read-only data-access layer for the Phase 4.1 "Resource Gap Engine
 * Foundation" — structurally the newest sibling of `OrganizationQueryRepository`/
 * `TransferIntelligenceQueryRepository`: ONE deliberately-shaped, N+1-proof
 * bulk fetch (`findPoolsWithGapInputs`), plus the single by-id lookup
 * `GET /resource-gap/pools/:poolId` needs, handing `ResourceGapService`
 * exactly the nested projection its demand/supply/gap arithmetic requires —
 * never a thin per-entity wrapper, never a loop-and-query.
 *
 * Queries `EmployeePool`/`Employee`/`Allocation` directly via `PrismaService`
 * — the SAME "a query layer reads raw Prisma, even across entities owned by
 * sibling domain modules" posture both `OrganizationQueryRepository` and
 * `TransferIntelligenceQueryRepository` document in their own headers (the
 * latter explicitly: "the SAME posture `OrganizationQueryRepository`
 * documents... it queries `SBG`/`ZIC`/`EmployeePool`/`Employee`/`Project`
 * directly rather than injecting five sibling repositories").
 *
 * Filtered to currently-ACTIVE (non-terminal) allocations, and reasoning over
 * ACTIVE employees only — a CURRENT-STATE capacity read, the same basis
 * `OrganizationQueryRepository.findPoolsWithActiveAllocations` uses for
 * `PoolCapacitySummary`/`UtilizationSummary` (contrast `TransferIntelligence
 * QueryRepository`'s deliberate absence of such filtering on its HISTORY
 * views — "which pools has transfer activity ever touched" is a different
 * question from "what can this pool supply RIGHT NOW", and this engine is
 * unambiguously the latter).
 * =============================================================================
 */
@Injectable()
export class ResourceGapRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Bulk fetch — every `EmployeePool`, its `zic` reference, and every one of
   * its employees with `grade.isPlanningFocus` and currently-active
   * allocations nested in the SAME query (Prisma's join, not N+1). Backs
   * `getSummary`/`getPools`/`getCritical` — three views, one fetch.
   */
  async findPoolsWithGapInputs(): Promise<PoolWithGapInputsRecord[]> {
    return this.prisma.employeePool.findMany({
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        zic: { select: { id: true, code: true, name: true } },
        employees: {
          select: {
            id: true,
            isActive: true,
            grade: { select: { id: true, isPlanningFocus: true } },
            allocations: ACTIVE_ALLOCATION_SELECT,
          },
        },
      },
    });
  }

  /**
   * The `GET /resource-gap/pools/:poolId` lookup — identical projection,
   * narrowed to one pool by id. A SEPARATE query (not a filter over the bulk
   * fetch's results) for the same reason `TransferIntelligenceQueryRepository.
   * findEmployeeRefById` is one: "does this id exist at all" is a question the
   * database answers in one indexed lookup far more cheaply than fetching
   * (and discarding) every other pool's full nested graph to find out.
   */
  async findPoolWithGapInputsById(poolId: string): Promise<PoolWithGapInputsRecord | null> {
    return this.prisma.employeePool.findUnique({
      where: { id: poolId },
      select: {
        id: true,
        code: true,
        name: true,
        zic: { select: { id: true, code: true, name: true } },
        employees: {
          select: {
            id: true,
            isActive: true,
            grade: { select: { id: true, isPlanningFocus: true } },
            allocations: ACTIVE_ALLOCATION_SELECT,
          },
        },
      },
    });
  }
}
