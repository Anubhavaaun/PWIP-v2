import { Test } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { PermissionResolutionService } from './permission-resolution.service';

/**
 * PermissionResolutionService — unit tests
 * =============================================================================
 * Exercises the union/aggregation logic that is the entire reason this
 * service exists, against a mocked `PrismaService` (no live database
 * required — see the Phase 0.2/0.3 environment notes on PostgreSQL
 * availability). This is the authoritative proof that "permission resolution
 * works" for the Phase 0.3 validation checklist.
 * =============================================================================
 */
describe('PermissionResolutionService', () => {
  let service: PermissionResolutionService;
  let prisma: { userRole: { findMany: jest.Mock } };

  beforeEach(async () => {
    prisma = { userRole: { findMany: jest.fn() } };

    const moduleRef = await Test.createTestingModule({
      providers: [
        PermissionResolutionService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(PermissionResolutionService);
  });

  /** Builds the nested shape `userRole.findMany` returns for a given set of role→permission-code lists. */
  function mockRoleGrants(roleGrants: string[][]) {
    prisma.userRole.findMany.mockResolvedValue(
      roleGrants.map((codes) => ({
        role: {
          permissions: codes.map((code) => ({ permission: { code } })),
        },
      })),
    );
  }

  describe('resolvePermissionCodesForUser', () => {
    it('returns the union of permissions across every role the user holds', async () => {
      mockRoleGrants([
        ['project.read', 'project.update'],
        ['employee.read'],
      ]);

      const codes = await service.resolvePermissionCodesForUser('user-1');

      expect(codes).toEqual(new Set(['project.read', 'project.update', 'employee.read']));
    });

    it('de-duplicates permissions granted by more than one role', async () => {
      mockRoleGrants([
        ['project.read', 'transfer.read'],
        ['project.read', 'transfer.approve'],
      ]);

      const codes = await service.resolvePermissionCodesForUser('user-1');

      expect(codes).toEqual(new Set(['project.read', 'transfer.read', 'transfer.approve']));
      expect(codes.size).toBe(3);
    });

    it('returns an empty set for a user with no role memberships', async () => {
      mockRoleGrants([]);

      const codes = await service.resolvePermissionCodesForUser('user-1');

      expect(codes.size).toBe(0);
    });
  });

  describe('resolvePermissionCodeListForUser', () => {
    it('returns a sorted, de-duplicated array suitable for the /auth/me payload', async () => {
      mockRoleGrants([['project.update', 'project.read'], ['project.read']]);

      const list = await service.resolvePermissionCodeListForUser('user-1');

      expect(list).toEqual(['project.read', 'project.update']);
    });
  });

  describe('userHasPermissions', () => {
    beforeEach(() => {
      mockRoleGrants([['project.read', 'project.update', 'employee.read']]);
    });

    it("'all' mode (default) requires every listed code to be present — succeeds when they are", async () => {
      await expect(
        service.userHasPermissions('user-1', ['project.read', 'employee.read']),
      ).resolves.toBe(true);
    });

    it("'all' mode fails when any listed code is missing", async () => {
      await expect(
        service.userHasPermissions('user-1', ['project.read', 'transfer.approve']),
      ).resolves.toBe(false);
    });

    it("'any' mode succeeds when at least one listed code is present", async () => {
      await expect(
        service.userHasPermissions('user-1', ['transfer.approve', 'project.read'], 'any'),
      ).resolves.toBe(true);
    });

    it("'any' mode fails when none of the listed codes are present", async () => {
      await expect(
        service.userHasPermissions('user-1', ['transfer.approve', 'mpp.publish'], 'any'),
      ).resolves.toBe(false);
    });

    it('treats an empty requirement list as automatically satisfied', async () => {
      await expect(service.userHasPermissions('user-1', [])).resolves.toBe(true);
    });
  });
});
