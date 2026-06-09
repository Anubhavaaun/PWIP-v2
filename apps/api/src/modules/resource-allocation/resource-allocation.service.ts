import { Injectable } from '@nestjs/common';
import {
  ResourceAllocationOverview,
  EmployeeAllocationDetail,
  ProjectAllocationDetail,
  AllocationSummary,
} from './resource-allocation.types';
import {
  ResourceAllocationRepository,
  RawEmployeeRecord,
  RawProjectRecord,
} from './resource-allocation.repository';

function toNumber(d: unknown): number {
  return parseFloat(String(d ?? '0')) || 0;
}

/** Required engineers per approved staffing slab. */
function requiredEngineers(costCr: number): number | null {
  if (costCr <= 0) return null;
  if (costCr < 25) return 1;
  if (costCr < 50) return 2;
  if (costCr < 100) return 3;
  if (costCr < 250) return 5;
  if (costCr < 500) return 8;
  return 13;
}

/**
 * ResourceAllocationService
 * =============================================================================
 * Transforms the two raw Prisma projections into the structured shapes
 * the Resource Allocation Explorer frontend consumes.
 *
 * All Decimal-to-number conversions happen here; nothing upstream or
 * downstream touches a Prisma.Decimal.
 * =============================================================================
 */
@Injectable()
export class ResourceAllocationService {
  constructor(private readonly repo: ResourceAllocationRepository) {}

  async getOverview(): Promise<ResourceAllocationOverview> {
    const [rawEmployees, rawProjects] = await Promise.all([
      this.repo.findAllEmployeesWithAllocations(),
      this.repo.findAllProjectsWithAllocations(),
    ]);

    const employees = this.mapEmployees(rawEmployees);
    const projects = this.mapProjects(rawProjects);
    const summary = this.buildSummary(employees);

    return { employees, projects, summary };
  }

  private mapEmployees(records: RawEmployeeRecord[]): EmployeeAllocationDetail[] {
    return records.map((emp) => {
      const pool = emp.pool;
      const zic = pool.zic;
      const sbg = zic?.sbg;
      const isSharedPool = pool.zicId === null;

      const projects = emp.allocations.map((a) => ({
        projectId: a.project.id,
        projectCode: a.project.code,
        projectName: a.project.name,
        allocationPercent: toNumber(a.allocationPercent),
        allocationType: a.allocationType,
      }));

      const totalAllocationPercent = projects.reduce(
        (sum, p) => sum + p.allocationPercent,
        0,
      );
      const totalRounded = Math.round(totalAllocationPercent * 10) / 10;

      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        name: emp.name,
        designation: emp.designation ?? null,
        gradeCode: emp.grade.code,
        gradeName: emp.grade.name,
        sbgCode: sbg?.code ?? '',
        sbgName: sbg?.name ?? '',
        zicCode: zic?.code ?? null,
        zicName: zic?.name ?? null,
        poolCode: pool.code,
        poolName: pool.name,
        isSharedPool,
        projects,
        totalAllocationPercent: totalRounded,
        projectCount: projects.length,
        isMultiProject: projects.length > 1,
        isOverallocated: totalRounded > 100,
        isUnderutilized: totalRounded < 50,
      } satisfies EmployeeAllocationDetail;
    });
  }

  private mapProjects(records: RawProjectRecord[]): ProjectAllocationDetail[] {
    return records.map((proj) => {
      const zic = proj.zic;
      const sbg = zic.sbg;
      const costCr = toNumber(proj.projectValue);
      const required = requiredEngineers(costCr);

      const employees = proj.allocations.map((a) => ({
        employeeId: a.employee.id,
        employeeCode: a.employee.employeeCode,
        name: a.employee.name,
        designation: a.employee.designation ?? null,
        gradeCode: a.employee.grade.code,
        allocationPercent: toNumber(a.allocationPercent),
        allocationType: a.allocationType,
      }));

      const allocatedCount = employees.length;
      const resourceGap =
        required !== null ? required - allocatedCount : null;

      return {
        projectId: proj.id,
        projectCode: proj.code,
        projectName: proj.name,
        projectValueCr: costCr,
        status: proj.status,
        sbgCode: sbg.code,
        sbgName: sbg.name,
        zicCode: zic.code,
        zicName: zic.name,
        requiredEngineers: required,
        employees,
        allocatedCount,
        resourceGap,
      } satisfies ProjectAllocationDetail;
    });
  }

  private buildSummary(employees: EmployeeAllocationDetail[]): AllocationSummary {
    const totalEmployees = employees.length;
    const overallocatedCount = employees.filter((e) => e.isOverallocated).length;
    const underutilizedCount = employees.filter((e) => e.isUnderutilized).length;
    const multiProjectCount = employees.filter((e) => e.isMultiProject).length;
    const sharedResourceCount = employees.filter((e) => e.isSharedPool).length;

    const totalProjects = new Set(
      employees.flatMap((e) => e.projects.map((p) => p.projectId)),
    ).size;

    const totalPct = employees.reduce((s, e) => s + e.totalAllocationPercent, 0);
    const averageAllocationPercent =
      totalEmployees > 0
        ? Math.round((totalPct / totalEmployees) * 10) / 10
        : 0;

    return {
      totalEmployees,
      totalProjects,
      overallocatedCount,
      underutilizedCount,
      multiProjectCount,
      sharedResourceCount,
      averageAllocationPercent,
    };
  }
}
