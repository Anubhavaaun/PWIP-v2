import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ProjectMilestone } from '@prisma/client';
import { AuditActor, AuditService } from '../../audit/audit.service';
import { WorkflowService } from '../../workflow/workflow.service';
import { ProjectRepository } from '../project/project.repository';
import { CreateProjectMilestoneDto, UpdateProjectMilestoneDto } from './dto/project-milestone.dto';
import { ProjectMilestoneRepository } from './project-milestone.repository';

/**
 * Service-owned status vocabulary for `ProjectMilestone.status` — the
 * `project-financial-core.prisma` header's "service-owned vocabulary: PLANNED
 * | IN_PROGRESS | COMPLETED | DELAYED | CANCELLED" made concrete and
 * enforced, exactly the role `AllocationRepository.TERMINAL_ALLOCATION_STATUSES`
 * plays for `Allocation.status` (a closed-looking-but-evolvable set the
 * service — not the schema — owns and can extend without a migration).
 */
export const MILESTONE_STATUS_VOCABULARY = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'DELAYED', 'CANCELLED'];

/**
 * ProjectMilestoneService
 * =============================================================================
 * Owns the lifecycle of `ProjectMilestone` records — the Phase 2.1 1:N
 * schedule extension of `Project` (see that model's doc-comment in
 * `project-financial-core.prisma` for its status-transition/no-`isActive`
 * soft-delete posture, deliberately mirroring `Allocation`'s — "ending [a
 * milestone] is a STATUS TRANSITION... NEVER an in-place deletion").
 *
 * Validation owned here — the spec names four rules for this service:
 *
 *   1. CRUD operations             — `create`/`findById`/`findAll`/`update`
 *   2. Sequence enforcement        — `assertSequenceValid` (DTO-mirrored
 *      `>= 1` re-assertion, the service-layer half of the hand-authored
 *      `project_milestones_sequence_positive` CHECK) PLUS
 *      `assertSequenceAvailable` (the friendly `409` half of
 *      `@@unique([projectId, sequence])` — exactly the "surface the cross-row
 *      constraint as a clean 4xx, not an opaque 500" rationale
 *      `ProjectService.create`'s `code`-uniqueness check documents,
 *      generalized to a compound key)
 *   3. Planned vs Actual validation — `assertActualDateConsistency`: a
 *      milestone cannot be marked `COMPLETED` without an `actualDate` — the
 *      data-completeness rule the future "Schedule Stress" / delay-factor
 *      computations (`calculated-metrics.prisma`'s placeholder names them as
 *      consumers of exactly this planned-vs-actual pair) depend on existing
 *      for every completed milestone, not optionally
 *   4. Status updates              — plain `status` field updates via
 *      `update`, validated against `MILESTONE_STATUS_VOCABULARY` (mirrors how
 *      `AllocationService.update` handles `status` transitions — a field
 *      update, not a dedicated action route; see that controller's header
 *      for why no nested/action routes exist for status changes here either)
 *
 * `assertProjectExists` mirrors `AllocationService`'s identically-named
 * cross-entity FK pre-check exactly.
 *
 * Audit ("ProjectMilestone Created"/"ProjectMilestone Updated") is recorded
 * declaratively at the controller — see `ProjectMilestoneController`'s header.
 *
 * === Phase 2.3 — `transition`: the controlled path for `status` changes ===
 * `update(...)` above still accepts a bare `status` field validated against
 * `MILESTONE_STATUS_VOCABULARY` (unchanged — retiring it would break
 * `UpdateProjectMilestoneDto`'s existing Phase 2.2 contract and tests, an
 * undiscussed breaking change outside this phase's scope; see
 * `ProjectService`'s identical note on `UpdateProjectDto.status`).
 * `transition(...)` is the new, far more rigorous SECOND path: it routes
 * every move through `WorkflowService.WORKFLOW_DEFINITIONS.ProjectMilestone`'s
 * five-state machine (the brief's four states PLUS `DELAYED` — see that map's
 * doc-comment for why), re-asserts Rule 3 ("Planned vs Actual validation" —
 * `COMPLETED` requires an `actualDate`) against the EXISTING record exactly
 * as `update` does when its patch is silent on `actualDate`, and records a
 * richly-contextualized `PROJECT_MILESTONE_STATUS_CHANGE` audit entry via a
 * DIRECT `AuditService.record(...)` call (see `ProjectService.transition`'s
 * header for why, not `@AuditAction(...)`, that is the right tool here).
 * Reach for `transition` — it is the validated, audited, "controlled
 * workflow transition" the brief's objective describes.
 * =============================================================================
 */
