import { createContext, ReactNode, useCallback, useContext, useMemo } from 'react';

/**
 * OrganizationQueryContext
 * =============================================================================
 * Type-safe frontend client for the Phase 1.3 "Organization Query Layer" —
 * the five read-optimized aggregation endpoints under `/api/organization-query/*`
 * that this Phase 1.4 UI is built entirely on top of:
 *
 *   GET /organization-query/tree                — Query 1: hierarchy
 *   GET /organization-query/pool-capacity        — Query 2: pool capacity
 *   GET /organization-query/project-staffing     — Query 3: project staffing
 *   GET /organization-query/employee-allocation  — Query 4: employee allocation
 *   GET /organization-query/utilization          — Query 5: utilization roll-ups
 *
 * Every interface below is a deliberate, field-for-field mirror of its
 * backend counterpart in `apps/api/.../organization-query/organization-query.types.ts`
 * — *not* re-derived or guessed at. Numbers arrive as plain `number` (the API
 * converts `Prisma.Decimal` at its own boundary; see that file's header for
 * why), so no client-side Decimal handling is needed here at all.
 *
 * Shaped as a thin **API-access context** — `fetchX(): Promise<...>` functions
 * with no cached state of their own — exactly like `AuditContext` (see its
 * header for the full rationale): each page wants its *own* `(loading, error,
 * data)` lifecycle scoped to whichever query it renders (mirroring
 * `AuditTimeline`'s "own your own async state" convention), not a shared
 * global cache with five slightly-different invalidation stories. One
 * provider, five mockable seams, zero assumptions about *when* or *how often*
 * any one of them gets called.
 * =============================================================================
 */

// --- Query 1: Organization Tree ---------------------------------------------

export interface OrgTreeEmployee {
  id: string;
  employeeCode: string;
  name: string;
  isActive: boolean;
}

export interface OrgTreeEmployeePool {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  employees: OrgTreeEmployee[];
}

export interface OrgTreeZic {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  employeePools: OrgTreeEmployeePool[];
}

export interface OrgTreeSbg {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  zics: OrgTreeZic[];
}

export interface OrganizationTree {
  sbgs: OrgTreeSbg[];
  sharedEmployeePools: OrgTreeEmployeePool[];
}

// --- Query 2: Pool Capacity Summary ------------------------------------------

export interface OrgRefSummary {
  id: string;
  code: string;
  name: string;
}

export interface PoolCapacitySummary {
  poolId: string;
  poolCode: string;
  poolName: string;
  zic: OrgRefSummary | null;
  totalEmployees: number;
  activeEmployees: number;
  allocatedEmployees: number;
  availableEmployees: number;
  averageUtilizationPercent: number;
  isSharedPool: boolean;
}

// --- Query 3: Project Staffing Summary ---------------------------------------

export interface ProjectStaffingSummary {
  projectId: string;
  projectCode: string;
  projectName: string;
  projectValue: number;
  status: string;
  totalAssignedEmployees: number;
  activeAllocations: number;
  totalAllocationPercent: number;
  averageAllocationPercent: number;
  allocationUtilizationPercent: number;
}

// --- Query 4: Employee Allocation Summary ------------------------------------

export interface EmployeeAllocationSummary {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  grade: OrgRefSummary | null;
  pool: OrgRefSummary | null;
  activeProjects: number;
  totalAllocationPercent: number;
  utilizationPercent: number;
  overallocated: boolean;
}

// --- Query 5: Utilization Summary ---------------------------------------------

export type UtilizationAggregationLevel = 'ORGANIZATION' | 'SBG' | 'ZIC' | 'EMPLOYEE_POOL';

export interface UtilizationAggregate {
  level: UtilizationAggregationLevel;
  id: string | null;
  code: string | null;
  name: string;
  employeeCount: number;
  allocatedCount: number;
  availableCount: number;
  utilizationPercent: number;
}

export interface UtilizationSummary {
  organization: UtilizationAggregate;
  sbgs: UtilizationAggregate[];
  zics: UtilizationAggregate[];
  employeePools: UtilizationAggregate[];
}

// =============================================================================

export interface OrganizationQueryContextValue {
  /** `GET /organization-query/tree` — see `OrganizationTree`. */
  fetchOrganizationTree: () => Promise<OrganizationTree>;
  /** `GET /organization-query/pool-capacity` — unwraps the `{ pools }` envelope into a plain array. */
  fetchPoolCapacity: () => Promise<PoolCapacitySummary[]>;
  /** `GET /organization-query/project-staffing` — unwraps the `{ projects }` envelope. */
  fetchProjectStaffing: () => Promise<ProjectStaffingSummary[]>;
  /** `GET /organization-query/employee-allocation` — unwraps the `{ employees }` envelope. */
  fetchEmployeeAllocation: () => Promise<EmployeeAllocationSummary[]>;
  /** `GET /organization-query/utilization` — see `UtilizationSummary`. */
  fetchUtilizationSummary: () => Promise<UtilizationSummary>;
}

const OrganizationQueryContext = createContext<OrganizationQueryContextValue | undefined>(undefined);

const STORAGE_KEY = 'pwip.auth.accessToken';

/**
 * Thin fetch wrapper attaching the bearer token and parsing JSON —
 * deliberately duplicated from the sibling contexts' `apiFetch` rather than
 * imported or extracted to a shared module. See `FeatureFlagContext`'s header
 * comment for the full rationale behind this small, intentional duplication
 * convention (mirrored verbatim by `AuditContext`) — it applies identically
 * here: a couple of lines kept independent are cheaper to maintain than a
 * shared cross-context helper module would be to design well, and it leaves
 * each context free to evolve its own fetch behaviour independently.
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

export function OrganizationQueryProvider({ children }: { children: ReactNode }) {
  const fetchOrganizationTree = useCallback(
    () => apiFetch<OrganizationTree>('/organization-query/tree'),
    [],
  );

  const fetchPoolCapacity = useCallback(async () => {
    const { pools } = await apiFetch<{ pools: PoolCapacitySummary[] }>('/organization-query/pool-capacity');
    return pools;
  }, []);

  const fetchProjectStaffing = useCallback(async () => {
    const { projects } = await apiFetch<{ projects: ProjectStaffingSummary[] }>('/organization-query/project-staffing');
    return projects;
  }, []);

  const fetchEmployeeAllocation = useCallback(async () => {
    const { employees } = await apiFetch<{ employees: EmployeeAllocationSummary[] }>('/organization-query/employee-allocation');
    return employees;
  }, []);

  const fetchUtilizationSummary = useCallback(
    () => apiFetch<UtilizationSummary>('/organization-query/utilization'),
    [],
  );

  const value = useMemo<OrganizationQueryContextValue>(
    () => ({
      fetchOrganizationTree,
      fetchPoolCapacity,
      fetchProjectStaffing,
      fetchEmployeeAllocation,
      fetchUtilizationSummary,
    }),
    [fetchOrganizationTree, fetchPoolCapacity, fetchProjectStaffing, fetchEmployeeAllocation, fetchUtilizationSummary],
  );

  return <OrganizationQueryContext.Provider value={value}>{children}</OrganizationQueryContext.Provider>;
}

/** Hook for consuming the Organization Query API client anywhere within `<OrganizationQueryProvider>`. */
export function useOrganizationQuery(): OrganizationQueryContextValue {
  const context = useContext(OrganizationQueryContext);
  if (!context) {
    throw new Error('useOrganizationQuery() must be used within an <OrganizationQueryProvider>');
  }
  return context;
}
