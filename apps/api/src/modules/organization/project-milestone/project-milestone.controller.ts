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
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../auth/auth.service';
import { AuditAction } from '../../audit/decorators/audit-action.decorator';
import { TransitionDto } from '../../workflow/dto/transition.dto';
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
 *   POST   /organization/project-milestones/:id/transition — controlled
 *                                                   lifecycle transition (project.update)
 *
 * `:id/transition` is the Phase 2.3 "Lifecycle Workflow Engine" addition —
 * an action-sub-route exactly like `ProjectController`'s `:id/deactivate`/
 * `:id/reactivate`. Body: `{ "targetStatus": "IN_PROGRESS" }`. Where the
 * PATCH route above still accepts a bare `status` field (Phase 2.2's
 * existing, unchanged contract — see `ProjectMilestoneService`'s header for
 * why retiring it is out of this phase's scope), `:id/transition` is the
 * new, fully-validated, fully-audited "controlled workflow transition" the
 * brief's objective names — routed through `WorkflowService`'s five-state
 * machine (409 + current/requested/allowed states on an illegal move) and
 * `ProjectMilestoneService.transition`'s re-assertion of the `COMPLETED`-
 * requires-`actualDate` rule. Reach for it.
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
 * global `AuditInterceptor`. Status changes made via the PATCH route above
 * still ride the same `PROJECT_MILESTONE_UPDATE` action as any other field
 * update (unchanged Phase 2.2 posture — see that phase's note on
 * `ALLOCATION_UPDATE`). `transition` is different and DELIBERATELY carries
 * NO `@AuditAction(...)`: it records the new, distinct `PROJECT_MILESTONE_
 * STATUS_CHANGE` action via a DIRECT `AuditService.record(...)` call inside
 * `ProjectMilestoneService.transition`, to carry `metadata: { fromStatus,
 * toStatus }` — the brief's §7 requirement, richer than the declarative
 * decorator can express (see `ProjectService.transition`'s header for why).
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

  @Post(':id/transition')
  @RequirePermissions('project.update')
  async transition(
    @Param('id') id: string,
    @Body() dto: TransitionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjectMilestone> {
    return this.projectMilestoneService.transition(id, dto.targetStatus, { id: user.id, username: user.username });
  }
}