@Injectable()
export class ProjectMilestoneService {
  constructor(
    private readonly projectMilestoneRepository: ProjectMilestoneRepository,
    private readonly projectRepository: ProjectRepository,
    private readonly workflowService: WorkflowService,
    private readonly auditService: AuditService,
  ) {}

  private assertSequenceValid(sequence: number | undefined): void {
    if (sequence !== undefined && sequence < 1) {
      throw new BadRequestException('sequence must be a positive integer (>= 1)');
    }
  }

  private assertStatusKnown(status: string | undefined): void {
    if (status !== undefined && !MILESTONE_STATUS_VOCABULARY.includes(status)) {
      throw new BadRequestException(
        `status '${status}' is not recognised — expected one of: ${MILESTONE_STATUS_VOCABULARY.join(', ')}`,
      );
    }
  }

  /**
   * Rule 3 — "Planned vs Actual validation": the one cross-field, status-
   * dependent rule no single-column constraint can express (the same division
   * of labour `AllocationService.assertWithinConcurrentCap` embodies for
   * `Allocation`'s cross-row rule). A milestone moving to — or already at —
   * `COMPLETED` must carry an `actualDate`; every OTHER status (including the
   * other terminal status, `CANCELLED` — an abandoned milestone has no actual
   * completion to record) is unconstrained here.
   */
  private assertActualDateConsistency(status: string, actualDate: Date | null): void {
    if (status === 'COMPLETED' && !actualDate) {
      throw new BadRequestException("a milestone cannot be marked 'COMPLETED' without an actualDate");
    }
  }

  private async assertProjectExists(projectId: string): Promise<void> {
    const project = await this.projectRepository.findById(projectId);
    if (!project) {
      throw new NotFoundException(`Project '${projectId}' was not found`);
    }
  }

  /**
   * Rule 2 (cont.) — the friendly-`409`-before-DB-constraint half of
   * `@@unique([projectId, sequence])`. `excludeId` lets `update` exclude the
   * row being revised from comparison against itself — mirrors
   * `AllocationRepository.findOverlapping`'s `excludeId` exactly.
   */
  private async assertSequenceAvailable(projectId: string, sequence: number, excludeId?: string): Promise<void> {
    const existing = await this.projectMilestoneRepository.findByProjectIdAndSequence(projectId, sequence);
    if (existing && existing.id !== excludeId) {
      throw new ConflictException(`Project '${projectId}' already has a milestone at sequence ${sequence}`);
    }
  }

  async create(dto: CreateProjectMilestoneDto): Promise<ProjectMilestone> {
    this.assertSequenceValid(dto.sequence);
    this.assertStatusKnown(dto.status);

    const actualDate = dto.actualDate ? new Date(dto.actualDate) : null;
    this.assertActualDateConsistency(dto.status, actualDate);

    await this.assertProjectExists(dto.projectId);
    await this.assertSequenceAvailable(dto.projectId, dto.sequence);

    return this.projectMilestoneRepository.create({
      sequence: dto.sequence,
      title: dto.title,
      description: dto.description,
      plannedDate: new Date(dto.plannedDate),
      actualDate: actualDate ?? undefined,
      status: dto.status,
      project: { connect: { id: dto.projectId } },
    });
  }

  async findById(id: string): Promise<ProjectMilestone> {
    const milestone = await this.projectMilestoneRepository.findById(id);
    if (!milestone) {
      throw new NotFoundException(`ProjectMilestone '${id}' was not found`);
    }
    return milestone;
  }

