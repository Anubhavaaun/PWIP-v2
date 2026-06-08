import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Project, ProjectStatusTransition } from '@prisma/client';
import { AuditActor, AuditService } from '../../audit/audit.service';
import { WorkflowService } from '../../workflow/workflow.service';
import { ZicRepository } from '../zic/zic.repository';
import { CreateProjectDto, UpdateProjectDto } from './dto/project.dto';
import { ProjectRepository } from './project.repository';

/**
 * ProjectService
 * =============================================================================
 * Owns the lifecycle of `Project` records.
 *
 * Validation owned here (the spec names "projectValue must be >= 0" for this
 * entity specifically):
 *   - `projectValue >= 0` — re-asserted HERE, in the service, even though the
 *     DTO already carries `@Min(0)` and the migration carries a hand-authored
 *     `CHECK (project_value >= 0)` constraint (see the model's AMENDMENT 1
 *     header comment). This is not redundancy for its own sake: the service
 *     is the one layer that sits between EVERY caller (HTTP today; whatever
 *     internal orchestration — e.g. a future bulk-import or recalculation
 *     job — calls `ProjectService` directly tomorrow) and the database, so it
 *     is the only place a `>= 0` violation can be guaranteed to surface as a
 *     clean `400 Bad Request` rather than either a `class-validator` 422 (HTTP
 *     callers only) or an opaque constraint-violation `500` (everyone else).
 *     Three layers, three distinct failure-shape guarantees — exactly the
 *     "mandatory AND non-negative... must never be allowed to corrupt" posture
 *     the schema's AMENDMENT 1 comment insists on.
 *   - `code` uniqueness — same rationale as `SbgService`/etc.
 *   - `zicId` existence — same FK pre-check rationale as `ZicService`'s `sbgId`.
 *
 * Audit ("Project Created"/"Project Updated") is recorded declaratively at
 * the controller via `@AuditAction(...)` — see `ProjectController`'s header.
 * `transition` is the one exception — see its own doc-comment for why it
 * reaches for `AuditService.record(...)` directly instead.
 *
 * Soft-delete only — see `SbgService`'s header for the hierarchy-wide rationale.
 *
 * === Phase 2.3 — `transition`: the ONE controlled path for status changes ===
 * `update(...)` above still accepts a bare `status` field (unchanged from
 * Phase 1.2 — see `UpdateProjectDto`) — removing it would silently break
 * that DTO's existing contract AND every test exercising it, an undiscussed
 * breaking change the Phase 2.3 brief never asked for. What Phase 2.3 adds
 * is a SECOND, far more rigorous path — `transition(...)` — that is the
 * right one to use going forward: it validates the move against
 * `WorkflowService.WORKFLOW_DEFINITIONS.Project`'s six-state machine (`409`
 * with current/requested/allowed states on an illegal move — e.g. the
 * brief's own `COMPLETED → ACTIVE` example), persists ONLY after that
 * validation clears, appends a permanent row to `project_status_transitions`
 * (the table Phase 2.1 built and documented as exactly this phase's job to
 * populate), and records a richly-contextualized `PROJECT_STATUS_CHANGE`
 * audit entry. A bare `PATCH { status }` does none of that — it is the
 * "ad-hoc status update" the brief's objective names as the thing to
 * eliminate, left in place only because retiring it is a Phase 2.2-contract
 * change outside this phase's stated scope. Reach for `transition`.
 * =============================================================================
 */
