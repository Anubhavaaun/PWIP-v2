/**
 * Organization Query Layer — response shapes
 * =============================================================================
 * Plain, serialization-ready interfaces for the five Phase 1.3 read APIs.
 * These are deliberately NOT Prisma model types passed straight through:
 * the whole point of a "query layer that will become the data source for
 * dashboards, workforce planning, gap analysis, transfer recommendations,
 * and executive reporting" (the spec's own words) is to shape data into the
 * read-optimized, pre-aggregated form those consumers actually want — not to
 * make them re-derive it from raw rows on every read. `Decimal` fields are
 * normalized to `number` here for the same reason `CreateProjectDto` accepts
 * a plain `number` for `projectValue` (see its header comment): the boundary
 * conversion belongs at the edge, once, not in every consumer.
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
  /**
   * `EmployeePool.zicId` is nullable BY DESIGN — `null` means "shared,
   * organization-wide pool" (see the model's header comment in
   * `organizational-backbone.prisma`). A shared pool therefore has no place
   * in the `SBG → ZIC → Pool` hierarchy the spec asks this query to return —
   * forcing one into a ZIC's branch would misrepresent it as locally owned.
   * Surfacing them in their own top-level array keeps the hierarchy honest
   * about what it actually models, while still making every pool — and every
   * employee — reachable from this single response (no silent omissions).
   */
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
  /** `null` for shared pools — see `isSharedPool`/the model's nullable-`zicId` design. */
  zic: OrgRefSummary | null;
  totalEmployees: number;
  activeEmployees: number;
  /** Active employees holding at least one currently-active (non-terminal) allocation. */
  allocatedEmployees: number;
  /** `activeEmployees - allocatedEmployees` — active employees with zero current allocations; a clean partition of `activeEmployees` (see `OrganizationQueryService.computePoolCapacitySummary`'s comment for why that partition is the right read). */
  availableEmployees: number;
  /** Mean, across active employees, of each one's summed active-allocation percentage (0% counted for unallocated employees) — see `OrganizationQueryService.averageUtilizationPercent` for the shared definition this query and `UtilizationSummary` both use. */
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
  /** Count of DISTINCT employees holding at least one currently-active allocation on this project. */
  totalAssignedEmployees: number;
  /** Count of currently-active (non-terminal-status) allocation rows on this project — may exceed `totalAssignedEmployees` when one employee holds more than one concurrent allocation to the same project (e.g. PRIMARY + SECONDARY). */
  activeAllocations: number;
  /** Sum of `allocationPercent` across every active allocation on this project. */
  totalAllocationPercent: number;
  /** `totalAllocationPercent / activeAllocations` — the mean size of an individual allocation row on this project. */
  averageAllocationPercent: number;
  /** `totalAllocationPercent / totalAssignedEmployees` — what fraction of its assigned people's FULL (100%-each) capacity this project is currently consuming. Distinct from `averageAllocationPercent`: the two coincide only when every assigned employee holds exactly one allocation to this project; they diverge — and this is the more meaningful "how much of these people does this project actually have" figure — the moment someone holds more than one. See `OrganizationQueryService.computeProjectStaffingSummary`'s comment for the worked explanation. */
  allocationUtilizationPercent: number;
}

// --- Query 4: Employee Allocation Summary ------------------------------------

export interface EmployeeAllocationSummary {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  grade: OrgRefSummary | null;
  pool: OrgRefSummary | null;
  /** Count of DISTINCT projects this employee holds at least one currently-active allocation against. */
  activeProjects: number;
  /** Sum of `allocationPercent` across this employee's currently-active allocations — may exceed 100 (that is precisely what `overallocated` flags). */
  totalAllocationPercent: number;
  /**
   * For an individual employee, "how much of my capacity is committed" and
   * "how utilized am I" are the SAME question — unlike a pool or a project,
   * there is no separate denominator to normalize against (a person's full
   * capacity *is* 100%, by the same convention `allocationPercent` itself
   * uses). So `utilizationPercent` mirrors `totalAllocationPercent` exactly.
   * They are reported as two distinctly-named fields because the spec lists
   * them as two distinct concerns its downstream dashboards will read under
   * two different lenses ("what's assigned" vs. "how utilized") — collapsing
   * them into one field would force every consumer to know they're
   * synonymous here (and *not* synonymous on `PoolCapacitySummary`/
   * `ProjectStaffingSummary`, where the denominators genuinely differ).
   */
  utilizationPercent: number;
  /** `totalAllocationPercent > 100` — the spec's rule, verbatim. */
  overallocated: boolean;
}

// --- Query 5: Utilization Summary ---------------------------------------------

export type UtilizationAggregationLevel = 'ORGANIZATION' | 'SBG' | 'ZIC' | 'EMPLOYEE_POOL';

export interface UtilizationAggregate {
  level: UtilizationAggregationLevel;
  /** `null` only for the single `ORGANIZATION`-level row — every other level is identified by a real record. */
  id: string | null;
  code: string | null;
  name: string;
  /** Active employees in scope at this level — see `OrganizationQueryService.aggregateUtilization`'s comment for why "active" is the right basis (mirrors `PoolCapacitySummary`). */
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
