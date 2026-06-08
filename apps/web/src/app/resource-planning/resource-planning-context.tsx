import { createContext, ReactNode, useCallback, useContext, useMemo } from 'react';

/**
 * ResourcePlanningContext
 * =============================================================================
 * Type-safe frontend client for the Phase 4.2 "Resource Planning
 * Intelligence" read layer — the four endpoints under
 * `/api/resource-planning/*` this UI is built entirely on top of:
 *
 *   GET /resource-planning/summary
 *   GET /resource-planning/pressure
 *   GET /resource-planning/planning-focus-risk
 *   GET /resource-planning/balancing-opportunities
 *
 * Every interface below is a deliberate, field-for-field mirror of its
 * backend counterpart in
 * `apps/api/.../resource-planning/resource-planning.types.ts` — right down to
 * *why* each field is shaped the way it is (see that file's header for the
 * full "this layer introduces no `demand`/`supply`/`gap`/`status` shapes of
 * its own; every recommendation type is derived from `PoolResourceGap`/
 * `ResourceGapSummary`" rationale this mirrors verbatim).
 *
 * === Boundary conversions this context performs ===
 * `ResourcePlanningService` returns plain `number`/`string`/`null` figures
 * for everything it computes — it composes ENTIRELY over `ResourceGapService`
 * 's own already-normalized outputs (`Prisma.Decimal` was normalized to
 * `number` at THAT query boundary; nothing here re-touches a `Decimal` at
 * all) — so, exactly like `ResourceGapContext`, there is NO `Decimal`
 * boundary to mind here either; every figure below is already a plain
 * `number`/`string`/`null` on the wire.
 *
 * Shaped as a thin **API-access context** — `fetchX(): Promise<...>` with no
 * cached state of its own — exactly like `ResourceGapContext`/
 * `TransferIntelligenceContext`/`ProjectIntelligenceContext`/
 * `OrganizationQueryContext` (see any of their headers for the full "own your
 * own async lifecycle, one provider, one mockable seam per view" rationale).
 * =============================================================================
 */

// --- Shared reference / projection shapes --------------------------------------

/** Restated, byte-for-byte, from `ResourceGapPoolRef`/`ResourcePlanningPoolRef` — see either backend header for the "small, intentional duplication" posture this mirrors. */
export interface ResourcePlanningPoolRef {
  id: string;
  code: string;
  name: string;
}

/** A deliberately narrow projection of `PoolResourceGap` — identity, ZIC scope, and the one signed figure (`utilizationCapacityGap`) every recommendation type below reasons over. See the backend `ResourcePlanningPoolSummary`'s header for why this projection is intentionally narrow rather than a restatement of the full demand/supply/gap tuple `PoolResourceGap` already carries (and that `GET /resource-gap/pools/:poolId` already exposes by `poolId`, for any caller who wants the full picture behind a recommendation). */
export interface ResourcePlanningPoolSummary {
  poolId: string;
  poolCode: string;
  poolName: string;
  zic: ResourcePlanningPoolRef | null;
  isSharedPool: boolean;
  utilizationCapacityGap: number;
}

// --- Workforce Pressure Analysis -------------------------------------------------

/** The four classifications the spec names verbatim — see the backend `classifyWorkforcePressure`'s header for the exact, documented thresholds (a four-tier refinement of the same signed `capacityGapRatio` `classifyResourceGapStatus` derives, read through a "how much planning attention does this pool demand" lens). */
export type WorkforcePressureLevel = 'LOW_PRESSURE' | 'MEDIUM_PRESSURE' | 'HIGH_PRESSURE' | 'CRITICAL_PRESSURE';

/** Closed pressure vocabulary, in the SAME fixed "most severe first" display order every status-census view in this UI uses (mirrors `RESOURCE_GAP_STATUSES`/`TRANSFER_AGING_BUCKETS`'s identical "declare the canonical order once, reuse it everywhere" posture). */
export const WORKFORCE_PRESSURE_LEVELS: readonly WorkforcePressureLevel[] = [
  'CRITICAL_PRESSURE',
  'HIGH_PRESSURE',
  'MEDIUM_PRESSURE',
  'LOW_PRESSURE',
];

/** One pool's workforce-pressure read — identity, the underlying Resource Gap status (cross-reference without a second fetch), the signed ratio driving the verdict (shown so a caller can audit *why*, the same "show your work" transparency `PoolResourceGap.gap` gives its own status), and the verdict itself. */
export interface WorkforcePressure {
  poolId: string;
  poolCode: string;
  poolName: string;
  zic: ResourcePlanningPoolRef | null;
  isSharedPool: boolean;
  resourceGapStatus: string;
  capacityGapRatio: number;
  pressure: WorkforcePressureLevel;
}

/** `GET /resource-planning/pressure` — every pool's workforce-pressure read, all four tiers present (a census surface — contrast `PlanningFocusRiskReport`/`BalancingOpportunitiesReport`, deliberately scoped to "the subset that needs attention"). */
export interface WorkforcePressureReport {
  pools: WorkforcePressure[];
}

// --- Planning-Focus Risk Analysis -------------------------------------------------

/** Three escalating risk tiers — deliberately no "no risk" band; `PlanningFocusRiskReport` is, by definition, scoped to "pools where planning-focus headcount is below demand" (the spec's own words — see the backend `PlanningFocusRiskLevel`'s header for the full "absence is the verdict" framing this restates). */
export type PlanningFocusRiskLevel = 'WATCH' | 'ELEVATED' | 'SEVERE';

