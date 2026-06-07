import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ProjectMilestone, ProjectScheduleMetric } from '@prisma/client';
import { AuditActor, AuditService } from '../audit/audit.service';
import { ProjectMilestoneRepository } from '../organization/project-milestone/project-milestone.repository';
import { ProjectRepository } from '../organization/project/project.repository';
import { CalculatedMetricsRepository } from './calculated-metrics.repository';

/**
 * Statuses excluded from every Schedule Stress computation — `CANCELLED`
 * milestones are skipped entirely (they contribute to NEITHER
 * `totalMilestones` nor either day-total). This is the EXACT SAME status, in
 * the EXACT SAME file's domain, for the EXACT SAME reason
 * `ProjectMilestoneService.assertActualDateConsistency`'s doc-comment already
 * drew: "an abandoned milestone has no actual completion to record" — scoring
 * a project's schedule against work it explicitly chose to abandon would be a
 * category error, not a measurement. Named as its own exported constant
 * (rather than inlined as a string-literal comparison) for the same
 * single-sourced-vocabulary reason `TERMINAL_MILESTONE_STATUSES` is —
 * deliberately a STRICT SUBSET of it: a `COMPLETED` milestone is very much
 * still scored (it is the success case the whole computation exists to
 * recognise); only `CANCELLED` work is excluded from the count.
 */
export const SCHEDULE_STRESS_EXCLUDED_STATUSES = ['CANCELLED'];

/**
 * Hard-coded Schedule Stress classification thresholds — see
 * `calculated-metrics.prisma`'s header for why these are a documented, named
 * constant here rather than rows in `configuration-masters.prisma`'s
 * (currently empty) "Health Thresholds" placeholder: that domain does not
 * exist yet, and faking it would be the same "plausible but wrong" shape this
 * codebase's design reviews repeatedly reject. When it DOES exist, these
 * numbers move there VERBATIM, by name — only their storage location changes,
 * never the classification LOGIC below (`classify`).
 *
 * Bands (per the user's explicit approval — inclusive lower bound, mirroring
 * `Allocation`'s inclusive-boundary precedent the model doc-comment names):
 *   ON_TRACK    : score === 0
 *   LOW_RISK    : 0 <  score <= 7
 *   MEDIUM_RISK : 7 <  score <= 30
 *   HIGH_RISK   : score  > 30
 *
 * Expressed here as the two band-defining UPPER bounds (`LOW_RISK_MAX`/
 * `MEDIUM_RISK_MAX`) — `ON_TRACK`'s boundary is simply "exactly zero" and
 * `HIGH_RISK` is "everything past `MEDIUM_RISK_MAX`", so only two numbers are
 * actually needed to fully determine all four bands; encoding redundant
 * "MIN" companions would just be two more places for the bands to silently
 * drift out of sync with each other.
 */
export const SCHEDULE_STRESS_CLASSIFICATION_THRESHOLDS = {
  LOW_RISK_MAX: 7,
  MEDIUM_RISK_MAX: 30,
};

/** The four-band Schedule Stress vocabulary `CalculatedMetricsService` owns — see `SCHEDULE_STRESS_CLASSIFICATION_THRESHOLDS` for the numeric bands these names bucket a score into. Free-form `String` at the schema layer (continuing the "no enums for evolving, service-owned vocabularies" posture); this union is the TypeScript-side single source of truth for the four spellings the service ever produces. */
export type ScheduleStressClassification = 'ON_TRACK' | 'LOW_RISK' | 'MEDIUM_RISK' | 'HIGH_RISK';

