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
import { ProjectMilestone } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';
import { AuditAction } from '../../audit/decorators/audit-action.decorator';
import { CreateProjectMilestoneDto, UpdateProjectMilestoneDto } from './dto/project-milestone.dto';
import { ProjectMilestoneService } from './project-milestone.service';

/**
 * ProjectMilestoneController
 * =============================================================================
 *   GET    /organization/project-milestones      — list (?projectId&status)
 *   GET    /organization/project-milestones/:id  — single record
 *   POST   /organization/project-milestones      — create (project.update)
 *   PATCH  /organization/project-milestones/:id  — update, including status
 *                                                   transitions (project.update)
 *
 * No deactivate/reactivate routes here — exactly like `AllocationController`
 * (see its header): `ProjectMilestone` has no `isActive` column. Per the
 * model's doc-comment, retiring/abandoning a milestone is a STATUS TRANSITION
 * (`PATCH .../:id` with `{ status: 'CANCELLED' }`) — never an in-place
 * deletion or a parallel soft-delete flag, for the identical "would create a
 * redundant, two-overlapping-concepts shape" reason `Allocation` lacks one.
 *
 * Same authn-then-authz guard chain as `ProjectController` — see its header.
 *
 * PERMISSIONS: per the Phase 2.2 brief, this controller intentionally reuses
 * ONLY `project.read`/`project.update` — no new permission codes.
 *
 * AUDIT: `create`/`update` carry `@AuditAction('PROJECT_MILESTONE_CREATE'|
 * 'PROJECT_MILESTONE_UPDATE', { entityType: 'ProjectMilestone' })` —
 * extending the `<ENTITY>_<VERB>` vocabulary declaratively, recorded by the
 * global `AuditInterceptor`. Status-transition updates ride the same
 * `PROJECT_MILESTONE_UPDATE` action as any other field update — there is no
 * separate "transitioned" verb, mirroring `ALLOCATION_UPDATE` covering
 * `Allocation.status` changes identically.
 * =============================================================================
 */
@Controller('organization/project-milestones')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ProjectMilestoneController {
  constructor(private readonly projectMilestoneService: ProjectMilestoneService) {}

  @Get()
  @RequirePermissions('project.read')
  async findAll(
    @Query('projectId') projectId?: string,
    @Query('status') status?: string,
  ): Promise<{ milestones: ProjectMilestone[] }> {
    const milestones = await this.projectMilestoneService.findAll({ projectId, status });
    return { milestones };
  }

  @Get(':id')
  @RequirePermissions('project.read')
  async findOne(@Param('id') id: string): Promise<ProjectMilestone> {
    return this.projectMilestoneService.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('project.update')
  @AuditAction('PROJECT_MILESTONE_CREATE', { entityType: 'ProjectMilestone' })
  async create(@Body() dto: CreateProjectMilestoneDto): Promise<ProjectMilestone> {
    return this.projectMilestoneService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('project.update')
  @AuditAction('PROJECT_MILESTONE_UPDATE', { entityType: 'ProjectMilestone' })
  async update(@Param('id') id: string, @Body() dto: UpdateProjectMilestoneDto): Promise<ProjectMilestone> {
    return this.projectMilestoneService.update(id, dto);
  }
}