@Injectable()
export class ProjectService {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly zicRepository: ZicRepository,
    private readonly workflowService: WorkflowService,
    private readonly auditService: AuditService,
  ) {}

  private assertProjectValueValid(projectValue: number | undefined): void {
    if (projectValue !== undefined && projectValue < 0) {
      throw new BadRequestException('projectValue must be greater than or equal to 0');
    }
  }

  private async assertZicExists(zicId: string): Promise<void> {
    const zic = await this.zicRepository.findById(zicId);
    if (!zic) {
      throw new NotFoundException(`ZIC '${zicId}' was not found`);
    }
  }

  async create(dto: CreateProjectDto): Promise<Project> {
    this.assertProjectValueValid(dto.projectValue);

    const existing = await this.projectRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictException(`A Project with code '${dto.code}' already exists`);
    }
    await this.assertZicExists(dto.zicId);

    return this.projectRepository.create({
      code: dto.code,
      name: dto.name,
      description: dto.description,
      projectValue: new Prisma.Decimal(dto.projectValue),
      status: dto.status,
      plannedStartDate: dto.plannedStartDate ? new Date(dto.plannedStartDate) : undefined,
      plannedEndDate: dto.plannedEndDate ? new Date(dto.plannedEndDate) : undefined,
      actualEndDate: dto.actualEndDate ? new Date(dto.actualEndDate) : undefined,
      zic: { connect: { id: dto.zicId } },
    });
  }

  async findById(id: string): Promise<Project> {
    const project = await this.projectRepository.findById(id);
    if (!project) {
      throw new NotFoundException(`Project '${id}' was not found`);
    }
    return project;
  }

  async findAll(
    options: { includeInactive?: boolean; zicId?: string; status?: string } = {},
  ): Promise<Project[]> {
    return this.projectRepository.findMany(options);
  }

  async update(id: string, dto: UpdateProjectDto): Promise<Project> {
    this.assertProjectValueValid(dto.projectValue);
    await this.findById(id);
    if (dto.zicId !== undefined) {
      await this.assertZicExists(dto.zicId);
    }

    const data: Prisma.ProjectUpdateInput = {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.projectValue !== undefined ? { projectValue: new Prisma.Decimal(dto.projectValue) } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      ...(dto.plannedStartDate !== undefined ? { plannedStartDate: new Date(dto.plannedStartDate) } : {}),
      ...(dto.plannedEndDate !== undefined ? { plannedEndDate: new Date(dto.plannedEndDate) } : {}),
      ...(dto.actualEndDate !== undefined ? { actualEndDate: new Date(dto.actualEndDate) } : {}),
      ...(dto.zicId !== undefined ? { zic: { connect: { id: dto.zicId } } } : {}),
    };

    return this.projectRepository.update(id, data);
  }

  async deactivate(id: string): Promise<Project> {
    await this.findById(id);
    return this.projectRepository.setActive(id, false);
  }

  async reactivate(id: string): Promise<Project> {
    await this.findById(id);
    return this.projectRepository.setActive(id, true);
  }

  /**
   * Project Lifecycle API — the brief's §5, implemented as the controlled
   * "ONE path for status changes" its objective calls for:
   *
   *   1. Load the current record (404 if it does not exist — same posture
   *      as every other id-keyed operation here).
   *   2. Hand `currentState`/`targetState` to `WorkflowService.executeTransition`,
   *      supplying `persist` as a thin closure over `projectRepository.update`.
   *      `executeTransition` validates FIRST — an illegal move (e.g.
   *      `COMPLETED → ACTIVE`) throws `ConflictException` (409, current/
   *      requested/allowed states) and `persist` is never invoked, so the
   *      record is never touched. Only a legal move reaches step 3.
   *   3. Append a permanent `project_status_transitions` row — turning the
   *      table Phase 2.1 built, migrated, and documented as
   *      "`ProjectLifecycleService` (Phase 2.3) will own" into the populated
   *      governance trail it was always meant to become (see
   *      `ProjectRepository.recordStatusTransition`'s header for the full
   *      rationale). `actor` is mandatory here — every transition is an
   *      authenticated, permissioned act (`project.update`, behind
   *      `JwtAuthGuard`); there is no "system-initiated" project transition
   *      this phase defines.
   *   4. Record `PROJECT_STATUS_CHANGE` via `AuditService.record(...)`
   *      DIRECTLY — not `@AuditAction(...)` — because the brief's §5 demands
   *      `metadata: { fromStatus, toStatus }`, exactly the "record the
   *      *before* and *after* values" richness `@AuditAction(...)`'s own
   *      doc-comment names as beyond what it can express, and what
   *      `AuditService.record(...)` direct calls exist for. This is the
   *      first direct call site in the codebase — the declarative decorator
   *      remains correct (and used) for `create`/`update`'s "log that it
   *      happened" needs; this is the "log *exactly what changed*" need it
   *      was always meant to complement, not compete with.
   *
   * Returns the updated `Project` — the same shape `update(...)` returns,
   * so callers can treat a successful transition exactly like any other
   * successful mutation.
   */
  async transition(id: string, targetStatus: string, actor: AuditActor): Promise<Project> {
    const project = await this.findById(id);
    const fromStatus = project.status;

    const updated = await this.workflowService.executeTransition({
      entityType: 'Project',
      currentState: fromStatus,
      targetState: targetStatus,
      persist: (targetState) => this.projectRepository.update(id, { status: targetState }),
    });

    await this.projectRepository.recordStatusTransition({
      projectId: id,
      fromStatus,
      toStatus: targetStatus,
      actorUserId: actor.id,
      actorUsername: actor.username,
    });

    await this.auditService.record({
      entityType: 'Project',
      entityId: id,
      action: 'PROJECT_STATUS_CHANGE',
      actor,
      metadata: { fromStatus, toStatus: targetStatus },
    });

    return updated;
  }

  /**
   * Phase 2.5 addition — the read half of the gap `transition`'s header
   * documents `recordStatusTransition` as having opened and never closed:
   * a permanent governance trail that nothing could read back. `findById`
   * first (the same `404`-on-unknown-project posture every other id-keyed
   * method here takes — "the project itself" and "this project's transition
   * history" are different facts, and a caller asking for the latter about a
   * project that doesn't exist should see exactly the same `404` they would
   * from `GET /organization/projects/:id` itself, not a confusingly-empty
   * array that looks like "exists, but has no history").
   *
   * Returns the RAW `ProjectStatusTransition[]`, oldest-first
   * (`ProjectRepository.findStatusTransitions`'s ordering) — no shaping, no
   * derived figures, nothing to compute. This is a permanent, append-only
   * governance record; rendering it back verbatim, in the order it happened,
   * is the entire job. `ProjectIntelligenceQueryService` (Phase 2.5) is the
   * first composing consumer — it calls this directly rather than re-deriving
   * "lifecycle history" from `recordStatusTransition`'s write path.
   */
  async getStatusTransitions(id: string): Promise<ProjectStatusTransition[]> {
    await this.findById(id);
    return this.projectRepository.findStatusTransitions(id);
  }
}
