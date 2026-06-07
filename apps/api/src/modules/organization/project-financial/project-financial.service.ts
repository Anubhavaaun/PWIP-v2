import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ProjectFinancial } from '@prisma/client';
import { AuditActor, AuditService } from '../../audit/audit.service';
import { WorkflowService } from '../../workflow/workflow.service';
import { ProjectRepository } from '../project/project.repository';
import { CreateProjectFinancialDto, UpdateProjectFinancialDto } from './dto/project-financial.dto';
import { ProjectFinancialRepository } from './project-financial.repository';

/**
 * Service-owned currency allow-list — the schema header's "currency-list
 * validation is a service-layer concern, not a schema-level one, avoiding a
 * migration every time a new currency needs supporting" design note, made
 * concrete. `INR` is the seeded default (`@default("INR")`); the rest are the
 * currencies PWIP's pilot SBGs/ZICs are known to transact in. Extending this
 * list is a one-line, no-migration change — exactly the property the schema
 * review chose `String` over an enum to obtain.
 */
export const SUPPORTED_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

/**
 * `ProjectFinancial` enriched with read-time-derived variance figures. These
 * are DELIBERATELY NOT persisted columns — `project-financial-core.prisma`'s
 * header reserves stored derived figures for the future `calculated-metrics`
 * domain ("the future variance/health calculation... domain... consumers of
 * exactly this kind of... data"). What `ProjectFinancialService` provides here
 * is the simple, per-record, read-time figure the spec's "variance
 * calculations" requirement names — `calculated-metrics` can layer richer,
 * cross-project aggregates on top later without this shape ever conflicting.
 *
 * `variance` is a string (the `Prisma.Decimal` serialized via `.toString()`)
 * to avoid the float-precision loss `JSON.stringify`/HTTP transport would
 * otherwise risk on a `Decimal(18,2)`-backed figure — the same posture
 * `Prisma.Decimal` itself takes when crossing the wire. `variancePercent` is
 * a plain rounded `number` (a ratio, not a stored monetary amount — float
 * precision is an acceptable, expected trade-off for a percentage display
 * figure). Both are `null` whenever `actualCost` is `null` — "genuinely
 * unknown until incurred" (the model's doc-comment) means "no variance can be
 * computed yet," not "the variance is zero."
 */
export type ProjectFinancialWithVariance = ProjectFinancial & {
  variance: string | null;
  variancePercent: number | null;
};

/**
 * ProjectFinancialService
 * =============================================================================
 * Owns the lifecycle of `ProjectFinancial` records — the Phase 2.1 1:1
 * financial extension of `Project` (see that model's doc-comment in
 * `project-financial-core.prisma` for its `isActive`/master-record soft-delete
 * posture, which this service mirrors from `ProjectService` exactly).
 *
 * Validation owned here (mirrors `ProjectService`'s "three layers, three
 * distinct failure-shape guarantees" rationale for `projectValue >= 0`,
 * applied to all THREE `Decimal` columns this model carries):
 *   - `budgetedCost`/`actualCost`/`contractValue` >= 0 — re-asserted here even
 *     though the DTO carries `@Min(0)` and the migration carries three
 *     hand-authored `CHECK` constraints (see that migration's header) — the
 *     service is the one layer every caller, HTTP or internal, must pass
 *     through, so it is the only place a violation is GUARANTEED to surface
 *     as a clean `400` rather than a `422` (HTTP-only) or an opaque `500`
 *     (constraint violation).
 *   - `currency` ∈ `SUPPORTED_CURRENCIES` — the service-owned allow-list the
 *     schema header explicitly delegates here (see `SUPPORTED_CURRENCIES`).
 *   - `projectId` existence — same FK pre-check rationale as
 *     `AllocationService.assertProjectExists`.
 *   - "a project may have at most one financial record" — the service-layer
 *     half of the `projectId @unique` 1:1 constraint, surfaced as a friendly
 *     `409 Conflict` (mirrors `ProjectService`'s `code`-uniqueness check)
 *     rather than an opaque unique-index-violation `500`.
 *
 * Audit ("ProjectFinancial Created"/"ProjectFinancial Updated") is recorded
 * declaratively at the controller — see `ProjectFinancialController`'s header.
 *
 * === Phase 2.3 — `transition`: the controlled path for `status` changes ===
 * AMENDMENT 2 (`project-financial-core.prisma`) added `status` — driven
 * exclusively through `transition(...)`, which routes every move through
 * `WorkflowService.WORKFLOW_DEFINITIONS.ProjectFinancial`'s four-state
 * machine (`DRAFT → REVIEW → APPROVED → LOCKED`, `409` with current/
 * requested/allowed states on an illegal move) and records a richly-
 * contextualized `PROJECT_FINANCIAL_STATUS_CHANGE` audit entry via a DIRECT
 * `AuditService.record(...)` call — see `ProjectService.transition`'s header
 * for why that, not `@AuditAction(...)`, is the right tool for `{ fromStatus,
 * toStatus }` metadata. `status` was never exposed on `Create`/`UpdateProject
 * FinancialDto` — there is no pre-existing "ad-hoc" path to retire here, the
 * way `Project.status`/`ProjectMilestone.status` already had one; `transition`
 * is, from the column's very first day, its ONLY mutation path.
 * =============================================================================
 */
