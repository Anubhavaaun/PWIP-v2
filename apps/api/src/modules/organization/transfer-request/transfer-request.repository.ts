import { Injectable } from '@nestjs/common';
import { Prisma, TransferRequest, TransferStatusTransition } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * Parameters for `recordStatusTransition` — the exact denormalized shape
 * `TransferStatusTransition` carries (a structural mirror of `Project
 * Repository.RecordStatusTransitionParams`/`ProjectStatusTransition`):
 * `fromStatus`/`toStatus`/`transferRequestId` describe the move;
 * `actorUserId`/`actorUsername` are captured TOGETHER, frozen at write-time,
 * deliberately independent of `User.id`'s mutability — "a permanent
 * governance record" that must not silently rewrite itself if the actor is
 * later renamed/deactivated.
 */
export interface RecordTransferStatusTransitionParams {
  transferRequestId: string;
  fromStatus: string;
  toStatus: string;
  actorUserId: string;
  actorUsername: string;
  reason?: string | null;
}

/**
 * TransferRequestRepository
 * =============================================================================
 * Thin Prisma data-access layer for `TransferRequest` — Phase 3.1 "Transfer
 * Hub Foundation". Shape mirrors `ProjectRepository` (a natural-key-unique,
 * `status`-driven workflow entity with a permanent transition-history
 * sibling table): `create`/`findById`/`findMany`/`update`, plus
 * `recordStatusTransition`/`findStatusTransitions` against
 * `transfer_status_transitions` — field-for-field the same pair
 * `ProjectRepository.recordStatusTransition`/`findStatusTransitions`
 * established for `project_status_transitions` (see that file's header for
 * the full "permanent, append-only governance trail" rationale this mirrors
 * verbatim).
 *
 * `findActiveByEmployeeId` is the one query this entity needs that none of
 * its siblings do — it backs BOTH validation rules the approved Phase 3.1
 * design review collapsed into one check ("prevent duplicate active
 * requests" / "prevent transfer of employees already in transition" — an
 * employee with any `DRAFT`/`SUBMITTED` request for them IS, by definition,
 * "in transition"). `TransferRequestService` calls it as a friendly
 * pre-check (a `409 Conflict` before any unique-constraint or business-rule
 * violation would surface less clearly), the same "dedicated natural-key/
 * existence lookup the service uses for its pre-check" posture
 * `ProjectRepository.findByCode`/`ProjectFinancialRepository.findByProjectId`
 * establish for their own entities' uniqueness rules.
 *
 * NO `isActive`/soft-delete posture here — `TransferRequest` is a
 * WORKFLOW-shaped record (like `Project`/`ProjectFinancial`/
 * `ProjectMilestone`'s `status` column), not a master-data record (like
 * `EmployeePool`/`Employee`'s `isActive` flag); its terminal `status` values
 * (`APPROVED`/`REJECTED`/`CANCELLED`) already encode "this request is no
 * longer live" — see the approved design review's explicit reasoning for
 * omitting `isActive` from this model.
 * =============================================================================
 */
@Injectable()
export class TransferRequestRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.TransferRequestCreateInput): Promise<TransferRequest> {
    return this.prisma.transferRequest.create({ data });
  }

  async findById(id: string): Promise<TransferRequest | null> {
    return this.prisma.transferRequest.findUnique({ where: { id } });
  }

  async findByRequestNumber(requestNumber: string): Promise<TransferRequest | null> {
    return this.prisma.transferRequest.findUnique({ where: { requestNumber } });
  }

  /**
   * "Active" here means "occupies a live slot in the lifecycle" — `DRAFT` or
   * `SUBMITTED`, the two NON-terminal states of the five-state machine (see
   * `WORKFLOW_DEFINITIONS.TransferRequest`). `APPROVED`/`REJECTED`/
   * `CANCELLED` are all terminal; an employee with one of those as their most
   * recent request is free to be the subject of a brand-new one. This single
   * query is the FULL backing for both the "duplicate active request" and
   * "already in transition" validation rules — the approved design review's
   * explicit conclusion that they are the same underlying check expressed in
   * different language (see `TransferRequestService.assertEmployeeNotInTransition`).
   */
  async findActiveByEmployeeId(employeeId: string): Promise<TransferRequest | null> {
    return this.prisma.transferRequest.findFirst({
      where: { employeeId, status: { in: ['DRAFT', 'SUBMITTED'] } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findMany(
    options: { employeeId?: string; sourcePoolId?: string; destinationPoolId?: string; status?: string } = {},
  ): Promise<TransferRequest[]> {
    return this.prisma.transferRequest.findMany({
      where: {
        ...(options.employeeId ? { employeeId: options.employeeId } : {}),
        ...(options.sourcePoolId ? { sourcePoolId: options.sourcePoolId } : {}),
        ...(options.destinationPoolId ? { destinationPoolId: options.destinationPoolId } : {}),
        ...(options.status ? { status: options.status } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async update(id: string, data: Prisma.TransferRequestUpdateInput): Promise<TransferRequest> {
    return this.prisma.transferRequest.update({ where: { id }, data });
  }

  /**
   * The Phase 3.1 incarnation of `ProjectRepository.recordStatusTransition` —
   * a thin `create` against `transfer_status_transitions`, called by
   * `TransferRequestService.transition(...)` immediately after
   * `WorkflowService.executeTransition(...)` succeeds. Turns the table this
   * phase's own migration created into the populated, permanent governance
   * trail it exists to be — from day one, unlike `project_status_transitions`
   * (which sat empty from Phase 2.1 until Phase 2.3 finally fed it).
   */
  async recordStatusTransition(
    params: RecordTransferStatusTransitionParams,
  ): Promise<TransferStatusTransition> {
    return this.prisma.transferStatusTransition.create({
      data: {
        fromStatus: params.fromStatus,
        toStatus: params.toStatus,
        actorUserId: params.actorUserId,
        actorUsername: params.actorUsername,
        reason: params.reason ?? null,
        transferRequest: { connect: { id: params.transferRequestId } },
      },
    });
  }

  /**
   * The read half of the trail — mirrors `ProjectRepository.
   * findStatusTransitions` exactly: chronological, oldest-first
   * (`transitionedAt: 'asc'`), backed by the `@@index([transferRequestId,
   * transitionedAt])` this model's own migration carries from day one (no
   * "Phase 2.5 discovered the read path was missing" gap here — this phase
   * builds the read path alongside the write path, having learned that
   * lesson from `ProjectStatusTransition`'s own history).
   */
  async findStatusTransitions(transferRequestId: string): Promise<TransferStatusTransition[]> {
    return this.prisma.transferStatusTransition.findMany({
      where: { transferRequestId },
      orderBy: { transitionedAt: 'asc' },
    });
  }
}
