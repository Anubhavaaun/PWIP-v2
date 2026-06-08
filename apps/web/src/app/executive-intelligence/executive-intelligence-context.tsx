import { createContext, ReactNode, useCallback, useContext, useMemo } from 'react';

/**
 * ExecutiveIntelligenceContext
 * =============================================================================
 * Type-safe frontend client for the Phase 5.1 "Executive Intelligence &
 * Reporting Foundation" read layer — the four endpoints under
 * `/api/executive-intelligence/*` this UI is built entirely on top of:
 *
 *   GET /executive-intelligence/summary
 *   GET /executive-intelligence/alerts
 *   GET /executive-intelligence/organization-health
 *   GET /executive-intelligence/planning-outlook
 *
 * Every interface below is a deliberate, field-for-field mirror of its
 * backend counterpart in
 * `apps/api/.../executive-intelligence/executive-intelligence.types.ts` —
 * right down to *why* each field is shaped the way it is (see that file's
 * header for the full "every shape here is a verbatim carry-through or a
 * documented selection from a sibling engine's already-computed response;
 * this layer composes, it does not derive" rationale this mirrors verbatim).
 *
 * === Boundary conversions this context performs ===
 * `ExecutiveIntelligenceService` returns plain `number`/`string`/`null`
 * figures for everything it surfaces — it composes ENTIRELY over four sibling
 * services' own already-normalized outputs (every `Prisma.Decimal` was
 * normalized to `number` at THEIR query boundaries; nothing here re-touches a
 * `Decimal` at all) — so, exactly like `ResourcePlanningContext`, there is NO
 * `Decimal` boundary to mind here either; every figure below is already a
 * plain `number`/`string`/`null` on the wire.
 *
 * Shaped as a thin **API-access context** — `fetchX(): Promise<...>` with no
 * cached state of its own — exactly like `ResourcePlanningContext`/
 * `ResourceGapContext`/`TransferIntelligenceContext`/
 * `OrganizationQueryContext` (see any of their headers for the full "own your
 * own async lifecycle, one provider, one mockable seam per view" rationale).
 * =============================================================================
 */

// --- Executive Summary ----------------------------------------------------------

/** Restated, byte-for-byte, from the backend `ExecutiveOrganizationSnapshot` — the organization-wide headline slice of `UtilizationSummary.organization` plus `totalPools` carried from the Resource Gap engine (see that interface's backend header for why). */
export interface ExecutiveOrganizationSnapshot {
  totalEmployees: number;
  totalPools: number;
  utilizationPercent: number;
}

/** Restated, byte-for-byte, from the backend `ExecutiveTransferSnapshot` — the headline slice of `TransferIntelligenceSummary`: volume and outcome, `null` carried through verbatim under the identical "no decided request yet"/"no approved request yet" conditions. */
export interface ExecutiveTransferSnapshot {
  totalRequests: number;
  activeRequests: number;
  approvalRate: number | null;
  averageApprovalTimeDays: number | null;
}

/** The closed, four-tier `ResourceGapStatus` vocabulary — restated, byte-for-byte, from `ResourceGapContext`'s own identical declaration (see that context's header for the "small, intentional duplication across siblings" posture this mirrors verbatim, generalized here to a third consuming context). */
export type ResourceGapStatus = 'BALANCED' | 'SHORTAGE' | 'SURPLUS' | 'CRITICAL_SHORTAGE';

/** Restated, byte-for-byte, from the backend `ExecutiveResourceGapSnapshot` — the organization-wide verdict plus the closed four-tier census, carried verbatim from `ResourceGapSummary`. */
export interface ExecutiveResourceGapSnapshot {
  organizationStatus: ResourceGapStatus;
  statusCounts: Record<ResourceGapStatus, number>;
}

/** Restated, byte-for-byte, from the backend `ExecutivePlanningSnapshot` — all five of `ResourcePlanningSummary`'s named counts, carried through verbatim. */
export interface ExecutivePlanningSnapshot {
  totalShortagePools: number;
  totalSurplusPools: number;
  totalCriticalPools: number;
  totalPlanningFocusShortages: number;
  totalBalancingOpportunities: number;
}

