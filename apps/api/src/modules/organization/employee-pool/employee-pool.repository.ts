import { Injectable } from '@nestjs/common';
import { EmployeePool, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * EmployeePoolRepository
 * =============================================================================
 * Thin Prisma data-access layer for `EmployeePool`. Shape mirrors
 * `ZicRepository` closely; the one difference worth flagging is that
 * `findMany`'s optional `zicId` filter must distinguish "not filtering by
 * ZIC" from "filtering for shared (zicId IS NULL) pools" — callers pass the
 * literal `null` for the latter, `undefined`/omitted for the former, and a
 * string for "pools owned by this ZIC". This three-way distinction is exactly
 * what the schema's nullable `zicId` was designed to express (see the model's
 * header comment) — the repository simply has to honour it at the query layer.
 * =============================================================================
 */
@Injectable()
export class EmployeePoolRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.EmployeePoolCreateInput): Promise<EmployeePool> {
    return this.prisma.employeePool.create({ data });
  }

  async findById(id: string): Promise<EmployeePool | null> {
    return this.prisma.employeePool.findUnique({ where: { id } });
  }

  async findByCode(code: string): Promise<EmployeePool | null> {
    return this.prisma.employeePool.findUnique({ where: { code } });
  }

  async findMany(
    options: { includeInactive?: boolean; zicId?: string | null } = {},
  ): Promise<EmployeePool[]> {
    return this.prisma.employeePool.findMany({
      where: {
        ...(options.includeInactive ? {} : { isActive: true }),
        ...(options.zicId !== undefined ? { zicId: options.zicId } : {}),
      },
      orderBy: { code: 'asc' },
    });
  }

  async update(id: string, data: Prisma.EmployeePoolUpdateInput): Promise<EmployeePool> {
    return this.prisma.employeePool.update({ where: { id }, data });
  }

  async setActive(id: string, isActive: boolean): Promise<EmployeePool> {
    return this.prisma.employeePool.update({ where: { id }, data: { isActive } });
  }
}
