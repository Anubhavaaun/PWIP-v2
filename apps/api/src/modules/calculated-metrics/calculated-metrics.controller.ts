import { Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ProjectScheduleMetric } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/auth.service';
import { CalculatedMetricsService } from './calculated-metrics.service';

/**
 * CalculatedMetricsController
 * =============================================================================
 *   GET  /organization/projects/:projectId/schedule-metrics             — current figure   (project.read)
 *   POST /organization/projects/:projectId/schedule-metrics/recalculate — recalculate & persist (project.update)
 *
 * Routing — the ONE deliberate departure from `ProjectFinancialController`'s
 * "flat `organization/<plural-entity>` … there is no nested-resource
 * precedent anywhere in this codebase" posture (see that controller's
 * header). `ProjectScheduleMetric` earns the nested shape
 * `organization/projects/:projectId/schedule-metrics` that `financial`
 * explicitly declined, for two reasons neither `ProjectFinancial` nor
 * `ProjectMilestone` shares:
 *   - it has no independent identity a caller would ever look up by its own
 *     `id` — every access is, and only ever will be, "the current figure FOR
 *     project X" (no `GET .../schedule-metrics/:id`, no list endpoint, no
 *     `?projectId=` filter — there IS no plural collection to filter);
 *   - the brief's own action name — `POST .../schedule-metrics/recalculate`
 *     — is a verb on "this project's schedule metrics", not a CRUD operation
 *     on a freestanding resource; nesting it under the project says exactly
 *     that, in the URL itself.
 * `:projectId` therefore plays the role `:id` plays on every flat controller
 * — the one and only path parameter, resolved straight to
 * `CalculatedMetricsService`'s `projectId`-keyed methods.
 *
 * Guard chain identical to every sibling controller in this codebase —
 * `JwtAuthGuard` (authn) then `PermissionsGuard` (authz against
 * `@RequirePermissions(...)`) — see `ProjectController`'s header for the
 * canonical explanation of that ordering.
 *
 * PERMISSIONS — per the user's explicit decision #2 ("GET -> project.read,
 * POST recalculate -> project.update, no new permission codes"): this
 * controller introduces ZERO new permission codes, reusing exactly the same
 * two `project.*` codes `ProjectFinancialController`/`ProjectMilestone
 * Controller` already gate their read/write routes on. A schedule-stress
 * figure is exactly as sensitive as the project data it is derived FROM —
 * inventing a bespoke `calculated-metrics.*` vocabulary for a single derived
 * sub-resource would fragment the permission model for no operational gain.
 *
 * AUDIT — `recalculate` carries NO `@AuditAction(...)`. Exactly like
 * `ProjectFinancialController.transition`, `CalculatedMetricsService.
 * recalculate` records `PROJECT_SCHEDULE_METRIC_RECALCULATED` via a DIRECT
 * `AuditService.record(...)` call so it can carry the full computed-figure
 * `metadata` (`totalMilestones`/`totalDelayedDays`/`totalOverdueDays`/
 * `scheduleStressScore`/`classification`) that no declarative interceptor
 * could infer from the request/response shape alone — see that method's
 * header. `getScheduleMetric` (a pure read) is, like every other `GET` in
 * this codebase, intentionally NOT audited.
 * =============================================================================
 */
@Controller('organization/projects/:projectId/schedule-metrics')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CalculatedMetricsController {
  constructor(private readonly calculatedMetricsService: CalculatedMetricsService) {}

  @Get()
  @RequirePermissions('project.read')
  async getScheduleMetric(@Param('projectId') projectId: string): Promise<ProjectScheduleMetric> {
    return this.calculatedMetricsService.getScheduleMetric(projectId);
  }

  @Post('recalculate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('project.update')
  async recalculate(
    @Param('projectId') projectId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjectScheduleMetric> {
    return this.calculatedMetricsService.recalculate(projectId, { id: user.id, username: user.username });
  }
}
