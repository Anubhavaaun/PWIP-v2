import { Injectable } from '@nestjs/common';
import { Prisma, ProjectFinancial } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * ProjectFinancialRepository
 * =============================================================================
 * Thin Prisma data-access layer for `ProjectFinancial`. Shape mirrors
 * `ProjectRepository` (`findById`/`findMany`/`update`/`setActive` for an
 * `isActive`-soft-deleted, master-record-postured entity — see that file's
 * header and `ProjectFinancial`'s own doc-comment in `project-financial-core.
 * prisma` for why this model takes the `isActive` posture rather than the
 * `Allocation`/`ProjectMilestone` status-transition one).
 *
 * `findByProjectId` is the one query this entity needs that none of its
 * Phase 1.2 siblings do — it backs the strict 1:1 relationship
 * (`ProjectFinancial.projectId @unique`): `ProjectFinancialService` uses it
 * both to fetch "the financial record for project X" directly and to enforce
 * "a project may have at most one financial record" at create time (a
 * friendly `409 Conflict` before the unique-index constraint would reject the
 * insert with an opaque `500`).
 * =============================================================================
 */
@Injectable()
export class ProjectFinancialRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.ProjectFinancialCreateInput): Promise<ProjectFinancial> {
    return this.prisma.projectFinancial.create({ data });
  }

  async findById(id: string): Promise<ProjectFinancial | null> {
    return this.prisma.projectFinancial.findUnique({ where: { id } });
  }

  async findByProjectId(projectId: string): Promise<ProjectFinancial | null> {
    return this.prisma.projectFinancial.findUnique({ where: { projectId } });
  }

  async findMany(
    options: { includeInactive?: boolean; projectId?: string } = {},
  ): Promise<ProjectFinancial[]> {
    return this.prisma.projectFinancial.findMany({
      where: {
        ...(options.includeInactive ? {} : { isActive: true }),
        ...(options.projectId ? { projectId: options.projectId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async update(id: string, data: Prisma.ProjectFinancialUpdateInput): Promise<ProjectFinancial> {
    return this.prisma.projectFinancial.update({ where: { id }, data });
  }

  async setActive(id: string, isActive: boolean): Promise<ProjectFinancial> {
    return this.prisma.projectFinancial.update({ where: { id }, data: { isActive } });
  }
}
