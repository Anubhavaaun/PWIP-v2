import { Injectable } from '@nestjs/common';
import { TransferStatusTransition } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TransferEmployeeRef, TransferPoolRef } from './transfer-intelligence-query.types';

/**
 * Minimal projection of `TransferRequest` carrying exactly the columns every
 * status/pool/decision-latency aggregate below needs (`status`,
 * `sourcePoolId`, `destinationPoolId`, `createdAt`, `decidedAt`) — the SAME
 * "deliberately-shaped, N+1-avoiding bulk fetch, never the full row"
 * discipline `OrganizationQueryRepository`'s `*_SELECT` constants establish
 * (see its header). One fetch backs `getPipeline`, `getSourceDestination
 * Analytics`, AND `getSummary` — three views over the same underlying rows,
 * the same "this is the textbook N+1 trap... collapsed into one round trip"
 * posture that repository documents for ITS multi-consumer queries.
 */
export interface TransferAnalyticsRecord {
  id: string;
  status: string;
  createdAt: Date;
  decidedAt: Date | null;
  sourcePoolId: string;
  destinationPoolId: string;
}

/** One ACTIVE (`DRAFT`/`SUBMITTED`) request, its requester-facing identity, and its subject employee — exactly what `TransferAgingEntry` needs to render a row, nothing the service would have to fetch a second time. */
export interface ActiveTransferRequestRecord {
  id: string;
  requestNumber: string;
  status: string;
  createdAt: Date;
  employee: TransferEmployeeRef;
}

/** One `SUBMITTED` transition, reduced to the `(transferRequestId, transitionedAt)` pair both `getAging` and `getSummary` key their "time since/until submission" arithmetic off of — see `TransferIntelligenceQueryService.indexSubmittedTransitions`'s header for why ONE bulk fetch of this shape backs both. */
export interface SubmittedTransitionRecord {
  transferRequestId: string;
  transitionedAt: Date;
}

/**
 * TransferIntelligenceQueryRepository
 * =============================================================================
 * Read-only data-access layer for the Phase 3.2 "Transfer Intelligence &
 * Analytics" query layer — structurally the Transfer-domain sibling of
 * `OrganizationQueryRepository` (Phase 1.3): a SMALL set of deliberately-
 * shaped bulk fetches, each handing `TransferIntelligenceQueryService` exactly
 * the projection its arithmetic needs, in one round trip — never a thin
 * per-entity CRUD wrapper, never a loop-and-query.
 *
 * Queries `TransferRequest`/`TransferStatusTransition`/`Employee`/
 * `EmployeePool` directly via `PrismaService` — the SAME "a query layer reads
 * raw Prisma, even across entities owned by sibling domain modules" posture
 * `OrganizationQueryRepository` documents in its own header (it queries `SBG`/
 * `ZIC`/`EmployeePool`/`Employee`/`Project` directly rather than injecting
 * seven sibling repositories). `TransferRequestRepository`'s own methods
 * (`findMany`, `findStatusTransitions`, …) remain the right tool for
 * single-entity, request-scoped reads — and `TransferIntelligenceQueryService`
 * DOES inject and reuse `TransferRequestRepository.findMany` for the Employee
 * Transfer History view's `transferRequests` array (see that service's
 * header for exactly where the line between "reuse the existing repository"
 * and "this layer needs its own bulk-shaped fetch" falls) — but none of its
 * methods return the GROUPED-ACROSS-REQUESTS, MULTI-ENTITY-JOINED shapes the
 * five aggregate views here need, and retrofitting them onto a thin
 * single-entity repository would be the wrong layer for a read-side-only,
 * analytics-specific concern — exactly why `OrganizationQueryRepository`
 * exists alongside `SbgRepository`/`ZicRepository`/etc. rather than folding
 * into them.
 *
 * NO `isActive`/soft-delete filtering on `EmployeePool`/`Employee` reads here
 * — Source vs Destination Analytics and Employee Transfer History are
 * historical/governance views ("which pools has transfer activity touched,"
 * "this employee's complete transfer record"); silently hiding a
 * since-deactivated pool or employee from a HISTORY would misrepresent the
 * past as though it never happened. (Contrast `OrganizationQueryRepository`'s
 * `findEmployeesWithActiveAllocations`, a CURRENT-STATE capacity view, where
 * `isActive` filtering is exactly the right call for a different question.)
 * =============================================================================
 */
