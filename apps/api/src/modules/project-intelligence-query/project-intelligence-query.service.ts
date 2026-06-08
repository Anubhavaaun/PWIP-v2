import { Injectable, NotFoundException } from '@nestjs/common';
import { Project, ProjectMilestone, ProjectScheduleMetric, ProjectStatusTransition } from '@prisma/client';
import { CalculatedMetricsService } from '../calculated-metrics/calculated-metrics.service';
import { ProjectFinancialService, ProjectFinancialWithVariance } from '../organization/project-financial/project-financial.service';
import { ProjectMilestoneService } from '../organization/project-milestone/project-milestone.service';
import { ProjectService } from '../organization/project/project.service';

/**
 * The Phase 2.5 "Project Intelligence" aggregate — one project, viewed
 * through every read surface Phases 2.1–2.4 already built for it, assembled
 * into the single shape `ProjectIntelligencePage` renders.
 *
 * `financial` and `scheduleMetric` are `| null` — DELIBERATELY, not `404`-able
 * sub-resources — because they describe genuinely-optional 1:1 facts about a
 * project ("does this project have a financial record yet?", "has its
 * schedule stress ever been calculated?") that are completely ordinary,
 * expected states for a freshly-created or not-yet-scheduled project to be
 * in. Forcing every caller to catch two separate `404`s just to render "—"
 * in two card slots would be exactly the kind of friction a *composing*
 * aggregate exists to absorb on its callers' behalf — see
 * `ProjectIntelligenceQueryService.loadOptional`'s header for how that
 * `404 → null` translation is performed WITHOUT masking a genuine
 * "the project itself does not exist" `404` (which this aggregate still
 * raises, loudly, exactly once, at the top).
 *
 * `milestones`/`lifecycleHistory` are plain arrays (never `null`) — "this
 * project has no milestones yet" and "this project has never transitioned"
 * are exactly as ordinary as the two `null` cases above, but their NATURAL
 * empty representation is an empty list, not an absent record; forcing `null`
 * onto them would just make every consumer write `(milestones ?? []).map(...)`
 * for no semantic gain.
 *
 * Every field's TYPE is, byte-for-byte, the type its OWNING service already
 * returns (`ProjectFinancialWithVariance`, `ProjectScheduleMetric`, …) — this
 * aggregate introduces no shapes of its own for any sub-resource, exactly the
 * "reuse outputs, do not duplicate" posture its constructing service is built
 * around. `Prisma.Decimal` fields cross the wire precisely as they do from
 * `ProjectFinancialController`/`CalculatedMetricsController` today (Nest's
 * JSON serialization calls `Decimal.toJSON()` → string) — no bespoke
 * conversion layer, because there is no bespoke DATA here to convert.
 */
export interface ProjectIntelligenceSummary {
  project: Project;
  financial: ProjectFinancialWithVariance | null;
  milestones: ProjectMilestone[];
  lifecycleHistory: ProjectStatusTransition[];
  scheduleMetric: ProjectScheduleMetric | null;
}

