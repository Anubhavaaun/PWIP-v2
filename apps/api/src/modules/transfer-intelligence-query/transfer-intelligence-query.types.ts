/**
 * Transfer Intelligence Query Layer — response shapes
 * =============================================================================
 * Plain, serialization-ready interfaces for the five Phase 3.2 read APIs —
 * the Transfer-domain equivalent of `organization-query.types.ts` (Phase 1.3):
 * a dedicated, read-optimized, pre-aggregated shape per view, owned by THIS
 * layer rather than passed through from `TransferRequest`/
 * `TransferStatusTransition` verbatim. Unlike `ProjectIntelligenceSummary`
 * (Phase 2.5 — a pure façade whose every field IS another service's
 * already-computed output, because every figure it needed already existed),
 * NONE of the aggregate figures here existed anywhere before this phase —
 * "counts grouped by status," "aging buckets," "approval rate," "average
 * approval time" are all first-class computations this layer is the one and
 * only owner of. That makes this layer's shape a structural sibling of
 * `OrganizationQueryService`'s Phase 1.3 outputs (`PoolCapacitySummary`,
 * `UtilizationSummary`, …), not `ProjectIntelligenceQueryService`'s — see
 * `TransferIntelligenceQueryService`'s header for the fuller "why a
 * repository, not a façade" rationale this mirrors.
 *
 * `TransferRequest`/`TransferStatusTransition` rows that DO flow through
 * verbatim (the Employee Transfer History view's `transferRequests`/
 * `timeline`) keep their Prisma-shaped `Date`/`Decimal` fields exactly as
 * `TransferRequestController` already exposes them — no bespoke conversion
 * for data this phase does not itself derive (the same "no shapes of its own
 * for any sub-resource it doesn't compute" posture `ProjectIntelligenceSummary`
 * documents for ITS pass-through fields).
 * =============================================================================
 */

import { TransferRequest, TransferStatusTransition } from '@prisma/client';

/** A small, named reference to an `EmployeePool` — the one identity shape `Source vs Destination Analytics` needs to label its aggregates with (mirrors `OrgRefSummary`'s "id/code/name" shape, defined locally rather than imported — this layer reads `EmployeePool` directly, exactly as `OrganizationQueryRepository` does, and owns its own response vocabulary; see that module's header for why a query layer queries raw Prisma rather than composing a sibling's types). */
export interface TransferPoolRef {
  id: string;
  code: string;
  name: string;
}

/** A small, named reference to an `Employee` — labels the Employee Transfer History view's subject. */
export interface TransferEmployeeRef {
  id: string;
  employeeCode: string;
  name: string;
}

// --- Transfer Pipeline --------------------------------------------------------

/**
 * The five-state `TransferRequest` lifecycle (`WORKFLOW_DEFINITIONS.
 * TransferRequest`'s exhaustive state set), zero-filled — every status
 * appears even when its count is `0`, so a pipeline visualization never has
 * to special-case "this status has no requests yet" as an absent key. The
 * SAME closed vocabulary `TRANSITION_PERMISSION_BY_TARGET`/`WORKFLOW_
 * DEFINITIONS.TransferRequest` already enumerate — not redeclared as a new
 * source of truth, just iterated over (see `TRANSFER_REQUEST_STATUSES` in the
 * service for the single shared array this and every other status-keyed
 * aggregate below iterates).
 */
export interface TransferPipelineStatusCount {
  status: string;
  count: number;
}

export interface TransferPipelineSummary {
  counts: TransferPipelineStatusCount[];
  total: number;
}

// --- Transfer Aging Analysis ---------------------------------------------------

/**
 * The spec's four suggested buckets, verbatim — a closed, ordered vocabulary
 * (like `UtilizationAggregationLevel`), not a free-form string, so a renderer
 * can lay out a fixed set of bucket columns/sections without guessing what
 * values might appear.
 */
export type TransferAgingBucket = '0-7' | '8-15' | '16-30' | '30+';

export const TRANSFER_AGING_BUCKETS: readonly TransferAgingBucket[] = ['0-7', '8-15', '16-30', '30+'];