@Injectable()
export class TransferIntelligenceQueryRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Bulk fetch #1 — every `TransferRequest`'s analytics-relevant projection.
   * Backs THREE views (`getPipeline`/`getSourceDestinationAnalytics`/
   * `getSummary`) from one round trip — see this interface's header for why
   * splitting it into three near-identical full-table reads would be the
   * wrong call.
   */
  async findAllForAnalytics(): Promise<TransferAnalyticsRecord[]> {
    return this.prisma.transferRequest.findMany({
      select: {
        id: true,
        status: true,
        createdAt: true,
        decidedAt: true,
        sourcePoolId: true,
        destinationPoolId: true,
      },
    });
  }

  /**
   * Bulk fetch #2 — every ACTIVE (`DRAFT`/`SUBMITTED`) request, oldest-first
   * (the natural "who's been waiting longest" reading order for an aging
   * backlog), with its subject employee's display identity nested in the
   * SAME query — Prisma's join, not a second round trip per row.
   */
  async findActiveWithEmployee(): Promise<ActiveTransferRequestRecord[]> {
    return this.prisma.transferRequest.findMany({
      where: { status: { in: ['DRAFT', 'SUBMITTED'] } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        requestNumber: true,
        status: true,
        createdAt: true,
        employee: { select: { id: true, employeeCode: true, name: true } },
      },
    });
  }

  /**
   * Bulk fetch #3 — every `SUBMITTED` transition ever recorded, reduced to
   * `(transferRequestId, transitionedAt)`. By construction (see
   * `WORKFLOW_DEFINITIONS.TransferRequest` — `SUBMITTED` is reachable only
   * from `DRAFT`, and nothing transitions back INTO `DRAFT`), a request can
   * carry AT MOST ONE such row; this is therefore a safe, total
   * `transferRequestId → transitionedAt` index, not a one-to-many relation
   * the service would need to reduce. One query serves BOTH `getAging`'s
   * "days since submission" and `getSummary`'s "time from submission to
   * decision" — the same underlying fact, two views.
   */
  async findSubmittedTransitions(): Promise<SubmittedTransitionRecord[]> {
    return this.prisma.transferStatusTransition.findMany({
      where: { toStatus: 'SUBMITTED' },
      select: { transferRequestId: true, transitionedAt: true },
    });
  }

  /**
   * Bulk fetch #4 — every `TransferStatusTransition` across a SET of request
   * ids, in one query (`transferRequestId: { in: ids } }`) rather than one
   * query per request — the N+1 `findStatusTransitions`-in-a-loop trap a
   * cross-request, employee-scoped timeline would otherwise fall straight
   * into. Returned chronologically (oldest-first), mirroring
   * `TransferRequestRepository.findStatusTransitions`'s own ordering
   * convention — `TransferIntelligenceQueryService.buildEmployeeTimeline`
   * trusts this ordering rather than re-sorting.
   */
  async findTransitionsByRequestIds(transferRequestIds: string[]): Promise<TransferStatusTransition[]> {
    if (transferRequestIds.length === 0) {
      return [];
    }
    return this.prisma.transferStatusTransition.findMany({
      where: { transferRequestId: { in: transferRequestIds } },
      orderBy: { transitionedAt: 'asc' },
    });
  }

  /**
   * The Employee Transfer History view's subject lookup — queried directly
   * (mirrors `OrganizationQueryRepository`'s direct `Employee`/`EmployeePool`
   * reads; see this class's header) rather than via `EmployeeRepository`,
   * because this layer needs only the THREE display fields `TransferEmployeeRef`
   * carries, not a full `Employee` row plus a service-level 404-translation
   * `EmployeeService.findById` would add no value over doing here, identically,
   * with one fewer hop.
   */
  async findEmployeeRefById(id: string): Promise<TransferEmployeeRef | null> {
    return this.prisma.employee.findUnique({
      where: { id },
      select: { id: true, employeeCode: true, name: true },
    });
  }

  /**
   * Every `EmployeePool` reduced to `TransferPoolRef` — Source vs Destination
   * Analytics' labelling lookup. Queried directly (see this class's header
   * for why a query layer reads `EmployeePool` raw rather than injecting
   * `EmployeePoolRepository`); deliberately UNFILTERED by `isActive` — see
   * the class header's "no soft-delete filtering on history views" rule.
   */
  async findAllPoolRefs(): Promise<TransferPoolRef[]> {
    return this.prisma.employeePool.findMany({
      orderBy: { code: 'asc' },
      select: { id: true, code: true, name: true },
    });
  }
}
