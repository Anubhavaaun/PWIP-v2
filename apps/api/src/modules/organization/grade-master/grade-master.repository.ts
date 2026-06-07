import { Injectable } from '@nestjs/common';
import { GradeMaster, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * GradeMasterRepository
 * =============================================================================
 * Thin Prisma data-access layer for `GradeMaster` — the simplest entity in
 * the hierarchy alongside `SBG` (no foreign keys). Default ordering is by
 * `sequence` rather than `code`: this catalogue's whole point is to be
 * comparably ordered (see the model's header comment), so callers should see
 * it in that order by default.
 * =============================================================================
 */
@Injectable()
export class GradeMasterRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.GradeMasterCreateInput): Promise<GradeMaster> {
    return this.prisma.gradeMaster.create({ data });
  }

  async findById(id: string): Promise<GradeMaster | null> {
    return this.prisma.gradeMaster.findUnique({ where: { id } });
  }

  async findByCode(code: string): Promise<GradeMaster | null> {
    return this.prisma.gradeMaster.findUnique({ where: { code } });
  }

  async findMany(options: { includeInactive?: boolean } = {}): Promise<GradeMaster[]> {
    return this.prisma.gradeMaster.findMany({
      where: options.includeInactive ? {} : { isActive: true },
      orderBy: { sequence: 'asc' },
    });
  }

  async update(id: string, data: Prisma.GradeMasterUpdateInput): Promise<GradeMaster> {
    return this.prisma.gradeMaster.update({ where: { id }, data });
  }

  async setActive(id: string, isActive: boolean): Promise<GradeMaster> {
    return this.prisma.gradeMaster.update({ where: { id }, data: { isActive } });
  }
}