/**
 * ProjectIntelligenceQueryService
 * =============================================================================
 * Owns the Phase 2.5 "Project Intelligence" read layer — the aggregation
 * surface the user's three approved planning decisions converged on: build a
 * NEW backend query module (mirroring `OrganizationQueryModule`'s "one read
 * layer, many views" precedent) that COMPOSES Phases 2.1–2.4's already-built,
 * already-tested services into one project-scoped intelligence summary.
 *
 * === The one hard constraint this entire service is built to satisfy ===
 * "Reuse existing FinancialService, MilestoneService, StatusTransitionService,
 * and CalculatedMetricsService outputs. Do not duplicate variance
 * calculations, schedule-stress calculations, lifecycle logic, or workflow
 * logic inside ProjectIntelligenceQueryService." — verbatim, from the user's
 * binding design refinement. Concretely, that means:
 *
 *   - variance figures           → `ProjectFinancialService.findByProjectId`
 *     (its private `withVariance` runs; this service never re-derives
 *     `actualCost − budgetedCost` itself — see that method's own header)
 *   - schedule-stress figures    → `CalculatedMetricsService.getScheduleMetric`
 *     (the persisted, already-classified `ProjectScheduleMetric` row; this
 *     service never calls `computeScheduleStress`/`classify` directly)
 *   - lifecycle history          → `ProjectService.getStatusTransitions`
 *     (Phase 2.5's OTHER approved addition — the missing read path, called
 *     here as its first composing consumer, exactly as that method's own
 *     header anticipates)
 *   - milestones                 → `ProjectMilestoneService.findAll`
 *
 * This service contains exactly ONE piece of original logic: `loadOptional`
 * — a pure ORCHESTRATION concern (translating "this 1:1 sub-resource doesn't
 * exist yet" from a thrown `404` into a `null` field), not a re-derivation of
 * any business rule. Everything else here is composition and assembly.
 *
 * === Why a façade over SERVICES, not a raw-query repository ===
 * `OrganizationQueryService` queries raw Prisma directly because Phase 1.3
 * had no service layer to call — the entities it reads (allocations, pools,
 * employees) existed, but nothing had yet computed "staffing", "utilization",
 * or "capacity" as first-class figures. Here, the EXACT OPPOSITE is true:
 * every figure this aggregate needs (`variance`, `scheduleStressScore`,
 * `classification`, the lifecycle trail) is already computed, tested, and
 * exposed by a fully-built service. Re-querying Prisma directly and
 * re-deriving any of them would be the textbook "plausible but wrong"
 * duplication this codebase's design reviews exist to catch — two divergent
 * sources of truth for the same fact, guaranteed to drift. Composing the
 * services IS the correct shape; this is the deliberate divergence from
 * `OrganizationQueryService`'s posture, not an oversight of it.
 * =============================================================================
 */
@Injectable()
export class ProjectIntelligenceQueryService {
  constructor(
    private readonly projectService: ProjectService,
    private readonly projectFinancialService: ProjectFinancialService,
    private readonly projectMilestoneService: ProjectMilestoneService,
    private readonly calculatedMetricsService: CalculatedMetricsService,
  ) {}

  /**
   * Translates "this strictly-1:1 sub-resource does not exist yet for this
   * project" from the `404 NotFoundException` its owning service throws
   * (`ProjectFinancialService.findByProjectId`/`CalculatedMetricsService.
   * getScheduleMetric` — both `404` on "known project, no record yet", per
   * their own headers) into the `null` `ProjectIntelligenceSummary` expects.
   *
   * This catch is SAFE — it cannot silently swallow a "the project itself
   * does not exist" `404` and misreport it as "no financial record" — for
   * one structural reason: `getProjectIntelligence` calls
   * `this.projectService.findById(projectId)` FIRST, and lets that `404`
   * propagate untouched. By the time `loadOptional` runs, the project's
   * existence is already an established fact; the ONLY `NotFoundException`
   * either wrapped call can subsequently throw is its OWN "no record for
   * this (extant) project yet" variant. Re-checking that invariant inside
   * `loadOptional` itself would be the exact re-derivation this service
   * exists to avoid — the ordering in `getProjectIntelligence` IS the proof.
   */
  private async loadOptional<T>(loader: () => Promise<T>): Promise<T | null> {
    try {
      return await loader();
    } catch (error) {
      if (error instanceof NotFoundException) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Assembles the Phase 2.5 "Project Intelligence" summary for one project —
   * `404`s on the project itself (the ONE sub-resource here that genuinely
   * has no "doesn't exist yet" reading; an intelligence summary FOR a project
   * that does not exist is not a sparse summary, it is a request about
   * nothing), then composes the four sibling services' outputs verbatim.
   *
   * Run concurrently via `Promise.all` — the four calls are fully independent
   * reads with no data dependency on one another (each is keyed only on
   * `projectId`, already known); sequencing them would just be four
   * round-trips' worth of needless added latency for a page whose entire
   * purpose is "show me everything about this project, at a glance, fast".
   */
  async getProjectIntelligence(projectId: string): Promise<ProjectIntelligenceSummary> {
    const project = await this.projectService.findById(projectId);

    const [financial, milestones, lifecycleHistory, scheduleMetric] = await Promise.all([
      this.loadOptional(() => this.projectFinancialService.findByProjectId(projectId)),
      this.projectMilestoneService.findAll({ projectId }),
      this.projectService.getStatusTransitions(projectId),
      this.loadOptional(() => this.calculatedMetricsService.getScheduleMetric(projectId)),
    ]);

    return { project, financial, milestones, lifecycleHistory, scheduleMetric };
  }
}
