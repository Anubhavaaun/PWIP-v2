import { createContext, ReactNode, useCallback, useContext, useMemo } from 'react';

/**
 * ResourceGapContext
 * =============================================================================
 * Type-safe frontend client for the Phase 4.1 "Resource Gap Engine
 * Foundation" read layer — the four endpoints under `/api/resource-gap/*`
 * this UI is built entirely on top of:
 *
 *   GET /resource-gap/summary
 *   GET /resource-gap/pools
 *   GET /resource-gap/pools/:poolId
 *   GET /resource-gap/critical
 *
 * Every interface below is a deliberate, field-for-field mirror of its
 * backend counterpart in
 * `apps/api/.../resource-gap/resource-gap.types.ts` — right down to *why*
 * each field is shaped the way it is (see that file's header for the full
 * "where does 'required' come from" derivation rationale this mirrors
 * verbatim — demand is derived from currently-active `Allocation` rows on a
 * pool's active employees, never invented or stubbed).
 *
 * === Boundary conversions this context performs ===
 * `ResourceGapService` returns plain `number`/`string`/`null` figures for
 * everything it computes (`Prisma.Decimal` is normalized to `number` at the
 * query boundary — see that service's `toNumber`/`round2` helpers) — so,
 * exactly like `TransferIntelligenceContext`, there is NO `Decimal`
 * boundary to mind here at all; every figure below is already a plain
 * `number`/`string`/`null` on the wire.
 *
 * Shaped as a thin **API-access context** — `fetchX(): Promise<...>` with no
 * cached state of its own — exactly like `TransferIntelligenceContext`/
 * `ProjectIntelligenceContext`/`OrganizationQueryContext` (see any of their
 * headers for the full "own your own async lifecycle, one provider, one
 * mockable seam per view" rationale).
 * =============================================================================
 */

// --- Shared reference shapes --------------------------------------------------

export interface ResourceGapPoolRef {
  id: string;
  code: string;
  name: string;
}

// --- Resource Gap Status -------------------------------------------------------

/** The four classifications the spec names verbatim — see the backend `ResourceGapStatus`'s header for the exact, documented thresholds (derived from the utilization-capacity gap expressed as a fraction of available capacity). */
export type ResourceGapStatus = 'BALANCED' | 'SHORTAGE' | 'SURPLUS' | 'CRITICAL_SHORTAGE';

/** Closed status vocabulary, in the SAME fixed display order every status-census view in this UI uses — "most severe first" reads as a single "how worried should I be" gradient at a glance (mirrors `TRANSFER_AGING_BUCKETS`'s identical "declare the canonical order once, reuse it everywhere" posture). */
export const RESOURCE_GAP_STATUSES: readonly ResourceGapStatus[] = [
  'CRITICAL_SHORTAGE',
  'SHORTAGE',
  'BALANCED',
  'SURPLUS',
];

/** The simple three-way per-dimension read the spec's Gap Analysis triad produces — see the backend `GapDirection`'s header for the "distinct from `ResourceGapStatus`" contrast (a plain, unweighted sign test vs. the engine's single threshold-based overall verdict). */
export type GapDirection = 'SHORTAGE' | 'SURPLUS' | 'BALANCED';

// --- Resource Demand / Supply / Gap --------------------------------------------

/** "For each Employee Pool: Required employees / Required planning-focus employees / Required utilization capacity" — the spec's Resource Demand triad, verbatim. See `ResourceGapContext`'s header for exactly how each is derived from currently-active `Allocation` rows. */
export interface ResourceDemand {
  requiredEmployees: number;
  requiredPlanningFocusEmployees: number;
  /** May exceed `availableUtilizationCapacity` — that is precisely the shortage this engine exists to surface (see the backend `ResourceDemand.requiredUtilizationCapacity`'s doc-comment for the identical "this can legitimately exceed 100" framing, generalized from one employee to a whole pool). */
  requiredUtilizationCapacity: number;
}

/** "For each Employee Pool: Available employees / Available planning-focus employees / Available utilization capacity" — the spec's Resource Supply triad, verbatim. */
export interface ResourceSupply {
  availableEmployees: number;
  availablePlanningFocusEmployees: number;
  /** `availableEmployees * 100` — every active employee's full capacity IS 100 points, the one normalizing assumption that makes "demand vs. supply, in capacity points" comparable at all. */
  availableUtilizationCapacity: number;
}