/**
 * The pure, side-effect-free computation at this service's heart — isolated
 * from Prisma/repository/audit concerns specifically so it can be exercised
 * in total isolation (no DB, no mocks beyond plain objects) across every
 * edge case the formula's bands and clamps create. Mirrors the
 * "`withVariance` is a pure function over a loaded record" shape
 * `ProjectFinancialService` established — except this one walks an array,
 * not a single row, because Schedule Stress is an O(N) aggregation (see the
 * schema header's "why persisted" rationale, point (a)).
 *
 * Implements EXACTLY the algorithm `calculated-metrics.prisma`'s
 * `ProjectScheduleMetric` doc-comment specifies:
 *
 *   1. Skip every `CANCELLED` milestone entirely (excluded from all three
 *      counters — see `SCHEDULE_STRESS_EXCLUDED_STATUSES`).
 *   2. For every remaining milestone:
 *      - HAS `actualDate`                → `max(0, actualDate − plannedDate)`
 *        days added to `totalDelayedDays` (early/on-time ⇒ zero; "stress
 *        only accumulates, it does not net out")
 *      - no `actualDate`, `plannedDate <= asOf` → `asOf − plannedDate` days
 *        added to `totalOverdueDays` (an open commitment already missed)
 *      - no `actualDate`, `plannedDate >  asOf` → silent; counted in
 *        `totalMilestones` only
 *   3. `scheduleStressScore = round((totalDelayedDays + totalOverdueDays) /
 *      totalMilestones, 2)`, `null` when `totalMilestones === 0`
 *   4. `classification` buckets that score via
 *      `SCHEDULE_STRESS_CLASSIFICATION_THRESHOLDS` (`classify`), `null`
 *      exactly when the score itself is `null`.
 *
 * `asOf` stands in for `calculatedAt` — passed explicitly (not read from
 * `Date.now()` inside) so this function stays a pure, deterministic
 * computation over its inputs: the same milestones + the same `asOf` ALWAYS
 * produce the same figures, in tests and in production alike.
 *
 * Day-differences are computed via whole-millisecond subtraction divided by
 * the standard day length and `Math.floor`'d to a whole-day count — the same
 * "truncate, don't round, a partial day into a whole one" posture date-diff
 * computations conventionally take (a milestone six hours overdue is
 * meaningfully "overdue", but not yet a full day of it).
 */
export interface ScheduleStressComputation {
  totalMilestones: number;
  totalDelayedDays: number;
  totalOverdueDays: number;
  scheduleStressScore: number | null;
  classification: ScheduleStressClassification | null;
}

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

function daysBetween(earlier: Date, later: Date): number {
  return Math.floor((later.getTime() - earlier.getTime()) / MILLISECONDS_PER_DAY);
}

/**
 * Buckets a non-null score into its `ScheduleStressClassification` band —
 * the standalone classification half of the algorithm, exported separately
 * from `computeScheduleStress` so it can be unit-tested directly against
 * every boundary value (`0`, `7`, `7.01`, `30`, `30.01`, …) without needing
 * to construct a milestone array that produces each exact score.
 */
export function classify(score: number): ScheduleStressClassification {
  if (score === 0) {
    return 'ON_TRACK';
  }
  if (score <= SCHEDULE_STRESS_CLASSIFICATION_THRESHOLDS.LOW_RISK_MAX) {
    return 'LOW_RISK';
  }
  if (score <= SCHEDULE_STRESS_CLASSIFICATION_THRESHOLDS.MEDIUM_RISK_MAX) {
    return 'MEDIUM_RISK';
  }
  return 'HIGH_RISK';
}

/**
 * The pure aggregation — see `ScheduleStressComputation`'s header for the
 * full algorithm this implements. Takes the RAW milestone list (including
 * any `CANCELLED` rows — exclusion happens HERE, not at the call site) and
 * the `asOf` instant the overdue-days computation anchors to.
 */
export function computeScheduleStress(
  milestones: Pick<ProjectMilestone, 'plannedDate' | 'actualDate' | 'status'>[],
  asOf: Date,
): ScheduleStressComputation {
  const eligible = milestones.filter((m) => !SCHEDULE_STRESS_EXCLUDED_STATUSES.includes(m.status));

  let totalDelayedDays = 0;
  let totalOverdueDays = 0;

  for (const milestone of eligible) {
    if (milestone.actualDate !== null) {
      totalDelayedDays += Math.max(0, daysBetween(milestone.plannedDate, milestone.actualDate));
    } else if (milestone.plannedDate.getTime() <= asOf.getTime()) {
      totalOverdueDays += Math.max(0, daysBetween(milestone.plannedDate, asOf));
    }
    // else: open milestone, still in the future — silent (counted below only)
  }

  const totalMilestones = eligible.length;

  if (totalMilestones === 0) {
    return { totalMilestones, totalDelayedDays, totalOverdueDays, scheduleStressScore: null, classification: null };
  }

  const scheduleStressScore = Number(((totalDelayedDays + totalOverdueDays) / totalMilestones).toFixed(2));

  return {
    totalMilestones,
    totalDelayedDays,
    totalOverdueDays,
    scheduleStressScore,
    classification: classify(scheduleStressScore),
  };
}