/** One pool's planning-focus shortfall read — ONLY present for pools where `requiredPlanningFocusEmployees > availablePlanningFocusEmployees`. Carries the raw headcount figures plus the derived severity/classification pair the spec names verbatim. */
export interface PlanningFocusRisk {
  poolId: string;
  poolCode: string;
  poolName: string;
  zic: ResourcePlanningPoolRef | null;
  isSharedPool: boolean;
  requiredPlanningFocusEmployees: number;
  availablePlanningFocusEmployees: number;
  /** `requiredPlanningFocusEmployees - availablePlanningFocusEmployees` — always positive here, in headcount units (NOT capacity points). */
  planningFocusShortfall: number;
  /** `planningFocusShortfall / requiredPlanningFocusEmployees` — what fraction of this pool's planning-focus DEMAND its current planning-focus SUPPLY fails to cover. */
  shortageSeverity: number;
  riskClassification: PlanningFocusRiskLevel;
}

/** `GET /resource-planning/planning-focus-risk` — every pool currently short on planning-focus headcount, ranked most-severe-first. An escalation list — the SAME "subset that needs attention RIGHT NOW" shape `CriticalShortagesReport` establishes one engine over; an empty result here is equally good news. */
export interface PlanningFocusRiskReport {
  pools: PlanningFocusRisk[];
}

// --- Pool Balancing Opportunities ---------------------------------------------------

/** One CANDIDATE surplus→shortage pairing — explicitly a candidate to inform a planner's judgment, never a one-click-executable proposal (see `ResourcePlanningContext`'s header — "Only analysis and recommendations. No automated recommendations execution."). See the backend `identifyBalancingOpportunities`'s header for the exact, documented pairing rule ("every surplus paired with every shortage, ranked by potential — the honest 'full candidate set, you decide' read"). */
export interface BalancingOpportunity {
  sourcePool: ResourcePlanningPoolSummary;
  destinationPool: ResourcePlanningPoolSummary;
  /** `min(source's surplus capacity, |destination's shortage capacity|)`, in capacity points — "how many of the destination's missing capacity points could this specific source plausibly cover, bounded by what it actually has spare to give." */
  gapReductionPotential: number;
}

/** `GET /resource-planning/balancing-opportunities` — every candidate surplus→shortage pairing, ranked by `gapReductionPotential` descending (most-actionable-first — the same ordering `CriticalShortagesPage`'s severity-first sort establishes). An empty result means no pool is currently running a surplus while another runs a shortage. */
export interface BalancingOpportunitiesReport {
  opportunities: BalancingOpportunity[];
}

// --- Organization Planning Summary ---------------------------------------------------

/** `GET /resource-planning/summary` — the five named counts the spec lists verbatim, plus `pressureCounts`: a zero-filled census over the closed `WorkforcePressureLevel` vocabulary, restating `ResourceGapSummary.statusCounts`'s identical "closed vocabulary, `0` is a genuine count" posture one phase up (see the backend `ResourcePlanningSummary`'s header for the full rationale, including the documented `pressureCounts.CRITICAL_PRESSURE === totalCriticalPools` equivalence). The natural "front door" headline view for this entire phase. */
export interface ResourcePlanningSummary {
  totalShortagePools: number;
  totalSurplusPools: number;
  totalCriticalPools: number;
  totalPlanningFocusShortages: number;
  totalBalancingOpportunities: number;
  pressureCounts: Record<WorkforcePressureLevel, number>;
}

// =============================================================================

export interface ResourcePlanningContextValue {
  /** `GET /resource-planning/summary` — see `ResourcePlanningSummary`. */
  fetchResourcePlanningSummary: () => Promise<ResourcePlanningSummary>;
  /** `GET /resource-planning/pressure` — see `WorkforcePressureReport`. */
  fetchWorkforcePressure: () => Promise<WorkforcePressureReport>;
  /** `GET /resource-planning/planning-focus-risk` — see `PlanningFocusRiskReport`. */
  fetchPlanningFocusRisk: () => Promise<PlanningFocusRiskReport>;
  /** `GET /resource-planning/balancing-opportunities` — see `BalancingOpportunitiesReport`. */
  fetchBalancingOpportunities: () => Promise<BalancingOpportunitiesReport>;
}

const ResourcePlanningContext = createContext<ResourcePlanningContextValue | undefined>(undefined);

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

export function ResourcePlanningProvider({ children }: { children: ReactNode }) {
  const fetchResourcePlanningSummary = useCallback(
    () => apiFetch<ResourcePlanningSummary>('/resource-planning/summary'),
    [],
  );

  const fetchWorkforcePressure = useCallback(
    () => apiFetch<WorkforcePressureReport>('/resource-planning/pressure'),
    [],
  );

  const fetchPlanningFocusRisk = useCallback(
    () => apiFetch<PlanningFocusRiskReport>('/resource-planning/planning-focus-risk'),
    [],
  );

  const fetchBalancingOpportunities = useCallback(
    () => apiFetch<BalancingOpportunitiesReport>('/resource-planning/balancing-opportunities'),
    [],
  );

  const value = useMemo<ResourcePlanningContextValue>(
    () => ({
      fetchResourcePlanningSummary,
      fetchWorkforcePressure,
      fetchPlanningFocusRisk,
      fetchBalancingOpportunities,
    }),
    [fetchResourcePlanningSummary, fetchWorkforcePressure, fetchPlanningFocusRisk, fetchBalancingOpportunities],
  );

  return <ResourcePlanningContext.Provider value={value}>{children}</ResourcePlanningContext.Provider>;
}

/** Hook for consuming the Resource Planning API client anywhere within `<ResourcePlanningProvider>`. */
export function useResourcePlanning(): ResourcePlanningContextValue {
  const context = useContext(ResourcePlanningContext);
  if (!context) {
    throw new Error('useResourcePlanning() must be used within a <ResourcePlanningProvider>');
  }
  return context;
}
