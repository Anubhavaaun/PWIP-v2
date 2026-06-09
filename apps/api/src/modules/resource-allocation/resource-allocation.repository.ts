import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TERMINAL_ALLOCATION_STATUSES } from '../organization/allocation/allocation.repository';

const ACTIVE_ALLOCATION_FILTER = {
  status: { notIn: TERMINAL_ALLOCATION_STATUSES },
} as const;

export type RawEmployeeRecord = Prisma.EmployeeGetPayload<{
  select: {
    id: true;
    employeeCode: true;
    name: true;
    designation: true;
    isActive: true;
    grade: { select: { id: true; code: true; name: true; isPlanningFocus: true } };
    pool: {
      select: {
        id: true;
        code: true;
        name: true;
        zicId: true;
        zic: {
          select: {
            id: true;
            code: true;
            name: true;
            sbg: { select: { id: true; code: true; name: true } };
          };
        };
      };
    };
    allocations: {
      where: { status: { notIn: string[] } };
      select: {
        id: true;
        allocationPercent: true;
        allocationType: true;
        status: true;
        project: { select: { id: true; code: true; name: true } };
      };
    };
  };
}>;

export type RawProjectRecord = Prisma.ProjectGetPayload<{
  select: {
    id: true;
    code: true;
    name: true;
    projectValue: true;
    status: true;
    isActive: true;
    zic: {
      select: {
        id: true;
        code: true;
        name: true;
        sbg: { select: { id: true; code: true; name: true } };
      };
    };
    allocations: {
      where: { status: { notIn: string[] } };
      select: {
        id: true;
        allocationPercent: true;
        allocationType: true;
        employee: {
          select: {
            id: true;
            employeeCode: true;
            name: true;
            designation: true;
            grade: { select: { code: true } };
          };
        };
      };
    };
  };
}>;

/**
 * ResourceAllocationRepository
 * =============================================================================
 * Two bulk fetches back all five Resource Allocation Explorer views.
 * One fetch per root entity (Employee, Project) — each includes the nested
 * graph its service consumer needs. No N+1 loops; no sibling-repository reach.
 * =============================================================================
 */
@Injectable()
export class ResourceAllocationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAllEmployeesWithAllocations(): Promise<RawEmployeeRecord[]> {
    return this.prisma.employee.findMany({
      where: { isActive: true },
      orderBy: [{ pool: { zic: { sbg: { code: 'asc' } } } }, { name: 'asc' }],
      select: {
        id: true,
        employeeCode: true,
        name: true,
        designation: true,
        isActive: true,
        grade: { select: { id: true, code: true, name: true, isPlanningFocus: true } },
        pool: {
          select: {
            id: true,
            code: true,
            name: true,
            zicId: true,
            zic: {
              select: {
                id: true,
                code: true,
                name: true,
                sbg: { select: { id: true, code: true, name: true } },
              },
            },
          },
        },
        allocations: {
          where: ACTIVE_ALLOCATION_FILTER,
          select: {
            id: true,
            allocationPercent: true,
            allocationType: true,
            status: true,
            project: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });
  }

  async findAllProjectsWithAllocations(): Promise<RawProjectRecord[]> {
    return this.prisma.project.findMany({
      where: { isActive: true },
      orderBy: [{ zic: { sbg: { code: 'asc' } } }, { code: 'asc' }],
      select: {
        id: true,
        code: true,
        name: true,
        projectValue: true,
        status: true,
        isActive: true,
        zic: {
          select: {
            id: true,
            code: true,
            name: true,
            sbg: { select: { id: true, code: true, name: true } },
          },
        },
        allocations: {
          where: ACTIVE_ALLOCATION_FILTER,
          select: {
            id: true,
            allocationPercent: true,
            allocationType: true,
            employee: {
              select: {
                id: true,
                employeeCode: true,
                name: true,
                designation: true,
                grade: { select: { code: true } },
              },
            },
          },
        },
      },
    });
  }
}
