import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Allocation, Prisma } from '@prisma/client';
import { EmployeeRepository } from '../employee/employee.repository';
import { ProjectRepository } from '../project/project.repository';
import { AllocationRepository, TERMINAL_ALLOCATION_STATUSES } from './allocation.repository';
import { CreateAllocationDto, UpdateAllocationDto } from './dto/allocation.dto';

const MAX_CONCURRENT_ALLOCATION_PERCENT = 100;

/**
 * AllocationService
 * =============================================================================
 * Owns the lifecycle of `Allocation` records — and, per the Phase 1 design
 * review's Risk 6.1, the ENTIRE cross-row "concurrent allocations must not
 * exceed 100%" invariant that no single table's constraints can express
 * (the migration's hand-authored CHECK constraints cover the single-row
 * `0–100` range and `effectiveTo > effectiveFrom`; this service covers
 * everything that requires comparing one allocation against its neighbours).
 *
 * VALIDATION DESIGN — three rules, ONE coherent check for the cross-row pair
 * --------------------------------------------------------------------------
 * The spec names three rules for this entity:
 *   1. `allocationPercent` must be between 0 and 100
 *   2. an employee's active allocations cannot exceed 100%
 *   3. overlapping allocations must be validated
 *
 * Rules 2 and 3 are not independent — "active" and "overlapping" answer the
 * same underlying question: *which allocations occupy this employee's time
 * AT THE SAME TIME as this one?* An employee could easily hold five
 * "ACTIVE"-status allocations across their career that never coexist (one
 * ended before the next began); summing all of them past 100% would be a
 * false positive. Conversely, two allocations that overlap in time are
 * exactly the ones whose percentages compete for the same hours — that
 * coexistence is what "must not exceed 100%" is actually protecting.
 *
 * So this service treats "temporal overlap, among non-terminal-status rows"
 * AS THE DEFINITION of "concurrent", and enforces ONE invariant from it:
 *
 *   sum(allocationPercent over {candidate} ∪ {overlapping, non-terminal
 *   allocations for this employee}) must not exceed 100.
 *
 * "Non-terminal" excludes `CANCELLED`/`COMPLETED` (`TERMINAL_ALLOCATION_STATUSES`
 * — see `AllocationRepository`'s header for why those two specifically: they
 * are the only statuses in the schema's illustrative vocabulary that mean
 * "this allocation no longer occupies any of this employee's capacity",
 * mirroring exactly how `Allocation`'s own header describes ending an
 * engagement as a status transition rather than a deletion). `PLANNED` rows
 * ARE included deliberately — a planned allocation that overlaps an active
 * one is exactly the over-commitment this rule exists to catch *before* it
 * becomes a live conflict, not after.
 *
 * Overlap test: half-open intervals `[effectiveFrom, effectiveTo)`,
 * `effectiveTo: null` treated as open-ended/`+infinity` — see
 * `AllocationRepository.findOverlapping`'s header for the exact predicate.
 *
 * Audit ("Allocation Created"/"Allocation Updated") is recorded
 * declaratively at the controller — see `AllocationController`'s header.
 * =============================================================================
 */
@Injectable()
export class AllocationService {
  constructor(
    private readonly allocationRepository: AllocationRepository,
    private readonly employeeRepository: EmployeeRepository,
    private readonly projectRepository: ProjectRepository,
  ) {}

  private assertPercentInRange(allocationPercent: number | undefined): void {
    if (allocationPercent !== undefined && (allocationPercent < 0 || allocationPercent > 100)) {
      throw new BadRequestException('allocationPercent must be between 0 and 100');
    }
  }

  private async assertEmployeeExists(employeeId: string): Promise<void> {
    const employee = await this.employeeRepository.findById(employeeId);
    if (!employee) {
      throw new NotFoundException(`Employee '${employeeId}' was not found`);
    }
  }

  private async assertProjectExists(projectId: string): Promise<void> {
    const project = await this.projectRepository.findById(projectId);
    if (!project) {
      throw new NotFoundException(`Project '${projectId}' was not found`);
    }
  }