/** `GET /executive-intelligence/summary` — one organization-wide headline figure set per composed domain, side by side. The front-door read for this entire phase — see the backend `ExecutiveSummary`'s header for the full "composing existing summaries, not deriving a new one" rationale. */
export interface ExecutiveSummary {
  organization: ExecutiveOrganizationSnapshot;
  transfers: ExecutiveTransferSnapshot;
  resourceGap: ExecutiveResourceGapSnapshot;
  planning: ExecutivePlanningSnapshot;
}

// --- Executive Alerts -------------------------------------------------------------

/** The closed vocabulary of domains an alert can originate from — each one a DIRECT carry-through of a classification an underlying engine has already computed and named; see the backend `ExecutiveIntelligenceService`'s "Why these four alert rules, and no others" for the full membership rationale (never a new threshold invented at this layer). */
export type ExecutiveAlertDomain = 'RESOURCE_GAP' | 'WORKFORCE_PRESSURE' | 'PLANNING_FOCUS_RISK';

/** The closed two-tier severity vocabulary every alert carries — deliberately narrower than any single source engine's own finer-grained tiers, collapsing each down to "needs attention now" vs. "be aware" — the act of translating raw metrics into executive signal the spec names as this phase's whole purpose. */
export type ExecutiveAlertSeverity = 'WARNING' | 'CRITICAL';

/** One cross-domain alert — a single pool's single already-computed classification, re-expressed as an executive-facing escalation entry. `title`/`description` are short, fixed-template strings drawn from a closed, enumerable set on the backend — never freely generated. */
export interface ExecutiveAlert {
  domain: ExecutiveAlertDomain;
  severity: ExecutiveAlertSeverity;
  title: string;
  description: string;
  poolId: string;
  poolCode: string;
  poolName: string;
}

/** `GET /executive-intelligence/alerts` — every currently-open cross-domain alert, `CRITICAL` first, plus the zero-filled `{CRITICAL, WARNING}` census so a summary card can render counts without re-tallying `alerts` itself. */
export interface ExecutiveAlertsReport {
  alerts: ExecutiveAlert[];
  totalCritical: number;
  totalWarning: number;
}

// --- Organization Health Snapshot --------------------------------------------------

/** The four classifications the Resource Planning spec names verbatim — restated, byte-for-byte, from `ResourcePlanningContext`'s own identical declaration (see that context's header for the "small, intentional duplication across siblings" posture; the canonical display order lives in `WORKFORCE_PRESSURE_LEVELS` there and is reused here via the shared `@pwip/command-components` tone helper, not redeclared). */
export type WorkforcePressureLevel = 'LOW_PRESSURE' | 'MEDIUM_PRESSURE' | 'HIGH_PRESSURE' | 'CRITICAL_PRESSURE';

/** One pool's cross-domain rollup row — a JOIN, not a new figure: utilization, resource-gap status, and workforce pressure, side by side, by `poolId`. See the backend `OrganizationHealthPool`'s header for the full "the genuinely new thing this layer produces is the JOIN, not a figure" rationale. */
export interface OrganizationHealthPool {
  poolId: string;
  poolCode: string;
  poolName: string;
  isSharedPool: boolean;
  utilizationPercent: number;
  resourceGapStatus: ResourceGapStatus;
  pressure: WorkforcePressureLevel;
}

/** `GET /executive-intelligence/organization-health` — every pool's cross-domain rollup row, plus the SAME organization-wide utilization headline `ExecutiveOrganizationSnapshot` carries (so this view is independently meaningful without a prior `/summary` fetch). */
export interface OrganizationHealthSnapshot {
  organization: ExecutiveOrganizationSnapshot;
  pools: OrganizationHealthPool[];
}

// --- Executive Planning Outlook -----------------------------------------------------

/** One pool ranked into the "needs attention soonest" view — a narrow carry of `WorkforcePressure`'s own per-pool fields (see the backend `PlanningOutlookPressureEntry`'s header for why only these two explanatory fields, not the full cross-reference detail `WorkforcePressurePage` already provides). */
export interface PlanningOutlookPressureEntry {
  poolId: string;
  poolCode: string;
  poolName: string;
  pressure: WorkforcePressureLevel;
  capacityGapRatio: number;
}

