import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { ProjectIntelligenceQueryService, ProjectIntelligenceSummary } from './project-intelligence-query.service';

/**
 * ProjectIntelligenceQueryController
 * =============================================================================
 *   GET /organization/projects/:projectId/intelligence-summary — the Phase 2.5
 *       "Project Intelligence" aggregate (project.read)
 *
 * Routing — project-nested, exactly the shape `CalculatedMetricsController`
 * established and this controller's own header documents choosing
 * deliberately (see `ProjectIntelligenceQueryService`'s header for the full
 * "façade over services" rationale this route is the HTTP face of): "the
 * Project Intelligence summary FOR project X" has no independent identity of
 * its own to look up by an `:id` — it is, and only ever will be, a single
 * composed view OF one project, the same posture that earned
 * `schedule-metrics` its nested shape over `ProjectFinancial`'s flat one.
 * `:projectId` plays the same one-and-only-path-parameter role it plays on
 * `CalculatedMetricsController`.
 *
 * Guard chain identical to every sibling controller — `JwtAuthGuard` (authn)
 * then `PermissionsGuard` (authz) — see `SbgController`'s header for the
 * canonical explanation.
 *
 * PERMISSIONS — gated `project.read`, and ONLY `project.read`: per the user's
 * approved plan, this aggregate introduces ZERO new permission codes. An
 * "intelligence summary" is exactly as sensitive as the project record (and
 * its financial/milestone/lifecycle/schedule sub-resources) it is composed
 * FROM — every one of which is already gated `project.read` on its own
 * controller (`ProjectController`/`ProjectFinancialController`/
 * `ProjectMilestoneController`/`CalculatedMetricsController`). A caller who
 * can already read all four individually gains no new visibility by reading
 * them assembled into one response; inventing a bespoke
 * `project-intelligence.*` vocabulary for that would fragment the permission
 * model for no operational gain — the same "no new codes" reasoning
 * `CalculatedMetricsController`'s header documents for `schedule-metrics`.
 *
 * AUDIT — NO `@AuditAction(...)`. A pure, read-only composition of four other
 * already-`GET`-able views; like every other `GET` in this codebase
 * (`getScheduleMetric`, `findOne`, the entire `OrganizationQueryController`),
 * reads are never audited — only writes are.
 * =============================================================================
 */
@Controller('organization/projects/:projectId/intelligence-summary')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ProjectIntelligenceQueryController {
  constructor(private readonly projectIntelligenceQueryService: ProjectIntelligenceQueryService) {}

  @Get()
  @RequirePermissions('project.read')
  async getIntelligenceSummary(@Param('projectId') projectId: string): Promise<ProjectIntelligenceSummary> {
    return this.projectIntelligenceQueryService.getProjectIntelligence(projectId);
  }
}