@Injectable()
export class ProjectFinancialService {
  constructor(
    private readonly projectFinancialRepository: ProjectFinancialRepository,
    private readonly projectRepository: ProjectRepository,
    private readonly workflowService: WorkflowService,
    private readonly auditService: AuditService,
  ) {}

  private assertCostsValid(params: {
    budgetedCost?: number;
    actualCost?: number;
    contractValue?: number;
  }): void {
    const { budgetedCost, actualCost, contractValue } = params;

    if (budgetedCost !== undefined && budgetedCost < 0) {
      throw new BadRequestException('budgetedCost must be greater than or equal to 0');
    }
    if (actualCost !== undefined && actualCost < 0) {
      throw new BadRequestException('actualCost must be greater than or equal to 0');
    }
    if (contractValue !== undefined && contractValue < 0) {
      throw new BadRequestException('contractValue must be greater than or equal to 0');
    }
  }

  private assertCurrencySupported(currency: string | undefined): void {
    if (currency !== undefined && !SUPPORTED_CURRENCIES.includes(currency)) {
      throw new BadRequestException(
        `currency '${currency}' is not supported — expected one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
      );
    }
  }

  private async assertProjectExists(projectId: string): Promise<void> {
    const project = await this.projectRepository.findById(projectId);
    if (!project) {
      throw new NotFoundException(`Project '${projectId}' was not found`);
    }
  }

  private async assertNoExistingFinancial(projectId: string): Promise<void> {
    const existing = await this.projectFinancialRepository.findByProjectId(projectId);
    if (existing) {
      throw new ConflictException(`Project '${projectId}' already has a financial record`);
    }
  }

  /**
   * The "variance calculations" the spec names for this service —
   * `variance = actualCost − budgetedCost` (positive ⇒ over budget, negative
   * ⇒ under budget, mirroring how a P&L variance is conventionally signed),
   * `variancePercent = variance ÷ budgetedCost × 100`, rounded to two decimal
   * places (the same precision `Decimal(18,2)` itself carries). Both are
   * `null` when `actualCost` is `null` (nothing incurred yet ⇒ nothing to
   * compare) or when `budgetedCost` is exactly zero (a percentage of zero is
   * undefined, not infinite — division-by-zero is refused, not silently NaN'd).
   */
  private withVariance(financial: ProjectFinancial): ProjectFinancialWithVariance {
    if (financial.actualCost === null) {
      return { ...financial, variance: null, variancePercent: null };
    }

    const variance = financial.actualCost.minus(financial.budgetedCost);
    const variancePercent = financial.budgetedCost.isZero()
      ? null
      : Number(variance.dividedBy(financial.budgetedCost).times(100).toFixed(2));

    return { ...financial, variance: variance.toString(), variancePercent };
  }

  async create(dto: CreateProjectFinancialDto): Promise<ProjectFinancialWithVariance> {
    this.assertCostsValid(dto);
    this.assertCurrencySupported(dto.currency);

    await this.assertProjectExists(dto.projectId);
    await this.assertNoExistingFinancial(dto.projectId);

    const created = await this.projectFinancialRepository.create({
      budgetedCost: new Prisma.Decimal(dto.budgetedCost),
      actualCost: dto.actualCost !== undefined ? new Prisma.Decimal(dto.actualCost) : undefined,
      contractValue: dto.contractValue !== undefined ? new Prisma.Decimal(dto.contractValue) : undefined,
      currency: dto.currency,
      varianceNotes: dto.varianceNotes,
      project: { connect: { id: dto.projectId } },
    });

    return this.withVariance(created);
  }

  async findById(id: string): Promise<ProjectFinancialWithVariance> {
    const financial = await this.projectFinancialRepository.findById(id);
    if (!financial) {
      throw new NotFoundException(`ProjectFinancial '${id}' was not found`);
    }
    return this.withVariance(financial);
  }

  async findByProjectId(projectId: string): Promise<ProjectFinancialWithVariance> {
    const financial = await this.projectFinancialRepository.findByProjectId(projectId);
    if (!financial) {
      throw new NotFoundException(`Project '${projectId}' has no financial record`);
    }
    return this.withVariance(financial);
  }

  async findAll(
    options: { includeInactive?: boolean; projectId?: string } = {},
  ): Promise<ProjectFinancialWithVariance[]> {
    const records = await this.projectFinancialRepository.findMany(options);
    return records.map((record) => this.withVariance(record));
  }

  async update(id: string, dto: UpdateProjectFinancialDto): Promise<ProjectFinancialWithVariance> {
    this.assertCostsValid(dto);
    this.assertCurrencySupported(dto.currency);
    await this.findById(id);

    const data: Prisma.ProjectFinancialUpdateInput = {
      ...(dto.budgetedCost !== undefined ? { budgetedCost: new Prisma.Decimal(dto.budgetedCost) } : {}),
      ...(dto.actualCost !== undefined ? { actualCost: new Prisma.Decimal(dto.actualCost) } : {}),
      ...(dto.contractValue !== undefined ? { contractValue: new Prisma.Decimal(dto.contractValue) } : {}),
      ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
      ...(dto.varianceNotes !== undefined ? { varianceNotes: dto.varianceNotes } : {}),
    };

    const updated = await this.projectFinancialRepository.update(id, data);
    return this.withVariance(updated);
  }

  async deactivate(id: string): Promise<ProjectFinancialWithVariance> {
    await this.findById(id);
    const updated = await this.projectFinancialRepository.setActive(id, false);
    return this.withVariance(updated);
  }

  async reactivate(id: string): Promise<ProjectFinancialWithVariance> {
    await this.findById(id);
    const updated = await this.projectFinancialRepository.setActive(id, true);
    return this.withVariance(updated);
  }

  /**
   * Financial Lifecycle API — the brief's §6, identical shape to
   * `ProjectService.transition` (see its header for the full step-by-step
   * this mirrors): load → `WorkflowService.executeTransition` (validate THEN
   * persist, `409` with current/requested/allowed states on an illegal move
   * — e.g. `LOCKED → REVIEW`) → direct `AuditService.record(...)` carrying
   * `PROJECT_FINANCIAL_STATUS_CHANGE` + `{ fromStatus, toStatus }` metadata.
   *
   * Two deliberate differences from `ProjectService.transition`:
   *   - No `ProjectStatusTransition`-shaped governance table exists for
   *     `ProjectFinancial` (that table is `Project`-specific, FK'd to it
   *     alone — see its doc-comment) — so there is no analogous "permanent
   *     trail" row to append here. The audit entry IS this entity's
   *     permanent trail, exactly as it is for every other entity in this
   *     domain that lacks a bespoke governance table of its own.
   *   - Returns `ProjectFinancialWithVariance` (via `withVariance`), not the
   *     bare Prisma row — mirroring every other method on this service, so a
   *     transition response is exactly as variance-enriched as a `findById`/
   *     `update` response would be for the same record.
   */
  async transition(id: string, targetStatus: string, actor: AuditActor): Promise<ProjectFinancialWithVariance> {
    const financial = await this.projectFinancialRepository.findById(id);
    if (!financial) {
      throw new NotFoundException(`ProjectFinancial '${id}' was not found`);
    }
    const fromStatus = financial.status;

    const updated = await this.workflowService.executeTransition({
      entityType: 'ProjectFinancial',
      currentState: fromStatus,
      targetState: targetStatus,
      persist: (targetState) => this.projectFinancialRepository.update(id, { status: targetState }),
    });

    await this.auditService.record({
      entityType: 'ProjectFinancial',
      entityId: id,
      action: 'PROJECT_FINANCIAL_STATUS_CHANGE',
      actor,
      metadata: { fromStatus, toStatus: targetStatus },
    });

    return this.withVariance(updated);
  }
}
