import { createContext, ReactNode, useCallback, useContext, useMemo } from 'react';

/**
 * TransferIntelligenceContext
 * =============================================================================
 * Type-safe frontend client for the Phase 3.2 "Transfer Intelligence &
 * Analytics" read layer — the five aggregation endpoints under
 * `/api/transfer-intelligence/*` this UI is built entirely on top of:
 *
 *   GET /transfer-intelligence/summary
 *   GET /transfer-intelligence/pipeline
 *   GET /transfer-intelligence/aging
 *   GET /transfer-intelligence/source-destination
 *   GET /transfer-intelligence/employees/:employeeId/history
 *
 * Every interface below is a deliberate, field-for-field mirror of its
 * backend counterpart in
 * `apps/api/.../transfer-intelligence-query/transfer-intelligence-query.types.ts`
 * — right down to *why* each field is shaped the way it is (see that file's
 * header for the full design rationale this mirrors verbatim, including the
 * "rates/averages are `number | null`, never `safeDivide`'d to `0`" posture).
 *
 * === Boundary conversions this context performs ===
 * `TransferIntelligenceQueryService` returns plain `number`/`Date`/`null`
 * figures for everything it computes itself (no `Prisma.Decimal` anywhere in
 * this domain — `TransferRequest` carries none; see that model's schema) —
 * Nest's JSON serialization reduces every `Date` to an ISO `string` on the
 * wire, so every `Date`-typed backend field below is typed `string` here,
 * exactly as `IntelligenceLifecycleTransition.transitionedAt` is in
 * `ProjectIntelligenceContext`. `transferRequests`/`timeline` — the ONE place
 * this layer passes raw `TransferRequest`/`TransferStatusTransition` rows
 * through verbatim (see `EmployeeTransferHistory`'s backend header) — are
 * typed as plain field-for-field mirrors for the same reason: nothing here
 * converts what it doesn't itself compute.
 *
 * Shaped as a thin **API-access context** — `fetchX(): Promise<...>` with no
 * cached state of its own — exactly like `ProjectIntelligenceContext`/
 * `OrganizationQueryContext` (see either header for the full "own your own
 * async lifecycle, one provider, one mockable seam per view" rationale).
 * =============================================================================
 */

// --- Shared reference shapes --------------------------------------------------

export interface TransferPoolRef {
  id: string;
  code: string;
  name: string;
}

export interface TransferEmployeeRef {
  id: string;
  employeeCode: string;
  name: string;
}

// --- Transfer Pipeline ---------------------------------------------------------

export interface TransferPipelineStatusCount {
  status: string;
  count: number;
}

export interface TransferPipelineSummary {
  counts: TransferPipelineStatusCount[];
  total: number;
}

// --- Transfer Aging Analysis ----------------------------------------------------

export type TransferAgingBucket = '0-7' | '8-15' | '16-30' | '30+';

export const TRANSFER_AGING_BUCKETS: readonly TransferAgingBucket[] = ['0-7', '8-15', '16-30', '30+'];

export interface TransferAgingEntry {
  transferRequestId: string;
  requestNumber: string;
  status: string;
  employee: TransferEmployeeRef;
  createdAt: string;
  daysSinceCreation: number;
  /** `null` for a request that has never been `SUBMITTED` — see the backend `TransferAgingEntry`'s header for why this is a genuine "this fact does not exist" `null`, never a derivable `0`. */
  daysSinceSubmission: number | null;
  agingBucket: TransferAgingBucket;
}

export interface TransferAgingAnalysis {
  /** ISO instant this analysis was computed — every `daysSince*`/`agingBucket` figure is relative to THIS moment, not "now" at render time. */
  asOf: string;
  requests: TransferAgingEntry[];
  bucketCounts: Record<TransferAgingBucket, number>;
}

// --- Source vs Destination Analytics ---------------------------------------------

export interface TransferPoolAggregate {
  pool: TransferPoolRef;
  totalRequests: number;
  approved: number;
  rejected: number;
  cancelled: number;
}

export interface TransferSourceDestinationAnalytics {
  /** Only pools that appear as a SOURCE on at least one request — zero-activity pools are deliberately omitted (an open, organization-sized set; see the backend `TransferSourceDestinationAnalytics`'s header for the contrast with the closed, zero-filled status vocabulary `TransferPipelineSummary.counts` uses). */
  bySourcePool: TransferPoolAggregate[];
  byDestinationPool: TransferPoolAggregate[];
}

// --- Employee Transfer History ----------------------------------------------------

