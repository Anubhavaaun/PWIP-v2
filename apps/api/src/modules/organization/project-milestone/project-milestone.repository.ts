import { Injectable } from '@nestjs/common';
import { Prisma, ProjectMilestone } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * Statuses that mean "this milestone no longer represents upcoming work" —
 * mirrors `AllocationRepository.TERMINAL_ALLOCATION_STATUSES` exactly, both
 * the export-alongside-the-repository convention and the underlying "which
 * statuses end this row's active lifecycle" question. Exported here — rather
 * than left implicit — for the same forward-looking reason `Allocation`'s
 * counterpart was: the Phase 2.3 lifecycle workflow service is the next
 * consumer most likely to need "is this milestone still active?" as a
 * shared, single-sourced vocabulary rather than a re-derived local constant.
 */
export const TERMINAL_MILESTONE_STATUSES = ['COMPLETED', 'CANCELLED'];

/**
 * ProjectMilestoneRepository
 * =============================================================================
 * Thin Prisma data-access layer for `ProjectMilestone`.
 *
 * `findByProjectIdAndSequence` is the one query this entity needs that none
 * of its Phase 1.2 siblings do — it backs `ProjectMilestoneService`'s
 * "sequence enforcement" rule (the friendly `409` half of the
 * `@@unique([projectId, sequence])` guarantee, mirroring how
 * `AllocationRepository.findOverlapping` backs its service's cross-row check).
 * Keyed off the compound unique index Prisma generates for
 * `@@unique([projectId, sequence])` — `projectId_sequence` — exactly as
 * declared, in declaration order.
 * =============================================================================
 */
@Injectable()
export class ProjectMilestoneRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.ProjectMilestoneCreateInput): Promise<ProjectMilestone> {
    return this.prisma.projectMilestone.create({ data });
  }

  async findById(id: string): Promise<ProjectMilestone | null> {
    return this.prisma.projectMilestone.findUnique({ where: { id } });
  }

  async findByProjectIdAndSequence(projectId: string, sequence: number): Promise<ProjectMilestone | null> {
    return this.prisma.projectMilestone.findUnique({
      where: { projectId_sequence: { projectId, sequence } },
    });
  }

  async findMany(options: { projectId?: string; status?: string } = {}): Promise<ProjectMilestone[]> {
    return this.prisma.projectMilestone.findMany({
      where: {
        ...(options.projectId ? { projectId: options.projectId } : {}),
        ...(options.status ? { status: options.status } : {}),
      },
      orderBy: [{ projectId: 'asc' }, { sequence: 'asc' }],
    });
  }

  async update(id: string, data: Prisma.ProjectMilestoneUpdateInput): Promise<ProjectMilestone> {
    return this.prisma.projectMilestone.update({ where: { id }, data });
  }
}
