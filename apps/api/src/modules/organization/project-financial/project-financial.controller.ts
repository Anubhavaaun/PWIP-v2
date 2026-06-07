import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';
import { AuditAction } from '../../audit/decorators/audit-action.decorator';
import { CreateProjectFinancialDto, UpdateProjectFinancialDto } from './dto/project-financial.dto';
import { ProjectFinancialService, ProjectFinancialWithVariance } from './project-financial.service';

/**
 * ProjectFinancialController
 * =============================================================================
 *   GET    /organization/project-financials                — list (?includeInactive&projectId)
 *   GET    /organization/project-financials/:id            — single record (with variance)
 *   POST   /organization/project-financials                — create               (project.update)
 *   PATCH  /organization/project-financials/:id            — update               (project.update)
 *   POST   /organization/project-financials/:id/deactivate — soft-delete          (project.update)
 *   POST   /organization/project-financials/:id/reactivate — reverse a soft-delete (project.update)
 *
 * Same authn-then-authz guard chain as `ProjectController` — see its header.
 * Flat `organization/<plural-entity>` routing with `?projectId=` query
 * filtering — there is no nested-resource (`/projects/:projectId/financial`)
 * precedent anywhere in this codebase (see `AllocationController`'s identical
 * `?employeeId&projectId` posture); cross-entity lookup of "the financial
 * record for project X" goes through this same flat list endpoint.
 *
 * PERMISSIONS: per the Phase 2.2 brief, this controller intentionally reuses
 * ONLY `project.read`/`project.update` — no new permission codes, and
 * (unlike `ProjectController`) no `project.delete`/`project.create`/
 * `project.approve`. `deactivate`/`reactivate` therefore both gate on
 * `project.update` rather than `ProjectController`'s `project.delete`/
 * `project.update` split — a deliberate narrowing for this financially
 * sensitive sub-resource, not an oversight.
 *
 * AUDIT: `create`/`update` carry `@AuditAction('PROJECT_FINANCIAL_CREATE'|
 * 'PROJECT_FINANCIAL_UPDATE', { entityType: 'ProjectFinancial' })` —
 * extending the `<ENTITY>_<VERB>` vocabulary `PROJECT_CREATE`/
 * `PROJECT_UPDATE`/`ALLOCATION_CREATE` already established, declaratively
 * recorded by the global `AuditInterceptor`. `deactivate`/`reactivate` are
 * deliberately NOT audited — mirrors `ProjectController`'s posture exactly
 * (only `create`/`update` are audited there too).
 * =============================================================================
 */
@Controller('organization/project-financials')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ProjectFinancialController {
  constructor(private readonly projectFinancialService: ProjectFinancialService) {}

  @Get()
  @RequirePermissions('project.read')
  async findAll(
    @Query('includeInactive') includeInactive?: string,
    @Query('projectId') projectId?: string,
  ): Promise<{ projectFinancials: ProjectFinancialWithVariance[] }> {
    const projectFinancials = await this.projectFinancialService.findAll({
      includeInactive: includeInactive === 'true',
      projectId,
    });
    return { projectFinancials };
  }

  @Get(':id')
  @RequirePermissions('project.read')
  async findOne(@Param('id') id: string): Promise<ProjectFinancialWithVariance> {
    return this.projectFinancialService.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('project.update')
  @AuditAction('PROJECT_FINANCIAL_CREATE', { entityType: 'ProjectFinancial' })
  async create(@Body() dto: CreateProjectFinancialDto): Promise<ProjectFinancialWithVariance> {
    return this.projectFinancialService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('project.update')
  @AuditAction('PROJECT_FINANCIAL_UPDATE', { entityType: 'ProjectFinancial' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateProjectFinancialDto,
  ): Promise<ProjectFinancialWithVariance> {
    return this.projectFinancialService.update(id, dto);
  }

  @Post(':id/deactivate')
  @RequirePermissions('project.update')
  async deactivate(@Param('id') id: string): Promise<ProjectFinancialWithVariance> {
    return this.projectFinancialService.deactivate(id);
  }

  @Post(':id/reactivate')
  @RequirePermissions('project.update')
  async reactivate(@Param('id') id: string): Promise<ProjectFinancialWithVariance> {
    return this.projectFinancialService.reactivate(id);
  }
}
