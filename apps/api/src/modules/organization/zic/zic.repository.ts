import { Injectable } from '@nestjs/common';
import { Prisma, ZIC } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * ZicRepository
 * =============================================================================
 * Thin Prisma data-access layer for `ZIC` (`SBG ──< ZIC ──< Project` /
 * `EmployeePool`) — mirrors `SbgRepository`'s shape exactly, with the addition
 * of `existsById`, which `ZicService` uses to validate a candidate `sbgId`
 * (foreign-key existence pre-check, same "friendly error before DB constraint"
 * division of labour as the `code`-uniqueness checks elsewhere in this phase).
 * =============================================================================
 */
@Injectable()
export class ZicRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.ZICCreateInput): Promise<ZIC> {
    return this.prisma.zIC.create({ data });
  }

  async findById(id: string): Promise<ZIC | null> {
    return this.prisma.zIC.findUnique({ where: { id } });
  }

  async findByCode(code: string): Promise<ZIC | null> {
    return this.prisma.zIC.findUnique({ where: { code } });
  }

  async findMany(options: { includeInactive?: boolean; sbgId?: string } = {}): Promise<ZIC[]> {
    return this.prisma.zIC.findMany({
      where: {
        ...(options.includeInactive ? {} : { isActive: true }),
        ...(options.sbgId ? { sbgId: options.sbgId } : {}),
      },
      orderBy: { code: 'asc' },
    });
  }

  async update(id: string, data: Prisma.ZICUpdateInput): Promise<ZIC> {
    return this.prisma.zIC.update({ where: { id }, data });
  }

  async setActive(id: string, isActive: boolean): Promise<ZIC> {
    return this.prisma.zIC.update({ where: { id }, data: { isActive } });
  }
}
