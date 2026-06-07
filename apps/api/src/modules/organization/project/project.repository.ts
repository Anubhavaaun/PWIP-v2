import { Injectable } from '@nestjs/common';
import { Prisma, Project } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * ProjectRepository
 * =============================================================================
 * Thin Prisma data-access layer for `Project`. Shape mirrors `ZicRepository`
 * (a `code`-unique entity with one required parent FK) — see that file's
 * header for the established rationale.
 * =============================================================================
 */
@Injectable()
export class ProjectRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.ProjectCreateInput): Promise<Project> {
    return this.prisma.project.create({ data });
  }

  async findById(id: string): Promise<Project | null> {
    return this.prisma.project.findUnique({ where: { id } });
  }

  async findByCode(code: string): Promise<Project | null> {
    return this.prisma.project.findUnique({ where: { code } });
  }

  async findMany(
    options: { includeInactive?: boolean; zicId?: string; status?: string } = {},
  ): Promise<Project[]> {
    return this.prisma.project.findMany({
      where: {
        ...(options.includeInactive ? {} : { isActive: true }),
        ...(options.zicId ? { zicId: options.zicId } : {}),
        ...(options.status ? { status: options.status } : {}),
      },
      orderBy: { code: 'asc' },
    });
  }

  async update(id: string, data: Prisma.ProjectUpdateInput): Promise<Project> {
    return this.prisma.project.update({ where: { id }, data });
  }

  async setActive(id: string, isActive: boolean): Promise<Project> {
    return this.prisma.project.update({ where: { id }, data: { isActive } });
  }
}
