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
import { Project, ProjectStatusTransition } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../auth/auth.service';
import { AuditAction } from '../../audit/decorators/audit-action.decorator';
import { TransitionDto } from '../../workflow/dto/transition.dto';
import { CreateProjectDto, UpdateProjectDto } from './dto/project.dto';
import { ProjectService } from './project.service';

/**
 * ProjectController
 * =============================================================================
 *   GET    /organization/projects                — list (?includeInactive&zicId&status)
 *   GET    /organization/projects/:id            — single record
 *   POST   /organization/projects                — create               (project.create)
 *   PATCH  /organization/projects/:id            — update               (project.update)
 *   POST   /organization/projects/:id/deactivate — soft-delete          (project.delete)
 *   POST   /organization/projects/:id/reactivate — reverse a soft-delete (project.update)
 *   POST   /organization/projects/:id/transition  — lifecycle transition (project.update)
 *   GET    /organization/projects/:id/status-transitions — lifecycle history (project.read)
 *
 * `:id/transition` is the Phase 2.3 "Lifecycle Workflow Engine" addition —
 * an action-sub-route exactly like `:id/deactivate`/`:id/reactivate` above
 * (and `@AuditAction`'s own documented `:transferId/approve` example): NOT
 * a nested resource, a verb-shaped action on this one record. Body:
 * `{ "targetStatus": "ACTIVE" }`. `ProjectService.transition(...)` is the
 * ONLY thing that changes `Project.status` in a controlled, validated,
 * permanently-logged way — see its header for the full step-by-step.
 *
 * Same authn-then-authz guard chain as `SbgController` — see its header.
 * `project.{read,create,update,delete}` permissions already exist in the
 * Phase 0.3 catalogue (this entity was anticipated there); no new codes
 * needed for this controller, unlike the rest of this phase's entities.
 *
 * AUDIT: `create`/`update` carry `@AuditAction('PROJECT_CREATE'|'PROJECT_UPDATE',
 * { entityType: 'Project' })` — the spec's "Project Created"/"Project Updated"
 * requirement, declaratively recorded by the global `AuditInterceptor`.
 * `PROJECT_UPDATE` matches the action string already exercised end-to-end in
 * `audit.repository.spec.ts`/`audit.interceptor.spec.ts`/the seed's audit-log
 * sample — `PROJECT_CREATE` extends that exact `<ENTITY>_<VERB>` vocabulary
 * rather than introducing a `_CREATED`/`_UPDATED` past-participle variant.
 *
 * `transition` carries NO `@AuditAction(...)` — it records `PROJECT_STATUS_
 * CHANGE` via a DIRECT `AuditService.record(...)` call inside
 * `ProjectService.transition(...)`, because the brief demands
 * `metadata: { fromStatus, toStatus }`, richer context than the declarative
 * decorator can express (see `ProjectService.transition`'s header for the
 * full rationale — this is the codebase's first direct `record(...)` call).
 *
 * `:id/status-transitions` is the Phase 2.5 addition closing the write-only
 * gap `ProjectService.getStatusTransitions`'s header documents — the FIRST
 * read path `ProjectStatusTransition` has ever had, surfaced here as a
 * nested-resource `GET` (mirroring `CalculatedMetricsController`'s
 * `organization/projects/:projectId/schedule-metrics` posture, not a
 * freestanding flat collection — "this project's lifecycle history" has no
 * independent identity to look up by its own `id`). Gated `project.read` —
 * exactly as sensitive as the project record this history belongs to, no new
 * permission code. NOT audited (a pure read, like every other `GET` here).
 * =============================================================================
 */
@Controller('organization/projects')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ProjectController {
  constructor(private readonly projectService: ProjectService) {}

  @Get()
  @RequirePermissions('project.read')
  async findAll(
    @Query('includeInactive') includeInactive?: string,
    @Query('zicId') zicId?: string,
    @Query('status') status?: string,
  ): Promise<{ projects: Project[] }> {
    const projects = await this.projectService.findAll({
      includeInactive: includeInactive === 'true',
      zicId,
      status,
    });
    return { projects };
  }

  @Get(':id')
  @RequirePermissions('project.read')
  async findOne(@Param('id') id: string): Promise<Project> {
    return this.projectService.findById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('project.create')
  @AuditAction('PROJECT_CREATE', { entityType: 'Project' })
  async create(@Body() dto: CreateProjectDto): Promise<Project> {
    return this.projectService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('project.update')
  @AuditAction('PROJECT_UPDATE', { entityType: 'Project' })
  async update(@Param('id') id: string, @Body() dto: UpdateProjectDto): Promise<Project> {
    return this.projectService.update(id, dto);
  }

  @Post(':id/deactivate')
  @RequirePermissions('project.delete')
  async deactivate(@Param('id') id: string): Promise<Project> {
    return this.projectService.deactivate(id);
  }

  @Post(':id/reactivate')
  @RequirePermissions('project.update')
  async reactivate(@Param('id') id: string): Promise<Project> {
    return this.projectService.reactivate(id);
  }

  @Post(':id/transition')
  @RequirePermissions('project.update')
  async transition(
    @Param('id') id: string,
    @Body() dto: TransitionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Project> {
    return this.projectService.transition(id, dto.targetStatus, { id: user.id, username: user.username });
  }

  @Get(':id/status-transitions')
  @RequirePermissions('project.read')
  async getStatusTransitions(@Param('id') id: string): Promise<{ transitions: ProjectStatusTransition[] }> {
    const transitions = await this.projectService.getStatusTransitions(id);
    return { transitions };
  }
}