/**
 * One ACTIVE (`DRAFT`/`SUBMITTED` — the same "occupies a live lifecycle slot"
 * definition `TransferRequestRepository.findActiveByEmployeeId`'s header
 * documents and `TransferRequestService.assertEmployeeNotInTransition` relies
 * on; terminal requests have nothing left to "age" toward) request, aged as
 * of the moment this query ran.
 *
 * `daysSinceSubmission` is `null` for a request that has never been
 * `SUBMITTED` — i.e. every `DRAFT` (the only active status that can reach
 * this view without ever having carried a `SUBMITTED` transition; `SUBMITTED`
 * requests always have exactly one, by construction — see
 * `TransferIntelligenceQueryService.buildAgingEntry`'s header for why this
 * is a genuine `null`, not a derivable `0`).
 */
export interface TransferAgingEntry {
  transferRequestId: string;
  requestNumber: string;
  status: string;
  employee: TransferEmployeeRef;
  createdAt: Date;
  /** Whole days elapsed between `createdAt` and the moment this query ran — see `daysBetween`'s header for the truncation convention shared with `daysSinceSubmission`. */
  daysSinceCreation: number;
  /** `null` exactly when this request has never been `SUBMITTED` (see this interface's header). Otherwise, whole days elapsed since its one `SUBMITTED` transition. */
  daysSinceSubmission: number | null;
  /** Bucketed on `daysSinceCreation` — "how long has this request existed, total" is the aging signal an operator scanning a backlog needs first; `daysSinceSubmission` remains independently visible alongside it for the narrower "how long has this been awaiting a DECISION" question. See `agingBucketFor`'s header for the exact thresholds. */
  agingBucket: TransferAgingBucket;
}

export interface TransferAgingAnalysis {
  /** The instant this analysis was computed — every `daysSince*`/`agingBucket` figure is relative to this moment, not to "now" at render time; carrying it lets a caller display "as of HH:MM" rather than silently drifting. */
  asOf: Date;
  requests: TransferAgingEntry[];
  /** Per-bucket counts over `requests`, in `TRANSFER_AGING_BUCKETS` order — the zero-filled "every bucket present" shape `TransferPipelineSummary.counts` already establishes for status, generalized to buckets. */
  bucketCounts: Record<TransferAgingBucket, number>;
}

// --- Source vs Destination Analytics -------------------------------------------

/**
 * One pool's transfer activity in ONE role (source — "people leaving this
 * pool" — or destination — "people arriving at this pool"; the SAME four
 * counts answer both questions, just scoped by `sourcePoolId` vs.
 * `destinationPoolId`). `totalRequests` is this layer's role-neutral name for
 * the spec's "Requests initiated" — chosen because "initiated" reads naturally
 * for the source view ("requests that started moving people out of this
 * pool") but not the destination one ("requests that started moving people
 * INTO this pool" is the more honest gloss there); one field, one meaning
 * ("how many requests name this pool in this role, of any status"), labelled
 * by the section it appears in rather than by a name that would need a
 * silent re-reading depending on which array it's found in.
 */
export interface TransferPoolAggregate {
  pool: TransferPoolRef;
  /** Every request naming this pool in this role, regardless of status — the role-neutral form of the spec's "Requests initiated." */
  totalRequests: number;
  approved: number;
  rejected: number;
  cancelled: number;
}

export interface TransferSourceDestinationAnalytics {
  /** Only pools that appear as a SOURCE on at least one request — see `TransferIntelligenceQueryService.aggregatePoolActivity`'s header for why a zero-activity pool is omitted here (in deliberate contrast to `TransferPipelineSummary.counts`'s zero-filled status vocabulary: pools are an open, organization-sized set, statuses are five fixed values). */
  bySourcePool: TransferPoolAggregate[];
  /** Only pools that appear as a DESTINATION on at least one request — same omission rule, scoped to the other role. */
  byDestinationPool: TransferPoolAggregate[];
}

// --- Employee Transfer History --------------------------------------------------

/**
 * One lifecycle move, in the context of the EMPLOYEE's complete cross-request
 * timeline — `TransferStatusTransition`'s exact shape (this view passes every
 * such row through verbatim; see this file's header), `+ requestNumber`. That
 * one denormalized addition is the SOLE reason this isn't simply
 * `TransferStatusTransition[]`: a single-request lifecycle view (like
 * `TransferRequestController`'s own `getStatusTransitions`) never needs to
 * say which request a transition belongs to — its URL already establishes
 * that. A CROSS-request, employee-scoped timeline is the first view in this
 * codebase where "which request was THIS move on" becomes part of the fact
 * itself, not implied by where you're looking — `requestNumber` (the
 * human-facing identity `TransferRequestService.generateRequestNumber`
 * mints, not the opaque `transferRequestId` already present on every row) is
 * what makes each entry self-describing without forcing the renderer to
 * cross-reference `transferRequests` by id on every row.
 */
