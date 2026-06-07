import { Test } from '@nestjs/testing';
import { PrismaService } from '../../prisma/prisma.service';
import { FeatureFlagResolutionService } from './feature-flag-resolution.service';

/**
 * FeatureFlagResolutionService — unit tests
 * =============================================================================
 * Exercises the three-tier evaluation logic (user-override → role-override →
 * global) that is the entire reason this service exists, against a mocked
 * `PrismaService` (no live database required — see the Phase 0.2/0.3
 * environment notes on PostgreSQL availability, which apply identically
 * here). This is the authoritative proof, for the Phase 0.4 validation
 * checklist, that:
 *   - "Global enable/disable works"
 *   - "Role overrides work"
 *   - "User overrides work"
 * =============================================================================
 */
describe('FeatureFlagResolutionService', () => {
  let service: FeatureFlagResolutionService;
  let prisma: {
    featureFlag: { findUnique: jest.Mock; findMany: jest.Mock };
    userRole: { findMany: jest.Mock };
  };

  const FLAG_ID = 'flag-1';
  const CODE = 'employee-intelligence';

  beforeEach(async () => {
    prisma = {
      featureFlag: { findUnique: jest.fn(), findMany: jest.fn() },
      userRole: { findMany: jest.fn() },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        FeatureFlagResolutionService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(FeatureFlagResolutionService);
  });

  /** Configures `featureFlag.findUnique` to return a flag with the given global state and assignment rows. */
  function mockFlag(isEnabled: boolean, assignments: { roleId?: string | null; userId?: string | null }[]) {
    prisma.featureFlag.findUnique.mockResolvedValue({
      id: FLAG_ID,
      code: CODE,
      isEnabled,
      assignments: assignments.map((a) => ({
        featureFlagId: FLAG_ID,
        roleId: a.roleId ?? null,
        userId: a.userId ?? null,
      })),
    });
  }

  function mockUserRoles(roleIds: string[]) {
    prisma.userRole.findMany.mockResolvedValue(roleIds.map((roleId) => ({ roleId })));
  }

  describe('resolveForUser', () => {
    it('resolves to disabled when the flag is globally off and the user has no overrides ("global disable works")', async () => {
      mockFlag(false, []);
      mockUserRoles(['role-planner']);

      await expect(service.resolveForUser('user-1', CODE)).resolves.toEqual({
        code: CODE,
        enabled: false,
        reason: 'disabled',
      });
    });

    it('resolves to enabled via the global default when the flag is globally on and the user has no overrides ("global enable works")', async () => {
      mockFlag(true, []);
      mockUserRoles(['role-planner']);

      await expect(service.resolveForUser('user-1', CODE)).resolves.toEqual({
        code: CODE,
        enabled: true,
        reason: 'global',
      });
    });

    it('enables the flag via a role-level assignment even though the flag is globally off ("role overrides work")', async () => {
      mockFlag(false, [{ roleId: 'role-planner' }]);
      mockUserRoles(['role-planner']);

      await expect(service.resolveForUser('user-1', CODE)).resolves.toEqual({
        code: CODE,
        enabled: true,
        reason: 'role-override',
      });
    });

    it('does not enable the flag for a role-level assignment naming a role the user does not hold', async () => {
      mockFlag(false, [{ roleId: 'role-pmo-head' }]);
      mockUserRoles(['role-planner']);

      await expect(service.resolveForUser('user-1', CODE)).resolves.toEqual({
        code: CODE,
        enabled: false,
        reason: 'disabled',
      });
    });

    it('enables the flag via a user-level assignment even though the flag is globally off and no role grants it ("user overrides work")', async () => {
      mockFlag(false, [{ userId: 'user-1' }]);
      mockUserRoles(['role-planner']);

      await expect(service.resolveForUser('user-1', CODE)).resolves.toEqual({
        code: CODE,
        enabled: true,
        reason: 'user-override',
      });
    });

    it('does not enable the flag for a user-level assignment naming a different user', async () => {
      mockFlag(false, [{ userId: 'user-2' }]);
      mockUserRoles(['role-planner']);

      await expect(service.resolveForUser('user-1', CODE)).resolves.toEqual({
        code: CODE,
        enabled: false,
        reason: 'disabled',
      });
    });

    it('prioritises the user-override reason over a simultaneous role-override (most-specific signal wins for explanatory purposes)', async () => {
      mockFlag(false, [{ userId: 'user-1' }, { roleId: 'role-planner' }]);
      mockUserRoles(['role-planner']);

      await expect(service.resolveForUser('user-1', CODE)).resolves.toEqual({
        code: CODE,
        enabled: true,
        reason: 'user-override',
      });
    });

    it('resolves an unknown flag code to disabled with reason "unknown" rather than throwing (fail-safe default)', async () => {
      prisma.featureFlag.findUnique.mockResolvedValue(null);

      await expect(service.resolveForUser('user-1', 'does-not-exist')).resolves.toEqual({
        code: 'does-not-exist',
        enabled: false,
        reason: 'unknown',
      });
      // An unknown flag short-circuits before any role lookup is needed.
      expect(prisma.userRole.findMany).not.toHaveBeenCalled();
    });
  });

  describe('resolveAllForUser / resolveFlagMapForUser', () => {
    it('resolves every known flag in one pass and flattens it into a code → enabled map', async () => {
      prisma.featureFlag.findMany.mockResolvedValue([
        { id: 'flag-a', code: 'project-intelligence', isEnabled: true, assignments: [] },
        {
          id: 'flag-b',
          code: 'resource-gap',
          isEnabled: false,
          assignments: [{ featureFlagId: 'flag-b', roleId: null, userId: 'user-1' }],
        },
        { id: 'flag-c', code: 'mpp-intelligence', isEnabled: false, assignments: [] },
      ]);
      mockUserRoles(['role-planner']);

      const resolutions = await service.resolveAllForUser('user-1');
      expect(resolutions).toEqual([
        { code: 'project-intelligence', enabled: true, reason: 'global' },
        { code: 'resource-gap', enabled: true, reason: 'user-override' },
        { code: 'mpp-intelligence', enabled: false, reason: 'disabled' },
      ]);

      const map = await service.resolveFlagMapForUser('user-1');
      expect(map).toEqual({
        'project-intelligence': true,
        'resource-gap': true,
        'mpp-intelligence': false,
      });
    });
  });

  describe('isEnabledForUser', () => {
    it('returns just the boolean outcome of resolveForUser', async () => {
      mockFlag(true, []);
      mockUserRoles([]);

      await expect(service.isEnabledForUser('user-1', CODE)).resolves.toBe(true);
    });
  });
});
