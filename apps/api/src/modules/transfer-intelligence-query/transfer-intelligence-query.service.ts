import { Injectable, NotFoundException } from '@nestjs/common';
import { TransferRequest, TransferStatusTransition } from '@prisma/client';
import { TransferRequestRepository } from '../organization/transfer-request/transfer-request.repository';
import {
  ActiveTransferRequestRecord,
  SubmittedTransitionRecord,
  TransferAnalyticsRecord,
  TransferIntelligenceQueryRepository,
} from './transfer-intelligence-query.repository';
import {
  EmployeeTransferHistory,
  EmployeeTransferTimelineEntry,
  TransferAgingAnalysis,
  TransferAgingBucket,
  TransferAgingEntry,
  TransferIntelligenceSummary,
  TransferPipelineSummary,
  TransferPoolAggregate,
  TransferSourceDestinationAnalytics,
  TRANSFER_AGING_BUCKETS,
} from './transfer-intelligence-query.types';

/**
 * The closed, five-value `TransferRequest.status` vocabulary, in the exact
 * order the spec's "Transfer Pipeline" deliverable lists it
 * (`DRAFT, SUBMITTED, APPROVED, REJECTED, CANCELLED`) — and, not by accident,
 * the same order `WORKFLOW_DEFINITIONS.TransferRequest` declares its states
 * in. Iterated over (never re-derived from the data) so `getPipeline`'s
 * response is always zero-filled and stably ordered — a status with `0`
 * requests still appears, in the same position, every time.
 */
export const TRANSFER_REQUEST_STATUSES: readonly string[] = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED'];

/** "Occupies a live lifecycle slot" — the exact definition `TransferRequestRepository.findActiveByEmployeeId`'s header documents and `TransferRequestService.assertEmployeeNotInTransition` enforces. Re-declared here (not imported) because it is a STATUS-VOCABULARY fact this read layer independently needs to know, in the same "the type system is the checklist" spirit `TRANSFER_REQUEST_STATUSES` follows — see that constant's header for why this layer iterates closed vocabularies rather than re-deriving them. */
const ACTIVE_TRANSFER_STATUSES: readonly string[] = ['DRAFT', 'SUBMITTED'];

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Whole days elapsed from `earlier` to `later`, floored — "how many FULL days
 * has this been going on" (a request created 6 hours ago has been alive for
 * `0` whole days, not `1`; one created 25 hours ago for `1`). This is the
 * conventional "elapsed time, in whole units" reading every "Days since X"
 * label in the spec implies, and the only one that produces stable, integer
 * `agingBucket` boundaries (`daysBetween(...) <= 7` means "still within its
 * first full week," not "somewhere between 6.04 and 7.96 days," which a
 * fractional reading would smear across the `0–7`/`8–15` boundary).
 */
export function daysBetween(later: Date, earlier: Date): number {
  return Math.floor((later.getTime() - earlier.getTime()) / MS_PER_DAY);
}

/** Rounds to 1 decimal place — the precision `averageApprovalTimeDays` reports at: fine enough to distinguish "2.3 days" from "2.8 days" (a real, useful signal at this figure's scale), coarse enough not to leak floating-point noise from a `sum / count` average the way a bare `number` would. Distinct from `OrganizationQueryService.round2` (that figure's `Decimal(5,2)`-precision rationale doesn't apply to a derived day-count average — see this constant's call site). */
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * The spec's four suggested aging buckets, verbatim, applied to
 * `daysSinceCreation` — see `TransferAgingEntry.agingBucket`'s header for why
 * creation-age (not submission-age) is the bucketing basis. Boundaries are
 * INCLUSIVE on their upper edge (`7` days old → `'0-7'`, `8` → `'8-15'`, …) —
 * the natural reading of the spec's own "0–7 / 8–15 / 16–30 / 30+" labels,
 * which already partition the non-negative integers exhaustively and without
 * overlap by construction (every integer `≥ 0` falls in exactly one band).
 */
export function agingBucketFor(daysSinceCreation: number): TransferAgingBucket {
  if (daysSinceCreation <= 7) {
    return '0-7';
  }
  if (daysSinceCreation <= 15) {
    return '8-15';
  }
  if (daysSinceCreation <= 30) {
    return '16-30';
  }
  return '30+';
}

