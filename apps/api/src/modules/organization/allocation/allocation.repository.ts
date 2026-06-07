import { Injectable } from '@nestjs/common';
import { Allocation, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/** Statuses that no longer occupy any of an employee's capacity — excluded from overlap/cap calculations. See `AllocationService`'s header for the full rationale. */
export const TERMINAL_ALLOCATION_STATUSES = ['CANCELLED', 'COMPLETED'];

/**
 * AllocationRepository
 * =============================================================================
 * Thin Prisma data-access layer for `Allocation`.
 *
 * `findOverlapping` is the one query this entity needs that none of its
 * siblings do — it backs `AllocationService`'s combined "overlap defines
 * concurrency, concurrency must not sum past 100%" check (Risk 6.1; see the
 * service header for the full algorithm). Two ranges `[a, b)`/`[c, d)`
 * overlap iff `a < d && c < b` — the classic half-open interval test, applied
 * here with `effectiveTo: null` (open-ended) treated as `+infinity` (i.e.
 * "no upper bound to compare against" ⇒ always satisfies its half of the
 * test). `excludeId` lets `update` exclude the row being revised from its own
 * overlap check — without it, every update would "overlap itself".
 * =============================================================================
 */
@Injectable()
export class AllocationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.AllocationCreateInput): Promise<Allocation> {
    return this.prisma.allocation.create({ data });
  }

  async findById(id: string): Promise<Allocation | null> {
    return this.prisma.allocation.findUnique({ where: { id } });
  }

  async findMany(
    options: { employeeId?: string; projectId?: string; status?: string } = {},
  ): Promise<Allocation[]> {
    return this.prisma.allocation.findMany({
      where: {
        ...(options.employeeId ? { employeeId: options.employeeId } : {}),
        ...(options.projectId ? { projectId: options.projectId } : {}),
        ...(options.status ? { status: options.status } : {}),
      },
      orderBy: { effectiveFrom: 'desc' },
    });
  }

  /**
   * Finds every NON-TERMINAL allocation for `employeeId` whose
   * `[effectiveFrom, effectiveTo)` window overlaps `[effectiveFrom, effectiveTo)`
   * — the set `AllocationService` sums against the candidate to enforce the
   * "concurrent allocations must not exceed 100%" invariant. `effectiveTo:
   * null` is open-ended (compares as `+infinity`); see the class header for
   * the half-open interval overlap test this encodes.
   */
  async findOverlapping(params: {
    employeeId: string;
    effectiveFrom: Date;
    effectiveTo: Date | null;
    excludeId?: string;
  }): Promise<Allocation[]> {
    const { employeeId, effectiveFrom, effectiveTo, excludeId } = params;

    return this.prisma.allocation.findMany({
      where: {
        employeeId,
        status: { notIn: TERMINAL_ALLOCATION_STATUSES },
        ...(excludeId ? { id: { not: excludeId } } : {}),
        // existing.effectiveFrom < candidate.effectiveTo (or candidate is open-ended)
        ...(effectiveTo ? { effectiveFrom: { lt: effectiveTo } } : {}),
        // candidate.effectiveFrom < existing.effectiveTo (existing open-ended ⇒ always true)
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: effectiveFrom } }],
      },
    });
  }

  async update(id: string, data: Prisma.AllocationUpdateInput): Promise<Allocation> {
    return this.prisma.allocation.update({ where: { id }, data });
  }
}