/**
 * CalculatedMetricsService
 * =============================================================================
 * Owns the Phase 2.4 "Schedule Stress" engine — the FIRST real capability of
 * the `calculated-metrics` domain (see `calculated-metrics.prisma`'s header
 * for the full "why ONLY Schedule Stress, why persisted, why latest-only"
 * design review this service is the implementation of).
 *
 * Two capabilities, mirroring the brief's exact two-route shape:
 *
 *   - `getScheduleMetric(projectId)` — read the CURRENT persisted figure.
 *     `404`s on an unknown project (mirrors every sibling service's
 *     `assertProjectExists`-shaped guard) AND, distinctly, on a known
 *     project that has never been recalculated — "this project exists but
 *     has no schedule-stress figure yet" is a genuinely different fact than
 *     "this project does not exist", and callers (dashboards, alerting)
 *     need to be able to tell the two apart rather than receiving the same
 *     opaque `404` for both.
 *
 *   - `recalculate(projectId, actor)` — the ONE controlled write path (see
 *     the model doc-comment's "Recalculation: explicit, actor-attributed,
 *     audited — never automatic"). Loads the project's non-cancelled
 *     milestones, runs them through the pure `computeScheduleStress`,
 *     `upsert`s the latest-only row, and records a
 *     `PROJECT_SCHEDULE_METRIC_RECALCULATED` audit entry carrying the full
 *     computed figures as `metadata` — the permanent record `AuditLog`
 *     exists to capture (see the schema header's "provenance, not
 *     permanence" section on why `AuditLog`, not a second persisted table,
 *     is where the HISTORY of recalculations lives).
 *
 * Audit recorded via a DIRECT `AuditService.record(...)` call — NOT
 * `@AuditAction(...)` — for the exact same reason
 * `ProjectFinancialService.transition` takes that path: the metadata this
 * action carries (`totalMilestones`, `totalDelayedDays`, `totalOverdueDays`,
 * `scheduleStressScore`, `classification`) is computed INSIDE the service,
 * not derivable from the controller's request/response shape alone.
 * =============================================================================
 */
@Injectable()
export class CalculatedMetricsService {
  constructor(
    private readonly calculatedMetricsRepository: CalculatedMetricsRepository,
    private readonly projectRepository: ProjectRepository,
    private readonly projectMilestoneRepository: ProjectMilestoneRepository,
    private readonly auditService: AuditService,
  ) {}

  private async assertProjectExists(projectId: string): Promise<void> {
    const project = await this.projectRepository.findById(projectId);
    if (!project) {
      throw new NotFoundException(`Project '${projectId}' was not found`);
    }
  }

  async getScheduleMetric(projectId: string): Promise<ProjectScheduleMetric> {
    await this.assertProjectExists(projectId);

    const metric = await this.calculatedMetricsRepository.findByProjectId(projectId);
    if (!metric) {
      throw new NotFoundException(`Project '${projectId}' has not had its schedule stress calculated yet`);
    }

    return metric;
  }

  async recalculate(projectId: string, actor: AuditActor): Promise<ProjectScheduleMetric> {
    await this.assertProjectExists(projectId);

    const milestones = await this.projectMilestoneRepository.findMany({ projectId });
    const calculatedAt = new Date();
    const computation = computeScheduleStress(milestones, calculatedAt);

    const data: Omit<Prisma.ProjectScheduleMetricCreateInput, 'project'> = {
      totalMilestones: computation.totalMilestones,
      totalDelayedDays: computation.totalDelayedDays,
      totalOverdueDays: computation.totalOverdueDays,
      scheduleStressScore:
        computation.scheduleStressScore !== null ? new Prisma.Decimal(computation.scheduleStressScore) : null,
      classification: computation.classification,
      calculatedAt,
      calculatedByUserId: actor.id,
    };

    const persisted = await this.calculatedMetricsRepository.upsert(projectId, data);

    await this.auditService.record({
      entityType: 'ProjectScheduleMetric',
      entityId: persisted.id,
      action: 'PROJECT_SCHEDULE_METRIC_RECALCULATED',
      actor,
      metadata: {
        projectId,
        totalMilestones: computation.totalMilestones,
        totalDelayedDays: computation.totalDelayedDays,
        totalOverdueDays: computation.totalOverdueDays,
        scheduleStressScore: computation.scheduleStressScore,
        classification: computation.classification,
      },
    });

    return persisted;
  }
}