/** `numerator / denominator × 100`, defined as `null` when the denominator is `0` — see `TransferIntelligenceSummary`'s header for the full "why `null`, not `OrganizationQueryService.safeDivide`'s `0`" rationale: a rate over zero decisions has no honest numeric answer, and `0` would actively misreport "no decisions yet" as "every decision was negative." Rounded to 1 decimal place — the same precision `averageApprovalTimeDays` reports at, for the same "useful signal, no float noise" reason (see `round1`). */
export function ratePercent(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : round1((numerator / denominator) * 100);
}

/** Builds the `transferRequestId → transitionedAt` index `getAging`/`getSummary` both probe — ONE shared reduction over `findSubmittedTransitions`'s bulk fetch (see that method's header for why at most one row per request can exist, making this a safe total map, not a one-to-many collapse that would silently drop data). */
export function indexSubmittedTransitions(rows: SubmittedTransitionRecord[]): Map<string, Date> {
  const index = new Map<string, Date>();
  for (const row of rows) {
    index.set(row.transferRequestId, row.transitionedAt);
  }
  return index;
}

/**
 * TransferIntelligenceQueryService
 * =============================================================================
 * Owns the Phase 3.2 "Transfer Intelligence & Analytics" read layer — the
 * Transfer-domain equivalent of `OrganizationQueryService` (Phase 1.3), NOT
 * `ProjectIntelligenceQueryService` (Phase 2.5). That distinction is the
 * single most important architectural fact about this service, and it is
 * forced by the data, not a stylistic preference:
 *
 * `ProjectIntelligenceQueryService` could be (and per its binding constraint,
 * HAD to be) a pure composing façade — every figure it needed
 * (`variance`, `scheduleStressScore`, lifecycle history, …) was ALREADY
 * computed, tested, and exposed by a fully-built sibling service; re-deriving
 * any of them would have been duplication. Here, the EXACT OPPOSITE is true:
 * "counts grouped by status," "aging buckets," "per-pool approval/rejection/
 * cancellation tallies," "approval rate," "average approval time" are ALL
 * brand-new computations — nothing in `TransferRequestService` (whose entire
 * job is lifecycle MUTATION — create/transition — not analysis) or anywhere
 * else in the codebase has ever derived any of them before. There is nothing
 * to compose; there is only raw `TransferRequest`/`TransferStatusTransition`
 * data to AGGREGATE — precisely the shape `OrganizationQueryService` was
 * built for (it queries raw Prisma directly because, as ITS header puts it,
 * "nothing had yet computed... as first-class figures"), and precisely the
 * reason this service is built on a dedicated `TransferIntelligenceQuery
 * Repository`, not a façade over `TransferRequestService`.
 *
 * === What IS reused, and where the line falls ===
 * Per the spec's explicit "Reuse Existing Logic" instruction
 * (`TransferRequestRepository`, `TransferStatusTransition` data, "do not
 * duplicate business logic"):
 *   - `TransferRequestRepository.findMany({ employeeId })` backs the Employee
 *     Transfer History view's `transferRequests` array VERBATIM — the exact
 *     same query, the exact same rows, `GET /organization/transfer-requests
 *     ?employeeId=…` would already return. Re-querying via a bespoke nested
 *     `select` here would be the textbook "two divergent sources of truth for
 *     the same fact" duplication `ProjectIntelligenceQueryService`'s header
 *     warns against — even though THIS service owns no façade-able sibling
 *     for the AGGREGATE figures, it still owes the SAME reuse discipline to
 *     the one read this domain's existing repository already does perfectly.
 *   - Every aggregate figure is computed from `TransferStatusTransition`/
 *     `TransferRequest` ROWS exactly as `TransferRequestService.transition`
 *     wrote them — never by re-deriving what those rows mean (e.g. "is this
 *     status terminal" is read off `ACTIVE_TRANSFER_STATUSES`, the same
 *     closed vocabulary `findActiveByEmployeeId` encodes, not re-reasoned
 *     about from `WORKFLOW_DEFINITIONS` directly).
 *   - `loadEmployeeRef`'s `404` — "an intelligence/history view FOR a subject
 *     that does not exist is a request about nothing" — is the exact same
 *     judgment `ProjectIntelligenceQueryService.getProjectIntelligence`
 *     reaches for `projectId`, applied to `employeeId`.
 *
 * === Pure computation, fully unit-testable ===
 * Every `compute*`/`build*`/`aggregate*` method below — and the free helper
 * functions above (`daysBetween`/`agingBucketFor`/`ratePercent`/`round1`/
 * `indexSubmittedTransitions`) — takes plain data and returns a plain shape,
 * with zero Prisma/NestJS coupling: the EXACT "shared arithmetic primitives,
 * kept free of I/O so they stay trivially unit-testable" discipline
 * `organization-query.service.ts`'s closing helper section establishes (see
 * its header) and `organization-query.service.spec.ts` exercises directly —
 * this service's own spec follows the identical "mock the repository, assert
 * on pure computation" shape.
 * =============================================================================
 */
