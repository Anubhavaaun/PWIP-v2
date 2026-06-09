/**
 * GlobalSearch — response shapes
 * =============================================================================
 * Plain, serialization-ready interfaces for the Phase 6.1 cross-domain search
 * endpoint. One small `SearchResultItem` shape covers all five entity types —
 * deliberately NOT five different per-entity interfaces — because every
 * consumer (the frontend search panel) wants exactly the same three things
 * for any hit: something to show, something to sub-show, and somewhere to
 * navigate. Shaping at the boundary like this is the same "read-optimized,
 * pre-aggregated form" instinct `OrganizationQueryService`'s types file
 * documents — here the aggregation is "across entity types", not "across rows".
 * =============================================================================
 */

/** The five search domains named in the Phase 6.1 spec — also the grouping keys of the response. */
export type SearchEntityType = 'employee' | 'project' | 'transferRequest' | 'employeePool' | 'milestone';

export interface SearchResultItem {
  /** Entity primary key — lets the frontend build a stable React list key alongside `type`. */
  id: string;
  type: SearchEntityType;
  /** Primary label — e.g. an employee's name, a project's name, a transfer's request number. */
  title: string;
  /** Secondary line — e.g. an employee code, a project code, a transfer's status. Optional: not every record has one. */
  subtitle?: string;
  /**
   * Navigation hint for entities with no detail route of their own — currently
   * only `milestone` rows set this, to the parent project's id, so the
   * frontend can route a milestone hit to `/organization/projects/:id/intelligence`
   * (milestones are project-scoped; there is no standalone milestone page).
   */
  projectId?: string;
}

export interface GroupedSearchResults {
  employees: SearchResultItem[];
  projects: SearchResultItem[];
  transferRequests: SearchResultItem[];
  employeePools: SearchResultItem[];
  milestones: SearchResultItem[];
}