  async findAll(options: { projectId?: string; status?: string } = {}): Promise<ProjectMilestone[]> {
    return this.projectMilestoneRepository.findMany(options);
  }

  async update(id: string, dto: UpdateProjectMilestoneDto): Promise<ProjectMilestone> {
    this.assertSequenceValid(dto.sequence);
    this.assertStatusKnown(dto.status);

    const existing = await this.findById(id);

    // Merge the patch onto the existing record to determine the EFFECTIVE
    // candidate status/actualDate — `assertActualDateConsistency` must reason
    // about what the row will look like AFTER this update, not its prior
    // state (mirrors `AllocationService.update`'s merge-then-validate posture).
    const status = dto.status !== undefined ? dto.status : existing.status;
    const actualDate = dto.actualDate !== undefined ? new Date(dto.actualDate) : existing.actualDate;
    this.assertActualDateConsistency(status, actualDate);

    if (dto.sequence !== undefined && dto.sequence !== existing.sequence) {
      await this.assertSequenceAvailable(existing.projectId, dto.sequence, id);
    }

    const data: Prisma.ProjectMilestoneUpdateInput = {
      ...(dto.sequence !== undefined ? { sequence: dto.sequence } : {}),
      ...(dto.title !== undefined ? { title: dto.title } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.plannedDate !== undefined ? { plannedDate: new Date(dto.plannedDate) } : {}),
      ...(dto.actualDate !== undefined ? { actualDate: new Date(dto.actualDate) } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
    };

    return this.projectMilestoneRepository.update(id, data);
  }

  /**
   * Milestone Lifecycle API — the brief's §7, identical shape to
   * `ProjectService.transition`/`ProjectFinancialService.transition` (see
   * the former's header for the full step-by-step this mirrors): load →
   * re-assert Rule 3 against the EXISTING record → `WorkflowService.
   * executeTransition` (validate THEN persist; `409` with current/requested/
   * allowed states on an illegal move — e.g. `COMPLETED → IN_PROGRESS`) →
   * direct `AuditService.record(...)` carrying `PROJECT_MILESTONE_STATUS_
   * CHANGE` + `{ fromStatus, toStatus }` metadata.
   *
   * The Rule-3 re-assertion is the one entity-specific wrinkle this
   * `transition` carries that the other two do not: `assertActualDateConsistency`
   * is a cross-field, status-DEPENDENT invariant `WorkflowService` — generic,
   * and deliberately ignorant of what "COMPLETED" or "actualDate" MEAN for
   * any particular entity — neither knows about nor should. Skipping it here
   * would let `POST :id/transition { targetStatus: 'COMPLETED' }` create
   * exactly the data-completeness gap `update(...)` already refuses to
   * create — the transition path must be AT LEAST as strict as the path it
   * is meant to supersede, never a laxer back door around the same rule.
   * (The transition body carries no `actualDate` of its own — `{ "targetStatus":
   * "..." }`, per the brief's §5 shape — so only the EXISTING record's value
   * is in play here, mirroring exactly the branch of `update`'s merge-then-
   * validate logic where "the patch is silent on `actualDate`".)
   */
  async transition(id: string, targetStatus: string, actor: AuditActor): Promise<ProjectMilestone> {
    const milestone = await this.findById(id);
    const fromStatus = milestone.status;

    this.assertActualDateConsistency(targetStatus, milestone.actualDate);

    const updated = await this.workflowService.executeTransition({
      entityType: 'ProjectMilestone',
      currentState: fromStatus,
      targetState: targetStatus,
      persist: (targetState) => this.projectMilestoneRepository.update(id, { status: targetState }),
    });

    await this.auditService.record({
      entityType: 'ProjectMilestone',
      entityId: id,
      action: 'PROJECT_MILESTONE_STATUS_CHANGE',
      actor,
      metadata: { fromStatus, toStatus: targetStatus },
    });

    return updated;
  }
}
