import { Injectable } from '@nestjs/common';
import { Employee, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * EmployeeRepository
 * =============================================================================
 * Thin Prisma data-access layer for `Employee`. `findByEmployeeCode` backs
 * the spec-named "employeeCode unique" rule the exact same way
 * `findByCode` backs `code` uniqueness on `SBG`/`ZIC`/etc — a dedicated
 * natural-key lookup the service uses for its friendly pre-check.
 * =============================================================================
 */
@Injectable()
export class EmployeeRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.EmployeeCreateInput): Promise<Employee> {
    return this.prisma.employee.create({ data });
  }

  async findById(id: string): Promise<Employee | null> {
    return this.prisma.employee.findUnique({ where: { id } });
  }

  async findByEmployeeCode(employeeCode: string): Promise<Employee | null> {
    return this.prisma.employee.findUnique({ where: { employeeCode } });
  }

  async findMany(
    options: { includeInactive?: boolean; poolId?: string; gradeId?: string } = {},
  ): Promise<Employee[]> {
    return this.prisma.employee.findMany({
      where: {
        ...(options.includeInactive ? {} : { isActive: true }),
        ...(options.poolId ? { poolId: options.poolId } : {}),
        ...(options.gradeId ? { gradeId: options.gradeId } : {}),
      },
      orderBy: { employeeCode: 'asc' },
    });
  }

  async update(id: string, data: Prisma.EmployeeUpdateInput): Promise<Employee> {
    return this.prisma.employee.update({ where: { id }, data });
  }

  async setActive(id: string, isActive: boolean): Promise<Employee> {
    return this.prisma.employee.update({ where: { id }, data: { isActive } });
  }
}