@Injectable()
export class TransferIntelligenceQueryService {
  constructor(
    private readonly repository: TransferIntelligenceQueryRepository,
    private readonly transferRequestRepository: TransferRequestRepository,
  ) {}

  // ---------------------------------------------------------------------------
  // Transfer Pipeline
  // ---------------------------------------------------------------------------

  async getPipeline(): Promise<TransferPipelineSummary> {
    const records = await this.repository.findAllForAnalytics();
    return computePipeline(records);
  }

  // ---------------------------------------------------------------------------
  // Transfer Aging Analysis
  // ---------------------------------------------------------------------------

  async getAging(): Promise<TransferAgingAnalysis> {
    const [activeRequests, submittedTransitions] = await Promise.all([
      this.repository.findActiveWithEmployee(),
      this.repository.findSubmittedTransitions(),
    ]);
    const submittedAtByRequestId = indexSubmittedTransitions(submittedTransitions);
    return computeAging(activeRequests, submittedAtByRequestId, new Date());
  }

  // ---------------------------------------------------------------------------
  // Source vs Destination Analytics
  // ---------------------------------------------------------------------------

  async getSourceDestinationAnalytics(): Promise<TransferSourceDestinationAnalytics> {
    const [records, pools] = await Promise.all([
      this.repository.findAllForAnalytics(),
      this.repository.findAllPoolRefs(),
    ]);

    return {
      bySourcePool: aggregatePoolActivity(records, pools, (record) => record.sourcePoolId),
      byDestinationPool: aggregatePoolActivity(records, pools, (record) => record.destinationPoolId),
    };
  }

  // ---------------------------------------------------------------------------
  // Employee Transfer History
  // ---------------------------------------------------------------------------

  /**
   * `404`s on the EMPLOYEE first — "a transfer history FOR an employee who
   * does not exist is a request about nothing," the same posture
   * `ProjectIntelligenceQueryService.getProjectIntelligence` takes for
   * `projectId` (see this service's header). Everything after that point is
   * composition over an established-to-exist subject: an employee with zero
   * transfer requests is a completely ordinary state (most employees have
   * never been transferred) and renders as empty arrays, never a `404`.
   */
  async getEmployeeHistory(employeeId: string): Promise<EmployeeTransferHistory> {
    const employee = await this.repository.findEmployeeRefById(employeeId);
    if (!employee) {
      throw new NotFoundException(`Employee '${employeeId}' was not found`);
    }

    const transferRequests = await this.transferRequestRepository.findMany({ employeeId });
    const transitions = await this.repository.findTransitionsByRequestIds(transferRequests.map((request) => request.id));

    return {
      employee,
      transferRequests,
      timeline: buildEmployeeTimeline(transferRequests, transitions),
    };
  }

  // ---------------------------------------------------------------------------
  // Transfer Intelligence Summary
  // ---------------------------------------------------------------------------

  async getSummary(): Promise<TransferIntelligenceSummary> {
    const [records, submittedTransitions] = await Promise.all([
      this.repository.findAllForAnalytics(),
      this.repository.findSubmittedTransitions(),
    ]);
    const submittedAtByRequestId = indexSubmittedTransitions(submittedTransitions);
    return computeSummary(records, submittedAtByRequestId);
  }
}

// =============================================================================
// Pure helpers — shared arithmetic/assembly primitives, kept free of NestJS/
// Prisma I/O so they (and everything built on them) stay trivially
// unit-testable. See the service header's "Pure computation" section.
// =============================================================================

/** Tallies `records` by `status`, against the closed `TRANSFER_REQUEST_STATUSES` vocabulary — the zero-filled, stably-ordered shape `TransferPipelineSummary` documents (see its header). */
export function computePipeline(records: TransferAnalyticsRecord[]): TransferPipelineSummary {
  const counts = TRANSFER_REQUEST_STATUSES.map((status) => ({
    status,
    count: records.filter((record) => record.status === status).length,
  }));
  return { counts, total: records.length };
}

