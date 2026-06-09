import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * GlobalSearchRepository
 * =============================================================================
 * Thin per-entity `findMany` wrappers — the Phase 1.2 "thin repository"
 * pattern (`EmployeeRepository` et al.), not the Phase 1.3 bulk-aggregation
 * one (`OrganizationQueryRepository`): each search domain is independent, so
 * there's no shared join shape to hand-build, just five parallel `contains`
 * lookups over the field(s) the spec calls "name/code/title-ish" for that
 * entity.
 *
 * Partial matching: Postgres + Prisma's `contains` + `mode: 'insensitive'`
 * (see schema's `provider = "postgresql"`) gives case-insensitive substring
 * matching with no raw SQL and no schema change — exactly the "no schema
 * changes unless absolutely necessary" / "support partial matching" pair the
 * spec asks for.
 *
 * Per-category limits: every method takes a `limit` and passes it straight
 * through as Prisma's `take` — capping the result set at the database, not
 * after fetching everything (the same instinct behind every other paginated
 * repository method in this codebase).
 * =============================================================================
 */
@Injectable()
export class GlobalSearchRepository {
  constructor(private readonly prisma: PrismaService) {}

  async searchEmployees(term: string, limit: number) {
    return this.prisma.employee.findMany({
      where: {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { employeeCode: { contains: term, mode: 'insensitive' } },
        ],
      },
      select: { id: true, name: true, employeeCode: true },
      orderBy: { name: 'asc' },
      take: limit,
    });
  }

  async searchProjects(term: string, limit: number) {
    return this.prisma.project.findMany({
      where: {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { code: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
        ],
      },
      select: { id: true, name: true, code: true },
      orderBy: { name: 'asc' },
      take: limit,
    });
  }

  async searchTransferRequests(term: string, limit: number) {
    return this.prisma.transferRequest.findMany({
      where: {
        OR: [
          { requestNumber: { contains: term, mode: 'insensitive' } },
          { businessReason: { contains: term, mode: 'insensitive' } },
        ],
      },
      select: { id: true, requestNumber: true, status: true },
      orderBy: { requestNumber: 'asc' },
      take: limit,
    });
  }

  async searchEmployeePools(term: string, limit: number) {
    return this.prisma.employeePool.findMany({
      where: {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { code: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
        ],
      },
      select: { id: true, name: true, code: true },
      orderBy: { name: 'asc' },
      take: limit,
    });
  }

  async searchMilestones(term: string, limit: number) {
    return this.prisma.projectMilestone.findMany({
      where: {
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
        ],
      },
      select: { id: true, title: true, status: true, projectId: true },
      orderBy: { title: 'asc' },
      take: limit,
    });
  }
}