/** Field-for-field mirror of the raw `TransferRequest` row — the SAME shape `transfer-request` endpoints already return; this view re-derives nothing about it (see `EmployeeTransferHistory`'s backend header: "decision history" and "effective transfer dates" already live on these native columns). */
export interface TransferRequestRecord {
  id: string;
  requestNumber: string;
  status: string;
  employeeId: string;
  sourcePoolId: string;
  destinationPoolId: string;
  businessReason: string;
  remarks: string | null;
  decisionRemarks: string | null;
  requestedAt: string;
  effectiveTransferDate: string | null;
  decidedAt: string | null;
  requestedByUserId: string;
  requestedByUsername: string;
  decidedByUserId: string | null;
  decidedByUsername: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Field-for-field mirror of `TransferStatusTransition`, `+ requestNumber` — see `EmployeeTransferTimelineEntry`'s backend header for why that one denormalized addition is what makes a CROSS-request timeline self-describing. */
export interface EmployeeTransferTimelineEntry {
  id: string;
  transferRequestId: string;
  requestNumber: string;
  fromStatus: string;
  toStatus: string;
  actorUserId: string;
  actorUsername: string;
  reason: string | null;
  transitionedAt: string;
}

export interface EmployeeTransferHistory {
  employee: TransferEmployeeRef;
  transferRequests: TransferRequestRecord[];
  timeline: EmployeeTransferTimelineEntry[];
}

// --- Transfer Intelligence Summary -------------------------------------------------

export interface TransferIntelligenceSummary {
  totalRequests: number;
  activeRequests: number;
  approvedRequests: number;
  rejectedRequests: number;
  cancelledRequests: number;
  /** `null` when no request has ever been decided — see the backend `TransferIntelligenceSummary`'s header for why `0` would be an actively misleading stand-in here. */
  approvalRate: number | null;
  rejectionRate: number | null;
  averageApprovalTimeDays: number | null;
}

// =============================================================================

export interface TransferIntelligenceContextValue {
  /** `GET /transfer-intelligence/summary` — see `TransferIntelligenceSummary`. */
  fetchTransferSummary: () => Promise<TransferIntelligenceSummary>;
  /** `GET /transfer-intelligence/pipeline` — see `TransferPipelineSummary`. */
  fetchTransferPipeline: () => Promise<TransferPipelineSummary>;
  /** `GET /transfer-intelligence/aging` — see `TransferAgingAnalysis`. */
  fetchTransferAging: () => Promise<TransferAgingAnalysis>;
  /** `GET /transfer-intelligence/source-destination` — see `TransferSourceDestinationAnalytics`. */
  fetchTransferSourceDestination: () => Promise<TransferSourceDestinationAnalytics>;
  /** `GET /transfer-intelligence/employees/:employeeId/history` — see `EmployeeTransferHistory`. */
  fetchEmployeeTransferHistory: (employeeId: string) => Promise<EmployeeTransferHistory>;
}

const TransferIntelligenceContext = createContext<TransferIntelligenceContextValue | undefined>(undefined);

const STORAGE_KEY = 'pwip.auth.accessToken';

/**
 * Thin fetch wrapper attaching the bearer token and parsing JSON —
 * deliberately duplicated from the sibling contexts' `apiFetch` rather than
 * imported or extracted to a shared module — see `OrganizationQueryContext`'s
 * identical header note for the full "small, intentional duplication" rationale.
 */
async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem(STORAGE_KEY);
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`/api${path}`, { ...init, headers });

  if (!response.ok) {
    throw new Error(`Request to ${path} failed with status ${response.status}`);
  }

  return (await response.json()) as T;
}

export function TransferIntelligenceProvider({ children }: { children: ReactNode }) {
  const fetchTransferSummary = useCallback(
    () => apiFetch<TransferIntelligenceSummary>('/transfer-intelligence/summary'),
    [],
  );

  const fetchTransferPipeline = useCallback(
    () => apiFetch<TransferPipelineSummary>('/transfer-intelligence/pipeline'),
    [],
  );

  const fetchTransferAging = useCallback(
    () => apiFetch<TransferAgingAnalysis>('/transfer-intelligence/aging'),
    [],
  );

  const fetchTransferSourceDestination = useCallback(
    () => apiFetch<TransferSourceDestinationAnalytics>('/transfer-intelligence/source-destination'),
    [],
  );

  const fetchEmployeeTransferHistory = useCallback(
    (employeeId: string) =>
      apiFetch<EmployeeTransferHistory>(`/transfer-intelligence/employees/${encodeURIComponent(employeeId)}/history`),
    [],
  );

  const value = useMemo<TransferIntelligenceContextValue>(
    () => ({
      fetchTransferSummary,
      fetchTransferPipeline,
      fetchTransferAging,
      fetchTransferSourceDestination,
      fetchEmployeeTransferHistory,
    }),
    [
      fetchTransferSummary,
      fetchTransferPipeline,
      fetchTransferAging,
      fetchTransferSourceDestination,
      fetchEmployeeTransferHistory,
    ],
  );

  return <TransferIntelligenceContext.Provider value={value}>{children}</TransferIntelligenceContext.Provider>;
}

/** Hook for consuming the Transfer Intelligence API client anywhere within `<TransferIntelligenceProvider>`. */
export function useTransferIntelligence(): TransferIntelligenceContextValue {
  const context = useContext(TransferIntelligenceContext);
  if (!context) {
    throw new Error('useTransferIntelligence() must be used within a <TransferIntelligenceProvider>');
  }
  return context;
}
