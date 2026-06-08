import { createContext, ReactNode, useCallback, useContext, useMemo } from 'react';

/**
 * ProjectIntelligenceContext
 * =============================================================================
 * Type-safe frontend client for the Phase 2.5 "Project Intelligence" read
 * layer — the single composed-aggregate endpoint this UI is built entirely on:
 *
 *   GET /organization/projects/:projectId/intelligence-summary
 *
 * Every interface below is a deliberate, field-for-field mirror of its
 * backend counterpart — `ProjectIntelligenceSummary` in
 * `apps/api/.../project-intelligence-query/project-intelligence-query.service.ts`
 * — right down to *why* each field is shaped the way it is (see that file's
 * header for the full "reuse, do not duplicate" design this mirrors).
 *
 * === The one conversion this boundary DOES make: `Prisma.Decimal` → `string` ===
 * Unlike `OrganizationQueryContext` (whose backend layer converts every
 * `Prisma.Decimal` to a plain `number` at ITS boundary, via `toNumber`), the
 * four services `ProjectIntelligenceQueryService` composes return their
 * records WITH `Prisma.Decimal` fields intact — exactly as
 * `ProjectFinancialController`/`CalculatedMetricsController` already expose
 * them today (see that service's header: "no bespoke conversion layer,
 * because there is no bespoke data here to convert"). Nest's JSON
 * serialization calls `Decimal.toJSON()` on the way out, which yields a
 * decimal-formatted `string` — so every monetary/score figure below is typed
 * `string`, not `number`, and this page formats/parses them itself
 * (`Number(...)`/`toFixed`) exactly the way a currency-precision figure
 * should be handled at a display boundary. `variancePercent` is the one
 * exception — `ProjectFinancialService.withVariance` ALREADY reduces it to a
 * plain rounded `number` (a ratio, not a stored monetary amount; see that
 * method's header), so it arrives, and is typed, as one.
 *
 * Shaped as a thin **API-access context** — `fetchX(): Promise<...>` with no
 * cached state of its own — exactly like `OrganizationQueryContext` (see its
 * header for the full "own your own async lifecycle, one provider, one
 * mockable seam" rationale this mirrors verbatim).
 * =============================================================================
 */

export interface IntelligenceProject {
  id: string;
  code: string;
  name: string;
  description: string | null;
  projectValue: string;
  status: string;
  isActive: boolean;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  actualEndDate: string | null;
  zicId: string;
  createdAt: string;
  updatedAt: string;
}

export interface IntelligenceFinancial {
  id: string;
  projectId: string;
  budgetedCost: string;
  actualCost: string | null;
  contractValue: string | null;
  currency: string;
  status: string;
  varianceNotes: string | null;
  isActive: boolean;
  /** `Prisma.Decimal` serialized to string — `null` exactly when `actualCost` is `null` ("nothing incurred yet ⇒ nothing to compare"; see `withVariance`'s header). */
  variance: string | null;
  /** Already a plain rounded `number` — see this file's header. */
  variancePercent: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface IntelligenceMilestone {
  id: string;
  projectId: string;
  sequence: number;
  title: string;
  description: string | null;
  plannedDate: string;
  actualDate: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface IntelligenceLifecycleTransition {
  id: string;
  projectId: string;
  fromStatus: string;
  toStatus: string;
  actorUserId: string;
  actorUsername: string;
  reason: string | null;
  transitionedAt: string;
}

export interface IntelligenceScheduleMetric {
  id: string;
  projectId: string;
  totalMilestones: number;
  totalDelayedDays: number;
  totalOverdueDays: number;
  /** `Prisma.Decimal | null` serialized to `string | null` — `null` exactly when `totalMilestones === 0` (see `computeScheduleStress`'s header). */
  scheduleStressScore: string | null;
  classification: string | null;
  calculatedAt: string;
  calculatedByUserId: string;
}

export interface ProjectIntelligenceSummary {
  project: IntelligenceProject;
  financial: IntelligenceFinancial | null;
  milestones: IntelligenceMilestone[];
  lifecycleHistory: IntelligenceLifecycleTransition[];
  scheduleMetric: IntelligenceScheduleMetric | null;
}

// =============================================================================

export interface ProjectIntelligenceContextValue {
  /** `GET /organization/projects/:projectId/intelligence-summary` — see `ProjectIntelligenceSummary`. */
  fetchProjectIntelligence: (projectId: string) => Promise<ProjectIntelligenceSummary>;
}

const ProjectIntelligenceContext = createContext<ProjectIntelligenceContextValue | undefined>(undefined);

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

export function ProjectIntelligenceProvider({ children }: { children: ReactNode }) {
  const fetchProjectIntelligence = useCallback(
    (projectId: string) =>
      apiFetch<ProjectIntelligenceSummary>(`/organization/projects/${encodeURIComponent(projectId)}/intelligence-summary`),
    [],
  );

  const value = useMemo<ProjectIntelligenceContextValue>(
    () => ({ fetchProjectIntelligence }),
    [fetchProjectIntelligence],
  );

  return <ProjectIntelligenceContext.Provider value={value}>{children}</ProjectIntelligenceContext.Provider>;
}

/** Hook for consuming the Project Intelligence API client anywhere within `<ProjectIntelligenceProvider>`. */
export function useProjectIntelligence(): ProjectIntelligenceContextValue {
  const context = useContext(ProjectIntelligenceContext);
  if (!context) {
    throw new Error('useProjectIntelligence() must be used within a <ProjectIntelligenceProvider>');
  }
  return context;
}
