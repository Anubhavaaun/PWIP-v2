import { Test } from '@nestjs/testing';
import { GlobalSearchRepository } from './global-search.repository';
import { GlobalSearchService, SEARCH_RESULT_LIMIT_PER_CATEGORY } from './global-search.service';

/**
 * GlobalSearchService — unit tests
 * =============================================================================
 * Mirrors the Phase 1.2 service-spec convention: mock the repository
 * entirely via `jest.fn()`, test pure service logic — grouping, mapping,
 * blank-term short-circuit, per-category limit forwarding.
 * =============================================================================
 */
describe('GlobalSearchService', () => {
  let service: GlobalSearchService;
  let repository: {
    searchEmployees: jest.Mock;
    searchProjects: jest.Mock;
    searchTransferRequests: jest.Mock;
    searchEmployeePools: jest.Mock;
    searchMilestones: jest.Mock;
  };

  beforeEach(async () => {
    repository = {
      searchEmployees: jest.fn().mockResolvedValue([]),
      searchProjects: jest.fn().mockResolvedValue([]),
      searchTransferRequests: jest.fn().mockResolvedValue([]),
      searchEmployeePools: jest.fn().mockResolvedValue([]),
      searchMilestones: jest.fn().mockResolvedValue([]),
    };

    const module = await Test.createTestingModule({
      providers: [GlobalSearchService, { provide: GlobalSearchRepository, useValue: repository }],
    }).compile();

    service = module.get(GlobalSearchService);
  });

  // --- blank/whitespace term ---

  it('returns all-empty groups for a blank term without calling the repository', async () => {
    const result = await service.search('');
    expect(result).toEqual({
      employees: [],
      projects: [],
      transferRequests: [],
      employeePools: [],
      milestones: [],
    });
    expect(repository.searchEmployees).not.toHaveBeenCalled();
  });

  it('returns all-empty groups for a whitespace-only term', async () => {
    const result = await service.search('   ');
    expect(result.employees).toHaveLength(0);
    expect(repository.searchProjects).not.toHaveBeenCalled();
  });

  // --- result grouping and mapping ---

  it('maps employee rows into SearchResultItems with type employee', async () => {
    repository.searchEmployees.mockResolvedValue([{ id: 'emp-1', name: 'Asha Verma', employeeCode: 'EMP-1001' }]);

    const result = await service.search('asha');

    expect(result.employees).toEqual([
      { id: 'emp-1', type: 'employee', title: 'Asha Verma', subtitle: 'EMP-1001' },
    ]);
  });

  it('maps project rows with type project', async () => {
    repository.searchProjects.mockResolvedValue([{ id: 'proj-1', name: 'Atlas', code: 'PROJ-001' }]);

    const result = await service.search('atlas');

    expect(result.projects).toEqual([{ id: 'proj-1', type: 'project', title: 'Atlas', subtitle: 'PROJ-001' }]);
  });

  it('maps transfer request rows with status as subtitle', async () => {
    repository.searchTransferRequests.mockResolvedValue([{ id: 'tr-1', requestNumber: 'TR-2026-001', status: 'PENDING' }]);

    const result = await service.search('2026');

    expect(result.transferRequests).toEqual([
      { id: 'tr-1', type: 'transferRequest', title: 'TR-2026-001', subtitle: 'PENDING' },
    ]);
  });

  it('maps employee pool rows with type employeePool', async () => {
    repository.searchEmployeePools.mockResolvedValue([{ id: 'pool-1', name: 'Engineering Pool', code: 'POOL-ENGG' }]);

    const result = await service.search('engg');

    expect(result.employeePools).toEqual([
      { id: 'pool-1', type: 'employeePool', title: 'Engineering Pool', subtitle: 'POOL-ENGG' },
    ]);
  });

  it('maps milestone rows with projectId included for navigation', async () => {
    repository.searchMilestones.mockResolvedValue([
      { id: 'ms-1', title: 'Design Freeze', status: 'COMPLETED', projectId: 'proj-1' },
    ]);

    const result = await service.search('design');

    expect(result.milestones).toEqual([
      { id: 'ms-1', type: 'milestone', title: 'Design Freeze', subtitle: 'COMPLETED', projectId: 'proj-1' },
    ]);
  });

  // --- per-category limit forwarding ---

  it('forwards SEARCH_RESULT_LIMIT_PER_CATEGORY as `limit` to every repository method', async () => {
    await service.search('test');

    expect(repository.searchEmployees).toHaveBeenCalledWith('test', SEARCH_RESULT_LIMIT_PER_CATEGORY);
    expect(repository.searchProjects).toHaveBeenCalledWith('test', SEARCH_RESULT_LIMIT_PER_CATEGORY);
    expect(repository.searchTransferRequests).toHaveBeenCalledWith('test', SEARCH_RESULT_LIMIT_PER_CATEGORY);
    expect(repository.searchEmployeePools).toHaveBeenCalledWith('test', SEARCH_RESULT_LIMIT_PER_CATEGORY);
    expect(repository.searchMilestones).toHaveBeenCalledWith('test', SEARCH_RESULT_LIMIT_PER_CATEGORY);
  });

  // --- empty-state ---

  it('returns empty arrays per group when no repository hits match', async () => {
    const result = await service.search('xyznoexist');

    expect(result.employees).toHaveLength(0);
    expect(result.projects).toHaveLength(0);
    expect(result.transferRequests).toHaveLength(0);
    expect(result.employeePools).toHaveLength(0);
    expect(result.milestones).toHaveLength(0);
  });

  // --- term trimming ---

  it('trims leading/trailing whitespace before forwarding to the repository', async () => {
    await service.search('  atlas  ');

    expect(repository.searchEmployees).toHaveBeenCalledWith('atlas', SEARCH_RESULT_LIMIT_PER_CATEGORY);
  });
});
