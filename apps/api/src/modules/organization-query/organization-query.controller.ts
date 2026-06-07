import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { OrganizationQueryService } from './organization-query.service';
import {
  EmployeeAllocationSummary,
  OrganizationTree,
  PoolCapacitySummary,
  ProjectStaffingSummary,
  UtilizationSummary,
} from './organization-query.types';

/**
 * OrganizationQueryController
 * =============================================================================
 *   GET /organization-query/tree                — Query 1: hierarchical SBG → ZIC → Pool → Employee
 *   GET /organization-query/pool-capacity        — Query 2: per-pool capacity/utilization summary
 *   GET /organization-query/project-staffing     — Query 3: per-project staffing/allocation summary
 *   GET /organization-query/employee-allocation  — Query 4: per-employee allocation/overallocation summary
 *   GET /organization-query/utilization          — Query 5: org/SBG/ZIC/pool utilization roll-ups
 *
 * Every route sits behind the same `@UseGuards(JwtAuthGuard, PermissionsGuard)`
 * + `@RequirePermissions(...)` chain every gated route in this codebase uses
 * (see `SbgController`'s header) — gated here by a SINGLE new permission,
 * `organization-query.read` (catalogue resource `organization-query`, action
 * `read`; see the seed's `PERMISSION_CATALOGUE`/`buildPermissionCode`). One
 * permission for all five reads is deliberate: these are not five independent
 * resources with independent lifecycles — they are five views over the SAME
 * underlying read-only query layer, and the spec asks for exactly one
 * authorization concern ("Protect all endpoints using: ... Create required
 * permissions: organization-query.read" — singular).
 *
 * NO `@AuditAction(...)` on any route — the spec says so explicitly
 * ("AUDIT: No audit logging required. Read-only queries."), and every other
 * controller in this codebase only audits WRITES (see `EmployeeController`'s
 * header: "Created/Updated" actions, never "Read"/"Listed").
 * =============================================================================
 */
@Controller('organization-query')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class OrganizationQueryController {
  constructor(private readonly organizationQueryService: OrganizationQueryService) {}

  @Get('tree')
  @RequirePermissions('organization-query.read')
  async getTree(): Promise<OrganizationTree> {
    return this.organizationQueryService.getOrganizationTree();
  }

  @Get('pool-capacity')
  @RequirePermissions('organization-query.read')
  async getPoolCapacity(): Promise<{ pools: PoolCapacitySummary[] }> {
    const pools = await this.organizationQueryService.getPoolCapacitySummary();
    return { pools };
  }

  @Get('project-staffing')
  @RequirePermissions('organization-query.read')
  async getProjectStaffing(): Promise<{ projects: ProjectStaffingSummary[] }> {
    const projects = await this.organizationQueryService.getProjectStaffingSummary();
    return { projects };
  }

  @Get('employee-allocation')
  @RequirePermissions('organization-query.read')
  async getEmployeeAllocation(): Promise<{ employees: EmployeeAllocationSummary[] }> {
    const employees = await this.organizationQueryService.getEmployeeAllocationSummary();
    return { employees };
  }

  @Get('utilization')
  @RequirePermissions('organization-query.read')
  async getUtilization(): Promise<UtilizationSummary> {
    return this.organizationQueryService.getUtilizationSummary();
  }
}
