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
import { Project } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';
import { AuditAction } from '../../audit/decorators/audit-action.decorator';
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
}