/**
 * One active request, aged as of `asOf`. `daysSinceSubmission` is read
 * straight off `submittedAtByRequestId` — `null` for any request absent from
 * that index, which (per `findSubmittedTransitions`'s header) is EXACTLY the
 * set of requests that have never been `SUBMITTED`: every `DRAFT` that has
 * never moved, and ONLY those (a `SUBMITTED` request always has exactly one
 * such row, by the workflow's own irreversibility — see
 * `WORKFLOW_DEFINITIONS.TransferRequest`). This is therefore a genuine
 * "this fact does not exist for this request" `null`, not a derivable `0` —
 * collapsing the two would tell an operator "submitted moments ago" about a
 * request that has, in truth, never been submitted at all.
 */
export function buildAgingEntry(
  record: ActiveTransferRequestRecord,
  submittedAtByRequestId: Map<string, Date>,
  asOf: Date,
): TransferAgingEntry {
  const daysSinceCreation = daysBetween(asOf, record.createdAt);
  const submittedAt = submittedAtByRequestId.get(record.id) ?? null;

  return {
    transferRequestId: record.id,
    requestNumber: record.requestNumber,
    status: record.status,
    employee: record.employee,
    createdAt: record.createdAt,
    daysSinceCreation,
    daysSinceSubmission: submittedAt ? daysBetween(asOf, submittedAt) : null,
    agingBucket: agingBucketFor(daysSinceCreation),
  };
}

/** Assembles the full `TransferAgingAnalysis` — every active request aged via `buildAgingEntry`, plus a zero-filled `bucketCounts` tally over `TRANSFER_AGING_BUCKETS` (the same "closed vocabulary, always present, even at zero" shape `computePipeline` establishes for status — see `TransferPipelineSummary.counts`'s header). */
export function computeAging(
  activeRequests: ActiveTransferRequestRecord[],
  submittedAtByRequestId: Map<string, Date>,
  asOf: Date,
): TransferAgingAnalysis {
  const requests = activeRequests.map((record) => buildAgingEntry(record, submittedAtByRequestId, asOf));

  const bucketCounts = TRANSFER_AGING_BUCKETS.reduce(
    (tally, bucket) => {
      tally[bucket] = requests.filter((entry) => entry.agingBucket === bucket).length;
      return tally;
    },
    {} as Record<TransferAgingBucket, number>,
  );

  return { asOf, requests, bucketCounts };
}

/**
 * One pool's activity in ONE role — every record naming it via `poolIdOf`
 * (e.g. `record => record.sourcePoolId`), tallied by status. Shared by both
 * `bySourcePool`/`byDestinationPool` (the role is the only thing that
 * differs — see `TransferPoolAggregate`'s header for why one shape answers
 * both questions).
 *
 * Pools with ZERO matching requests are OMITTED — the deliberate inverse of
 * `computePipeline`'s "always zero-fill" choice. `TransferRequest.status` is
 * a closed, five-value, ALWAYS-RELEVANT vocabulary (every request has
 * exactly one, and a dashboard meaningfully shows "0 REJECTED" as a fact
 * worth knowing); `EmployeePool` is an open, organization-sized set where
 * "this pool has never been named on a transfer" is the OVERWHELMINGLY
 * common case (most pools never are) — zero-filling it would bury the
 * pools that actually matter to this view under a long tail of all-zero
 * rows. See `TransferSourceDestinationAnalytics`'s header for this same
 * reasoning, restated at the type level.
 */
export function aggregatePoolActivity(
  records: TransferAnalyticsRecord[],
  pools: { id: string; code: string; name: string }[],
  poolIdOf: (record: TransferAnalyticsRecord) => string,
): TransferPoolAggregate[] {
  const aggregates: TransferPoolAggregate[] = [];

  for (const pool of pools) {
    const matching = records.filter((record) => poolIdOf(record) === pool.id);
    if (matching.length === 0) {
      continue;
    }

    aggregates.push({
      pool: { id: pool.id, code: pool.code, name: pool.name },
      totalRequests: matching.length,
      approved: matching.filter((record) => record.status === 'APPROVED').length,
      rejected: matching.filter((record) => record.status === 'REJECTED').length,
      cancelled: matching.filter((record) => record.status === 'CANCELLED').length,
    });
  }

  return aggregates;
}

