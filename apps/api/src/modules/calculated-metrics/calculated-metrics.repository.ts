import { Injectable } from '@nestjs/common';
import { Prisma, ProjectScheduleMetric } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * CalculatedMetricsRepository
 * =============================================================================
 * Thin Prisma data-access layer for `ProjectScheduleMetric` — the Phase 2.4
 * "Schedule Stress" latest-only derived record (see `calculated-metrics.
 * prisma`'s header for the full "why persisted, why latest-only" design
 * review).
 *
 * Only two operations exist, by design — there is no `create`/`update`/
 * `findById`/`findMany` here, unlike every Phase 1.2/2.x sibling repository:
 *
 *   - `findByProjectId` — the ONE read this latest-only, strictly-1:1
 *     (`projectId @unique`) record needs. There is no independent `id`-keyed
 *     lookup path exposed anywhere above this layer (the controller is
 *     project-nested — `GET .../projects/:projectId/schedule-metrics` — never
 *     `GET .../schedule-metrics/:id`), so no `findById` is provided. Mirrors
 *     `ProjectFinancialRepository.findByProjectId` exactly.
 *
 *   - `upsert` — the ONE write this record ever receives. Every recalculation
 *     either creates the project's first-ever metric row or OVERWRITES its
 *     current one in place — there is no separate "create" vs. "update" fact
 *     to distinguish at the call site (unlike `ProjectFinancial`, which
 *     refuses a second record via `assertNoExistingFinancial` and so genuinely
 *     needs both). `Prisma`'s `upsert`, keyed on the generated `projectId`
 *     unique constraint, is exactly the one primitive this latest-only shape
 *     calls for — see the model doc-comment's "OVERWRITES this row in place
 *     (`upsert` keyed on `projectId`)" note.
 * =============================================================================
 */
@Injectable()
export class CalculatedMetricsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByProjectId(projectId: string): Promise<ProjectScheduleMetric | null> {
    return this.prisma.projectScheduleMetric.findUnique({ where: { projectId } });
  }

  async upsert(
    projectId: string,
    data: Omit<Prisma.ProjectScheduleMetricCreateInput, 'project'>,
  ): Promise<ProjectScheduleMetric> {
    return this.prisma.projectScheduleMetric.upsert({
      where: { projectId },
      create: { ...data, project: { connect: { id: projectId } } },
      update: data,
    });
  }
}