export interface EmployeeTransferTimelineEntry extends TransferStatusTransition {
  requestNumber: string;
}

/**
 * "Transfer requests / Lifecycle transitions / Decision history / Effective
 * transfer dates / a complete employee transfer timeline" (the spec's exact
 * deliverable list) — assembled from exactly TWO arrays, deliberately, not
 * five parallel ones:
 *
 *   - `transferRequests` — the RAW `TransferRequest[]` rows (verbatim, the
 *     same shape `TransferRequestController.findAll` already returns) ALREADY
 *     carry "decision history" (`status`/`decidedByUsername`/`decidedAt`/
 *     `decisionRemarks`) and "effective transfer dates"
 *     (`effectiveTransferDate`) as their own native columns — see
 *     `TransferRequest`'s schema doc-comment. Re-projecting them into two
 *     bespoke "decision record" / "effective date record" shapes would
 *     duplicate data this view's own first deliverable already contains,
 *     forcing a renderer to cross-reference two arrays for facts that live on
 *     ONE row. They are exactly as complete, and exactly as available, here
 *     as a `GET /organization/transfer-requests?employeeId=…` caller already
 *     sees them — this view's value is in what it adds (the cross-request
 *     timeline below), not in re-deriving what's already there.
 *   - `timeline` — "Lifecycle transitions" AND "a complete employee transfer
 *     timeline," merged: every `TransferStatusTransition` across every one of
 *     this employee's requests, flattened into ONE chronologically-ordered
 *     (oldest-first — the same convention `TransferRequestRepository.
 *     findStatusTransitions` already establishes per-request) list. A
 *     "lifecycle transitions" array scoped per-request would just be
 *     `transferRequests.map(r => r.statusTransitions)` — strictly less useful
 *     than the cross-request merge the spec's OWN "complete... timeline"
 *     phrase asks for, and one more shape for a renderer to flatten itself.
 */
export interface EmployeeTransferHistory {
  employee: TransferEmployeeRef;
  transferRequests: TransferRequest[];
  timeline: EmployeeTransferTimelineEntry[];
}

// --- Transfer Intelligence Summary ----------------------------------------------

/**
 * The organization-wide rollup — Phase 3.2's "front door" figure, the
 * Transfer-domain analogue of `UtilizationSummary.organization`.
 *
 * `approvalRate`/`rejectionRate`/`averageApprovalTimeDays` are deliberately
 * `number | null`, NOT `safeDivide`'d to `0` the way `OrganizationQueryService`
 * normalizes "average size of zero things" to `0` — see
 * `TransferIntelligenceQueryService.computeSummary`'s header for why THIS
 * empty-input case is categorically different (a rate or an average over ZERO
 * decisions has no honest numeric answer; reporting `0` would actively
 * misrepresent "no decisions have been made yet" as "every decision was a
 * rejection"/"decisions take no time," the exact "plausible but wrong" shape
 * this codebase's design reviews exist to catch).
 */
export interface TransferIntelligenceSummary {
  totalRequests: number;
  /** `DRAFT` + `SUBMITTED` — "occupies a live lifecycle slot," the same definition `TransferAgingAnalysis` scopes to. */
  activeRequests: number;
  approvedRequests: number;
  rejectedRequests: number;
  cancelledRequests: number;
  /** `approved / (approved + rejected) × 100`, to 1 decimal place — the fraction of DECIDED requests (the only ones a "rate of approval" can be meaningfully computed over; `CANCELLED`/`DRAFT`/`SUBMITTED` requests were never decided either way) that were approved. `null` when no request has yet reached a decision. */
  approvalRate: number | null;
  /** The complement of `approvalRate` over the same `approved + rejected` denominator — `null` under the identical empty-decision condition (and *only* then; the two are always either both present or both `null`, by construction — see `computeSummary`). */
  rejectionRate: number | null;
  /** Mean whole-day span between a request's `SUBMITTED` transition and its `decidedAt`, across `APPROVED` requests only — "average APPROVAL time," read literally (a `REJECTED` request was never approved; folding its decision-latency into an "approval" average would silently change what the figure measures). `null` when no request has yet been approved. Rounded to 1 decimal place — see `round1`. */
  averageApprovalTimeDays: number | null;
}
