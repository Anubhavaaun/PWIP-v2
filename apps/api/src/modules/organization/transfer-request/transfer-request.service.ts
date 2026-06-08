import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TransferRequest, TransferStatusTransition } from '@prisma/client';
import { AuditActor, AuditService } from '../../audit/audit.service';
import { WorkflowService } from '../../workflow/workflow.service';
import { EmployeeRepository } from '../employee/employee.repository';
import { EmployeePoolRepository } from '../employee-pool/employee-pool.repository';
import { CreateTransferRequestDto } from './dto/transfer-request.dto';
import { TransferRequestRepository } from './transfer-request.repository';

/**
 * TransferRequestService
 * =============================================================================
 * Owns the lifecycle of `TransferRequest` records — Phase 3.1 "Transfer Hub
 * Foundation", "the first complete employee transfer domain". Structurally
 * mirrors `ProjectService`/`ProjectFinancialService` (the closest workflow-
 * shaped siblings — see each method's header for the exact pattern mirrored)
 * and `AllocationService` (for the cross-entity FK pre-check posture:
 * `EmployeeRepository`/`EmployeePoolRepository` injected directly, the same
 * "inject a sibling's repository for an existence check" shape
 * `OrganizationModule`'s header documents for `AllocationService →
 * EmployeeRepository, ProjectRepository`).
 *
 * VALIDATION OWNED HERE — every rule the approved Phase 3.1 design review
 * named, each mapped onto the actual schema fields confirmed during that
 * review (`Employee.isActive`, `Employee.poolId`, `TransferRequest.status`):
 *
 *   1. "Prevent same-source/same-destination" (and, by the same check,
 *      "prevent self-transfer" — the design review concluded the latter is
 *      not independently expressible: nothing FKs `User` to `Employee`, so
 *      "requester transferring themselves" cannot be checked without
 *      inventing a relation Rule 1 forbids; `sourcePoolId === destinationPoolId`
 *      is the one self-referential check this schema CAN and SHOULD make).
 *      → `assertDistinctPools`
 *   2. "Prevent inactive employees" — `employee.isActive === false` is
 *      rejected outright. → `assertEmployeeEligible` (folds in #2)
 *   3. "Prevent duplicate active requests" / "prevent transfer of employees
 *      already in transition" — collapsed into ONE check, per the design
 *      review's explicit conclusion that they test the same condition
 *      ("in transition" = "has a `DRAFT`/`SUBMITTED` request"; see
 *      `TransferRequestRepository.findActiveByEmployeeId`'s header).
 *      → `assertEmployeeNotInTransition`
 *
 * `requestNumber` GENERATION — server-side, `TRF-{year}-{sequence}`, a
 * conscious departure from `Project.code`'s caller-supplied precedent (see
 * `TransferRequest`'s schema doc-comment for the full rationale: this is a
 * TRANSACTIONAL document number, not a human-chosen master-data mnemonic).
 * Computed from a per-year `count`, guarded by the `@unique` constraint as
 * the same backstop every natural-key uniqueness check in this codebase
 * ultimately relies on.
 *
 * AUDIT — mirrors `ProjectService`'s dual posture exactly: simple creation
 * (`TRANSFER_REQUESTED`) is recorded declaratively at the controller via
 * `@AuditAction(...)` (see `TransferRequestController`'s header); every
 * lifecycle move (`TRANSFER_SUBMITTED`/`_APPROVED`/`_REJECTED`/`_CANCELLED`)
 * is recorded HERE, via a DIRECT `auditService.record(...)` call inside
 * `transition`, carrying the rich `{ fromStatus, toStatus, reason }`
 * metadata `@AuditAction(...)` cannot express — the exact reason
 * `ProjectService.transition` reaches for the same tool (see its header).
 *
 * SCOPE — per the approved design review and Architectural Rule "explicitly
 * keep workforce movement out of scope": reaching `APPROVED` records
 * approved INTENT only. This service NEVER writes to `Employee.poolId` —
 * that remains the future workforce-deployment domain's job to design and
 * own. `TransferRequest.effectiveTransferDate` is captured for that future
 * domain's forecasting needs; nothing in THIS service acts on it.
 * =============================================================================
 */
@Injectable()
export class TransferRequestService {
  constructor(
    private readonly transferRequestRepository: TransferRequestRepository,
    private readonly employeeRepository: EmployeeRepository,
    private readonly employeePoolRepository: EmployeePoolRepository,
    private readonly workflowService: WorkflowService,
    private readonly auditService: AuditService,
  ) {}

  // ---------------------------------------------------------------------------
  // Validation — see class header for the design-review-to-schema mapping.
  // ---------------------------------------------------------------------------

