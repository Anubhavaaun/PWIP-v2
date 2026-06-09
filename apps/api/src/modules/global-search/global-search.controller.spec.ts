import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { GlobalSearchController } from './global-search.controller';
import { GlobalSearchService } from './global-search.service';
import { GroupedSearchResults } from './global-search.types';

/**
 * GlobalSearchController — unit tests
 * =============================================================================
 * Mirrors `AppController`'s spec pattern (the only controller-spec template
 * in the codebase): `Test.createTestingModule` with the service mocked, then
 * test that the controller delegates correctly — no guard wiring, no HTTP
 * transport (those are integration/e2e concerns).
 * =============================================================================
 */
describe('GlobalSearchController', () => {
  let app: TestingModule;
  let controller: GlobalSearchController;
  let service: { search: jest.Mock };

  const EMPTY_RESULTS: GroupedSearchResults = {
    employees: [],
    projects: [],
    transferRequests: [],
    employeePools: [],
    milestones: [],
  };

  beforeAll(async () => {
    service = { search: jest.fn().mockResolvedValue(EMPTY_RESULTS) };

    app = await Test.createTestingModule({
      controllers: [GlobalSearchController],
      providers: [{ provide: GlobalSearchService, useValue: service }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(PermissionsGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = app.get(GlobalSearchController);
  });

  it('delegates to GlobalSearchService.search with the query string', async () => {
    const mockResult: GroupedSearchResults = {
      ...EMPTY_RESULTS,
      employees: [{ id: 'emp-1', type: 'employee', title: 'Asha Verma', subtitle: 'EMP-1001' }],
    };
    service.search.mockResolvedValueOnce(mockResult);

    const result = await controller.search('asha');

    expect(service.search).toHaveBeenCalledWith('asha');
    expect(result).toEqual(mockResult);
  });

  it('passes an empty string when q is omitted (default parameter)', async () => {
    await controller.search(undefined as unknown as string);

    // The controller defaults q to '' — service receives that empty string
    expect(service.search).toHaveBeenCalledWith('');
  });

  it('returns grouped results exactly as the service shaped them', async () => {
    service.search.mockResolvedValueOnce(EMPTY_RESULTS);

    const result = await controller.search('');

    expect(result).toEqual(EMPTY_RESULTS);
  });
});