/** One candidate pairing surfaced for the executive outlook — bare pool identity plus `gapReductionPotential`, narrowed from `BalancingOpportunity`'s full `ResourcePlanningPoolSummary` shape (see the backend `PlanningOutlookOpportunityEntry`'s header for why an executive outlook names the movement without restating detail a click away on `BalancingOpportunitiesPage` already covers). */
export interface PlanningOutlookOpportunityEntry {
  sourcePoolId: string;
  sourcePoolName: string;
  destinationPoolId: string;
  destinationPoolName: string;
  gapReductionPotential: number;
}

/** `GET /executive-intelligence/planning-outlook` — the five `ResourcePlanningSummary` headline counts (verbatim, so this view stays self-sufficient) plus a BOUNDED, ranked cut of the highest-pressure pools and most-promising balancing pairings — "what needs my attention soonest, and what's the most promising fix already identified." See the backend `PlanningOutlook`'s header for the full "no silent caps — the bound is stated, not hidden" framing; `EXECUTIVE_OUTLOOK_LIMIT` (currently `5`) is the only new constant this entire phase introduces, and it is a presentation bound, not a business-rule threshold. */
export interface PlanningOutlook {
  totalShortagePools: number;
  totalSurplusPools: number;
  totalCriticalPools: number;
  totalPlanningFocusShortages: number;
  totalBalancingOpportunities: number;
  topPressurePools: PlanningOutlookPressureEntry[];
  topOpportunities: PlanningOutlookOpportunityEntry[];
}

// =============================================================================

export interface ExecutiveIntelligenceContextValue {
  /** `GET /executive-intelligence/summary` — see `ExecutiveSummary`. */
  fetchExecutiveSummary: () => Promise<ExecutiveSummary>;
  /** `GET /executive-intelligence/alerts` — see `ExecutiveAlertsReport`. */
  fetchExecutiveAlerts: () => Promise<ExecutiveAlertsReport>;
  /** `GET /executive-intelligence/organization-health` — see `OrganizationHealthSnapshot`. */
  fetchOrganizationHealth: () => Promise<OrganizationHealthSnapshot>;
  /** `GET /executive-intelligence/planning-outlook` — see `PlanningOutlook`. */
  fetchPlanningOutlook: () => Promise<PlanningOutlook>;
}

const ExecutiveIntelligenceContext = createContext<ExecutiveIntelligenceContextValue | undefined>(undefined);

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

export function ExecutiveIntelligenceProvider({ children }: { children: ReactNode }) {
  const fetchExecutiveSummary = useCallback(() => apiFetch<ExecutiveSummary>('/executive-intelligence/summary'), []);

  const fetchExecutiveAlerts = useCallback(() => apiFetch<ExecutiveAlertsReport>('/executive-intelligence/alerts'), []);

  const fetchOrganizationHealth = useCallback(
    () => apiFetch<OrganizationHealthSnapshot>('/executive-intelligence/organization-health'),
    [],
  );

  const fetchPlanningOutlook = useCallback(() => apiFetch<PlanningOutlook>('/executive-intelligence/planning-outlook'), []);

  const value = useMemo<ExecutiveIntelligenceContextValue>(
    () => ({
      fetchExecutiveSummary,
      fetchExecutiveAlerts,
      fetchOrganizationHealth,
      fetchPlanningOutlook,
    }),
    [fetchExecutiveSummary, fetchExecutiveAlerts, fetchOrganizationHealth, fetchPlanningOutlook],
  );

  return <ExecutiveIntelligenceContext.Provider value={value}>{children}</ExecutiveIntelligenceContext.Provider>;
}

/** Hook for consuming the Executive Intelligence API client anywhere within `<ExecutiveIntelligenceProvider>`. */
export function useExecutiveIntelligence(): ExecutiveIntelligenceContextValue {
  const context = useContext(ExecutiveIntelligenceContext);
  if (!context) {
    throw new Error('useExecutiveIntelligence() must be used within a <ExecutiveIntelligenceProvider>');
  }
  return context;
}