  private assertDistinctPools(sourcePoolId: string, destinationPoolId: string): void {
    if (sourcePoolId === destinationPoolId) {
      throw new BadRequestException('A transfer must move an employee to a different pool — sourcePoolId and destinationPoolId must differ');
    }
  }

  private async assertPoolExists(poolId: string, label: 'sourcePoolId' | 'destinationPoolId'): Promise<void> {
    const pool = await this.employeePoolRepository.findById(poolId);
    if (!pool) {
      throw new NotFoundException(`EmployeePool '${poolId}' (${label}) was not found`);
    }
  }

  /**
   * "Prevent inactive employees" — folded in here alongside the existence
   * check (the same `findById` round-trip answers both "does this employee
   * exist" and "are they active"; two separate queries for two related facts
   * about the same row would be the kind of needless duplication the design
   * review's "collapse the two in-transition rules into one" reasoning
   * argues against in spirit).
   */
  private async assertEmployeeEligible(employeeId: string): Promise<void> {
    const employee = await this.employeeRepository.findById(employeeId);
    if (!employee) {
      throw new NotFoundException(`Employee '${employeeId}' was not found`);
    }
    if (!employee.isActive) {
      throw new BadRequestException(`Employee '${employeeId}' is inactive and cannot be transferred`);
    }
  }

  /**
   * "Prevent duplicate active requests" + "prevent transfer of employees
   * already in transition" — ONE check, per the design review's conclusion
   * that they describe the same condition. An employee with any `DRAFT`/
   * `SUBMITTED` request already occupies the one "in transition" slot this
   * domain currently recognises (see `TransferRequestRepository.
   * findActiveByEmployeeId`'s header for why `APPROVED`-but-not-yet-effective
   * requests are deliberately NOT included — that would require a notion of
   * "transfer execution" that belongs to the out-of-scope future
   * workforce-deployment domain).
   */
  private async assertEmployeeNotInTransition(employeeId: string): Promise<void> {
    const active = await this.transferRequestRepository.findActiveByEmployeeId(employeeId);
    if (active) {
      throw new ConflictException(
        `Employee '${employeeId}' already has an active transfer request ('${active.requestNumber}', status '${active.status}') — an employee may have at most one request in transition at a time`,
      );
    }
  }

  /**
   * Server-generated `requestNumber` — `TRF-{year}-{sequence}`, zero-padded
   * to 6 digits (`TRF-2026-000123`). The sequence is a per-year `count` of
   * existing requests whose number carries that year's prefix — a
   * service-level computation, not a DB sequence object, mirroring the
   * "no new migration-weight machinery for a one-line-justified departure"
   * posture the design review's `requestNumber` recommendation describes.
   * The `@unique` constraint remains the backstop against a same-millisecond
   * race, exactly as `code`-uniqueness checks elsewhere rely on their own
   * unique indexes as the final word — see `ProjectService.create`'s
   * `ConflictException` pre-check-then-constraint posture.
   */
  private async generateRequestNumber(referenceDate: Date): Promise<string> {
    const year = referenceDate.getUTCFullYear();
    const prefix = `TRF-${year}-`;
    const existingThisYear = await this.transferRequestRepository.findMany({});
    const sequence = existingThisYear.filter((r) => r.requestNumber.startsWith(prefix)).length + 1;
    return `${prefix}${String(sequence).padStart(6, '0')}`;
  }

  async create(dto: CreateTransferRequestDto, actor: AuditActor): Promise<TransferRequest> {
    this.assertDistinctPools(dto.sourcePoolId, dto.destinationPoolId);

    await this.assertEmployeeEligible(dto.employeeId);
    await this.assertPoolExists(dto.sourcePoolId, 'sourcePoolId');
    await this.assertPoolExists(dto.destinationPoolId, 'destinationPoolId');
    await this.assertEmployeeNotInTransition(dto.employeeId);

    const requestedAt = new Date(dto.requestedAt);
    const requestNumber = await this.generateRequestNumber(requestedAt);

    return this.transferRequestRepository.create({
      requestNumber,
      status: 'DRAFT',
      businessReason: dto.businessReason,
      remarks: dto.remarks,
      requestedAt,
      effectiveTransferDate: dto.effectiveTransferDate ? new Date(dto.effectiveTransferDate) : undefined,
      requestedByUserId: actor.id,
      requestedByUsername: actor.username,
      employee: { connect: { id: dto.employeeId } },
      sourcePool: { connect: { id: dto.sourcePoolId } },
      destinationPool: { connect: { id: dto.destinationPoolId } },
    });
  }