  /**
   * The combined overlap + 100%-cap check (rules 2 and 3 — see class header).
   * Finds every non-terminal allocation for `employeeId` whose window
   * overlaps `[effectiveFrom, effectiveTo)`, sums their `allocationPercent`
   * together with the candidate's own, and rejects with `400` if the total
   * would exceed 100. `excludeId` lets `update` exclude the row being revised
   * from comparison against itself.
   */
  private async assertWithinConcurrentCap(params: {
    employeeId: string;
    effectiveFrom: Date;
    effectiveTo: Date | null;
    allocationPercent: Prisma.Decimal | number;
    excludeId?: string;
  }): Promise<void> {
    const { employeeId, effectiveFrom, effectiveTo, allocationPercent, excludeId } = params;

    const overlapping = await this.allocationRepository.findOverlapping({
      employeeId,
      effectiveFrom,
      effectiveTo,
      excludeId,
    });

    const candidatePercent = new Prisma.Decimal(allocationPercent);
    const total = overlapping.reduce(
      (sum, allocation) => sum.plus(allocation.allocationPercent),
      candidatePercent,
    );

    if (total.greaterThan(MAX_CONCURRENT_ALLOCATION_PERCENT)) {
      throw new BadRequestException(
        `This allocation would bring '${employeeId}'s concurrent allocation total to ${total.toString()}%, ` +
          `which exceeds the ${MAX_CONCURRENT_ALLOCATION_PERCENT}% cap across overlapping, active allocations`,
      );
    }
  }

  async create(dto: CreateAllocationDto): Promise<Allocation> {
    this.assertPercentInRange(dto.allocationPercent);

    const effectiveFrom = new Date(dto.effectiveFrom);
    const effectiveTo = dto.effectiveTo ? new Date(dto.effectiveTo) : null;
    if (effectiveTo && effectiveTo <= effectiveFrom) {
      throw new BadRequestException('effectiveTo must be strictly after effectiveFrom');
    }

    await Promise.all([this.assertEmployeeExists(dto.employeeId), this.assertProjectExists(dto.projectId)]);

    if (!TERMINAL_ALLOCATION_STATUSES.includes(dto.status)) {
      await this.assertWithinConcurrentCap({
        employeeId: dto.employeeId,
        effectiveFrom,
        effectiveTo,
        allocationPercent: dto.allocationPercent,
      });
    }

    return this.allocationRepository.create({
      allocationPercent: new Prisma.Decimal(dto.allocationPercent),
      allocationType: dto.allocationType,
      status: dto.status,
      effectiveFrom,
      effectiveTo: effectiveTo ?? undefined,
      note: dto.note,
      employee: { connect: { id: dto.employeeId } },
      project: { connect: { id: dto.projectId } },
    });
  }

  async findById(id: string): Promise<Allocation> {
    const allocation = await this.allocationRepository.findById(id);
    if (!allocation) {
      throw new NotFoundException(`Allocation '${id}' was not found`);
    }
    return allocation;
  }

  async findAll(options: { employeeId?: string; projectId?: string; status?: string } = {}): Promise<Allocation[]> {
    return this.allocationRepository.findMany(options);
  }

  async update(id: string, dto: UpdateAllocationDto): Promise<Allocation> {
    this.assertPercentInRange(dto.allocationPercent);

    const existing = await this.findById(id);

    // Merge the patch onto the existing record to determine the EFFECTIVE
    // candidate window/percent/status — the cap check must reason about what
    // the row will look like AFTER this update, not its prior state.
    const effectiveFrom = dto.effectiveFrom !== undefined ? new Date(dto.effectiveFrom) : existing.effectiveFrom;
    const effectiveTo =
      dto.effectiveTo !== undefined ? new Date(dto.effectiveTo) : existing.effectiveTo;
    const allocationPercent = dto.allocationPercent !== undefined ? dto.allocationPercent : existing.allocationPercent;
    const status = dto.status !== undefined ? dto.status : existing.status;

    if (effectiveTo && effectiveTo <= effectiveFrom) {
      throw new BadRequestException('effectiveTo must be strictly after effectiveFrom');
    }

    if (!TERMINAL_ALLOCATION_STATUSES.includes(status)) {
      await this.assertWithinConcurrentCap({
        employeeId: existing.employeeId,
        effectiveFrom,
        effectiveTo,
        allocationPercent,
        excludeId: id,
      });
    }

    const data: Prisma.AllocationUpdateInput = {
      ...(dto.allocationPercent !== undefined ? { allocationPercent: new Prisma.Decimal(dto.allocationPercent) } : {}),
      ...(dto.allocationType !== undefined ? { allocationType: dto.allocationType } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.effectiveFrom !== undefined ? { effectiveFrom: new Date(dto.effectiveFrom) } : {}),
      ...(dto.effectiveTo !== undefined ? { effectiveTo: new Date(dto.effectiveTo) } : {}),
      ...(dto.note !== undefined ? { note: dto.note } : {}),
    };

    return this.allocationRepository.update(id, data);
  }
}