/** "Calculate: Shortage / Surplus / Balanced for: Headcount / Planning-focus headcount / Utilization capacity" — the spec's Gap Analysis triad, verbatim. Each `*Gap` is `available - required`; each `*Direction` is that gap's own three-way sign read. */
export interface ResourceGapAnalysis {
  headcountGap: number;
  headcountGapDirection: GapDirection;
  planningFocusHeadcountGap: number;
  planningFocusHeadcountGapDirection: GapDirection;
  /** The SAME figure the engine normalizes into the pool's overall `status` — see `classifyResourceGapStatus`'s backend header for the documented ±25% threshold this drives. */
  utilizationCapacityGap: number;
  utilizationCapacityGapDirection: GapDirection;
}

// --- Pool Resource Gap ----------------------------------------------------------

/** One pool's complete Resource Gap read — backs both `GET /resource-gap/pools` (every pool) and `GET /resource-gap/pools/:poolId` (one pool, by id). */
export interface PoolResourceGap {
  poolId: string;
  poolCode: string;
  poolName: string;
  /** `null` for shared (organization-wide) pools — mirrors `PoolCapacitySummary.zic`/`TransferPoolRef`'s identical nullable-`zicId` design. */
  zic: ResourceGapPoolRef | null;
  isSharedPool: boolean;
  demand: ResourceDemand;
  supply: ResourceSupply;
  gap: ResourceGapAnalysis;
  status: ResourceGapStatus;
}

// --- Resource Gap Summary --------------------------------------------------------

/** Org-wide rollup: every pool's demand/supply summed, the SAME gap-analysis-and-status derivation re-applied at that aggregate scale, plus a census of how many pools fall into each `ResourceGapStatus` band. The natural "front door" headline view. */
export interface ResourceGapSummary {
  totalPools: number;
  /** Zero-filled census over the full, closed `ResourceGapStatus` vocabulary — `0` is a genuine count, never a missing key (mirrors `TransferPipelineSummary.counts`'s identical "closed vocabulary, always present" posture). */
  statusCounts: Record<ResourceGapStatus, number>;
  organization: {
    demand: ResourceDemand;
    supply: ResourceSupply;
    gap: ResourceGapAnalysis;
    status: ResourceGapStatus;
  };
}

// --- Critical Shortages -----------------------------------------------------------

/** `GET /resource-gap/critical` — every pool whose overall `status` is, specifically, `CRITICAL_SHORTAGE` (not the broader `SHORTAGE` band, which `GET /resource-gap/pools` already surfaces alongside everything else). A flat array — the count IS `.length`. */
export interface CriticalShortagesReport {
  pools: PoolResourceGap[];
}

// =============================================================================

export interface ResourceGapContextValue {
  /** `GET /resource-gap/summary` — see `ResourceGapSummary`. */
  fetchResourceGapSummary: () => Promise<ResourceGapSummary>;
  /** `GET /resource-gap/pools` — see `PoolResourceGap`. */
  fetchResourceGapPools: () => Promise<{ pools: PoolResourceGap[] }>;
  /** `GET /resource-gap/pools/:poolId` — see `PoolResourceGap`. */
  fetchResourceGapPoolById: (poolId: string) => Promise<PoolResourceGap>;
  /** `GET /resource-gap/critical` — see `CriticalShortagesReport`. */
  fetchCriticalShortages: () => Promise<CriticalShortagesReport>;
}

const ResourceGapContext = createContext<ResourceGapContextValue | undefined>(undefined);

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

export function ResourceGapProvider({ children }: { children: ReactNode }) {
  const fetchResourceGapSummary = useCallback(() => apiFetch<ResourceGapSummary>('/resource-gap/summary'), []);

  const fetchResourceGapPools = useCallback(
    () => apiFetch<{ pools: PoolResourceGap[] }>('/resource-gap/pools'),
    [],
  );

  const fetchResourceGapPoolById = useCallback(
    (poolId: string) => apiFetch<PoolResourceGap>(`/resource-gap/pools/${encodeURIComponent(poolId)}`),
    [],
  );

  const fetchCriticalShortages = useCallback(
    () => apiFetch<CriticalShortagesReport>('/resource-gap/critical'),
    [],
  );

  const value = useMemo<ResourceGapContextValue>(
    () => ({
      fetchResourceGapSummary,
      fetchResourceGapPools,
      fetchResourceGapPoolById,
      fetchCriticalShortages,
    }),
    [fetchResourceGapSummary, fetchResourceGapPools, fetchResourceGapPoolById, fetchCriticalShortages],
  );

  return <ResourceGapContext.Provider value={value}>{children}</ResourceGapContext.Provider>;
}

/** Hook for consuming the Resource Gap API client anywhere within `<ResourceGapProvider>`. */
export function useResourceGap(): ResourceGapContextValue {
  const context = useContext(ResourceGapContext);
  if (!context) {
    throw new Error('useResourceGap() must be used within a <ResourceGapProvider>');
  }
  return context;
}