/**
 * Flattens every `TransferStatusTransition` across `transferRequests` into
 * ONE chronologically-ordered (oldest-first) cross-request timeline, each
 * entry carrying its parent request's `requestNumber` — see
 * `EmployeeTransferTimelineEntry`'s header for why that one denormalized
 * field is what makes a cross-request entry self-describing.
 *
 * `transitions` arrives PRE-SORTED oldest-first, request-by-request (it is
 * `findTransitionsByRequestIds`'s `orderBy: { transitionedAt: 'asc' }`
 * output) — but that ordering is per-`transferRequestId` GROUP, not global:
 * Prisma's `IN (...)` query has no cross-group ordering guarantee. A second,
 * STABLE sort by `transitionedAt` here is what actually produces "this
 * employee's complete chronological timeline" rather than "several correctly-
 * ordered sub-sequences, concatenated in arbitrary request order." `Array.
 * prototype.sort` is stable per the ES2019 spec (guaranteed in the Node
 * runtimes this codebase targets), so transitions that share a millisecond —
 * e.g. two rows written in the same `transition(...)` call — retain their
 * already-correct relative order rather than being shuffled.
 */
export function buildEmployeeTimeline(
  transferRequests: TransferRequest[],
  transitions: TransferStatusTransition[],
): EmployeeTransferTimelineEntry[] {
  const requestNumberById = new Map(transferRequests.map((request) => [request.id, request.requestNumber]));

  return [...transitions]
    .sort((a, b) => a.transitionedAt.getTime() - b.transitionedAt.getTime())
    .map((transition) => ({
      ...transition,
      requestNumber: requestNumberById.get(transition.transferRequestId) ?? transition.transferRequestId,
    }));
}

/**
 * Assembles the organization-wide rollup. `approvalRate`/`rejectionRate`
 * share ONE denominator (`approved + rejected` — every request that has ever
 * reached a DECISION; see `TransferIntelligenceSummary.approvalRate`'s
 * header for why `CANCELLED`/`DRAFT`/`SUBMITTED` are correctly excluded from
 * it) computed ONCE and reused — guaranteeing they are always either both
 * present or both `null`, by construction, never one without the other.
 *
 * `averageApprovalTimeDays` is computed ONLY over `APPROVED` requests whose
 * `decidedAt` AND indexed `submittedAt` are both present — see
 * `TransferIntelligenceSummary.averageApprovalTimeDays`'s header for why
 * `REJECTED` decisions are excluded by definition, not by oversight. (Every
 * `APPROVED` request, by the workflow's own shape — `SUBMITTED → APPROVED` is
 * the only path to that state — necessarily HAS both timestamps; the guard
 * exists to keep this function total over its DECLARED input type, the same
 * defensive-but-never-triggered posture `loadOptional`'s NotFoundException
 * narrowing takes in `ProjectIntelligenceQueryService`, not a sign any gap is
 * expected in practice.)
 */
export function computeSummary(
  records: TransferAnalyticsRecord[],
  submittedAtByRequestId: Map<string, Date>,
): TransferIntelligenceSummary {
  const totalRequests = records.length;
  const activeRequests = records.filter((record) => ACTIVE_TRANSFER_STATUSES.includes(record.status)).length;
  const approvedRequests = records.filter((record) => record.status === 'APPROVED');
  const rejectedRequests = records.filter((record) => record.status === 'REJECTED');
  const cancelledRequests = records.filter((record) => record.status === 'CANCELLED');

  const decidedCount = approvedRequests.length + rejectedRequests.length;
  const approvalRate = ratePercent(approvedRequests.length, decidedCount);
  const rejectionRate = ratePercent(rejectedRequests.length, decidedCount);

  const approvalDurationsInDays = approvedRequests
    .map((record) => {
      const submittedAt = submittedAtByRequestId.get(record.id);
      if (!submittedAt || !record.decidedAt) {
        return null;
      }
      return daysBetween(record.decidedAt, submittedAt);
    })
    .filter((duration): duration is number => duration !== null);

  const averageApprovalTimeDays =
    approvalDurationsInDays.length === 0
      ? null
      : round1(approvalDurationsInDays.reduce((total, duration) => total + duration, 0) / approvalDurationsInDays.length);

  return {
    totalRequests,
    activeRequests,
    approvedRequests: approvedRequests.length,
    rejectedRequests: rejectedRequests.length,
    cancelledRequests: cancelledRequests.length,
    approvalRate,
    rejectionRate,
    averageApprovalTimeDays,
  };
}
