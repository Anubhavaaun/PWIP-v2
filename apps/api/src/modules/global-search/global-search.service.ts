import { Injectable } from '@nestjs/common';
import { GlobalSearchRepository } from './global-search.repository';
import { GroupedSearchResults, SearchResultItem } from './global-search.types';

/** Per-category cap — the spec's "Limit results per category." Five categories × 8 keeps a single search response small and the dropdown scannable, mirroring the restraint `OrganizationQueryService` documents for its own read-optimized shapes. */
export const SEARCH_RESULT_LIMIT_PER_CATEGORY = 8;

/**
 * GlobalSearchService
 * =============================================================================
 * The Phase 6.1 cross-domain search orchestrator: takes a raw query term,
 * fans it out to the five `GlobalSearchRepository` lookups in parallel
 * (independent domains — no shared join, so `Promise.all` is the natural
 * shape, not a sequential chain), and maps each domain's rows into the
 * shared `SearchResultItem` shape the frontend renders identically five
 * times over.
 *
 * Blank/whitespace-only terms short-circuit to empty groups before touching
 * the repository — "no query" is not "match everything"; it is the same
 * "normal, expected empty state, not an error" the Organization Query layer's
 * own header documents for empty collections.
 * =============================================================================
 */
@Injectable()
export class GlobalSearchService {
  constructor(private readonly repository: GlobalSearchRepository) {}

  async search(rawTerm: string): Promise<GroupedSearchResults> {
    const term = rawTerm.trim();

    if (term === '') {
      return { employees: [], projects: [], transferRequests: [], employeePools: [], milestones: [] };
    }

    const [employees, projects, transferRequests, employeePools, milestones] = await Promise.all([
      this.repository.searchEmployees(term, SEARCH_RESULT_LIMIT_PER_CATEGORY),
      this.repository.searchProjects(term, SEARCH_RESULT_LIMIT_PER_CATEGORY),
      this.repository.searchTransferRequests(term, SEARCH_RESULT_LIMIT_PER_CATEGORY),
      this.repository.searchEmployeePools(term, SEARCH_RESULT_LIMIT_PER_CATEGORY),
      this.repository.searchMilestones(term, SEARCH_RESULT_LIMIT_PER_CATEGORY),
    ]);

    return {
      employees: employees.map(
        (employee): SearchResultItem => ({
          id: employee.id,
          type: 'employee',
          title: employee.name,
          subtitle: employee.employeeCode,
        }),
      ),
      projects: projects.map(
        (project): SearchResultItem => ({
          id: project.id,
          type: 'project',
          title: project.name,
          subtitle: project.code,
        }),
      ),
      transferRequests: transferRequests.map(
        (transferRequest): SearchResultItem => ({
          id: transferRequest.id,
          type: 'transferRequest',
          title: transferRequest.requestNumber,
          subtitle: transferRequest.status,
        }),
      ),
      employeePools: employeePools.map(
        (pool): SearchResultItem => ({
          id: pool.id,
          type: 'employeePool',
          title: pool.name,
          subtitle: pool.code,
        }),
      ),
      milestones: milestones.map(
        (milestone): SearchResultItem => ({
          id: milestone.id,
          type: 'milestone',
          title: milestone.title,
          subtitle: milestone.status,
          // Milestones have no standalone detail page — `projectId` rides along
          // as the navigation target (see `global-search.types.ts`'s header).
          projectId: milestone.projectId,
        }),
      ),
    };
  }
}