  async findById(id: string): Promise<TransferRequest> {
    const transferRequest = await this.transferRequestRepository.findById(id);
    if (!transferRequest) {
      throw new NotFoundException(`TransferRequest '${id}' was not found`);
    }
    return transferRequest;
  }

  async findAll(
    options: { employeeId?: string; sourcePoolId?: string; destinationPoolId?: string; status?: string } = {},
  ): Promise<TransferRequest[]> {
    return this.transferRequestRepository.findMany(options);
  }

  /**
   * Transfer Lifecycle API — the controlled "ONE path for status changes",
   * structurally identical to `ProjectService.transition` (see its header
   * for the full step-by-step this mirrors verbatim):
   *
   *   1. Load the current record (404 if unknown).
   *   2. `WorkflowService.executeTransition` — validate THEN persist; an
   *      illegal move (e.g. `APPROVED → SUBMITTED`, `REJECTED → DRAFT` — the
   *      design-review-approved omission) throws `ConflictException` (409,
   *      current/requested/allowed states) and `persist` never runs.
   *   3. Append a permanent `transfer_status_transitions` row — the SAME
   *      "turn the table this phase built into a populated governance trail"
   *      act `ProjectService.transition` performs for `project_status_
   *      transitions`, just without that table's multi-phase gap (this one
   *      is fed from the moment it exists).
   *   4. On a `DECISION` outcome (`APPROVED`/`REJECTED` — i.e. arriving FROM
   *      `SUBMITTED`), additionally stamp `decidedByUserId`/
   *      `decidedByUsername`/`decidedAt`/`decisionRemarks` — the fields the
   *      approved design review's mandatory rename introduced specifically
   *      because "both APPROVED and REJECTED are decision outcomes."
   *   5. Record `TRANSFER_<TARGET>` (`TRANSFER_SUBMITTED`/`_APPROVED`/
   *      `_REJECTED`/`_CANCELLED`) via `auditService.record(...)` DIRECTLY —
   *      not `@AuditAction(...)` — carrying `{ fromStatus, toStatus, reason }`,
   *      mirroring `PROJECT_STATUS_CHANGE`'s metadata shape exactly (the
   *      richness no decorator can express; see `ProjectService.transition`'s
   *      header for why this is the right tool).
   *
   * `reason` (optional, from `TransferTransitionDto`) flows into BOTH the
   * `TransferStatusTransition.reason` column (the permanent trail) and the
   * audit metadata — ONE value, TWO destinations, exactly the posture
   * `ProjectService.transition` established for `actor`'s `{ id, username }`
   * pair (captured once, denormalized twice).
   */
  async transition(
    id: string,
    targetStatus: string,
    actor: AuditActor,
    reason?: string,
  ): Promise<TransferRequest> {
    const transferRequest = await this.findById(id);
    const fromStatus = transferRequest.status;

    const isDecision = fromStatus === 'SUBMITTED' && (targetStatus === 'APPROVED' || targetStatus === 'REJECTED');

    const updateData: Prisma.TransferRequestUpdateInput = isDecision
      ? {
          status: targetStatus,
          decidedByUserId: actor.id,
          decidedByUsername: actor.username,
          decidedAt: new Date(),
          decisionRemarks: reason ?? undefined,
        }
      : { status: targetStatus };

    const updated = await this.workflowService.executeTransition({
      entityType: 'TransferRequest',
      currentState: fromStatus,
      targetState: targetStatus,
      persist: () => this.transferRequestRepository.update(id, updateData),
    });

    await this.transferRequestRepository.recordStatusTransition({
      transferRequestId: id,
      fromStatus,
      toStatus: targetStatus,
      actorUserId: actor.id,
      actorUsername: actor.username,
      reason: reason ?? null,
    });

    await this.auditService.record({
      entityType: 'Transfer',
      entityId: id,
      action: `TRANSFER_${targetStatus}`,
      actor,
      metadata: { fromStatus, toStatus: targetStatus, reason: reason ?? null },
    });

    return updated;
  }

  /**
   * The read half of the trail — mirrors `ProjectService.getStatusTransitions`
   * exactly: `findById` first (the same `404`-on-unknown-request posture
   * every id-keyed method here takes — "the request itself" and "this
   * request's transition history" are different facts, and a caller asking
   * for the latter about a request that doesn't exist should see the same
   * `404` `GET /organization/transfer-requests/:id` itself would return).
   * Returns the RAW `TransferStatusTransition[]`, oldest-first — a
   * permanent, append-only record; rendering it back verbatim is the job.
   */
  async getStatusTransitions(id: string): Promise<TransferStatusTransition[]> {
    await this.findById(id);
    return this.transferRequestRepository.findStatusTransitions(id);
  }
}
