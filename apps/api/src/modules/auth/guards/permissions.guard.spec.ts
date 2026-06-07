import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AuthenticatedUser } from '../auth.service';
import {
  PERMISSIONS_METADATA_KEY,
  PERMISSIONS_MODE_METADATA_KEY,
} from '../decorators/require-permissions.decorator';
import { PermissionResolutionService } from '../permissions/permission-resolution.service';
import { PermissionsGuard } from './permissions.guard';

/**
 * PermissionsGuard — unit tests
 * =============================================================================
 * This is the authoritative proof, for the Phase 0.3 validation checklist,
 * that:
 *   - "permission checks work"          (allows when requirements are met)
 *   - "unauthorized requests fail"      (no user → 401; missing grant → 403)
 *   - "authorized requests succeed"     (sufficient grants → request proceeds)
 *
 * `Reflector` and `PermissionResolutionService` are mocked — no live
 * database, HTTP server, or JWTs are required to exercise the guard's
 * decision logic in isolation (see the Phase 0.2/0.3 environment notes on
 * PostgreSQL availability for why this is the chosen verification strategy).
 * =============================================================================
 */
describe('PermissionsGuard', () => {
  let guard: PermissionsGuard;
  let reflector: { getAllAndOverride: jest.Mock };
  let permissionResolution: { userHasPermissions: jest.Mock };

  const AUTHENTICATED_USER: AuthenticatedUser = {
    id: 'user-1',
    username: 'planner.dev',
    email: 'planner@pwip.local',
    isActive: true,
    roles: ['PLANNER'],
    permissions: ['project.read', 'project.update'],
  };

  beforeEach(async () => {
    reflector = { getAllAndOverride: jest.fn() };
    permissionResolution = { userHasPermissions: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        PermissionsGuard,
        { provide: Reflector, useValue: reflector },
        { provide: PermissionResolutionService, useValue: permissionResolution },
      ],
    }).compile();

    guard = moduleRef.get(PermissionsGuard);
  });

  /** Builds a minimal fake `ExecutionContext` carrying the given `request.user`. */
  function buildContext(user: AuthenticatedUser | undefined): ExecutionContext {
    const request = { user };
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
  }

  /** Configures `reflector.getAllAndOverride` to return the metadata a `@RequirePermissions(...)`-decorated route would carry. */
  function mockRouteRequirement(codes: string[] | undefined, mode: 'all' | 'any' = 'all') {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === PERMISSIONS_METADATA_KEY) return codes;
      if (key === PERMISSIONS_MODE_METADATA_KEY) return mode;
      return undefined;
    });
  }

  it('allows the request through when the route declares no @RequirePermissions(...) metadata', async () => {
    mockRouteRequirement(undefined);

    await expect(guard.canActivate(buildContext(AUTHENTICATED_USER))).resolves.toBe(true);
    expect(permissionResolution.userHasPermissions).not.toHaveBeenCalled();
  });

  it('allows the request through when the declared requirement list is empty', async () => {
    mockRouteRequirement([]);

    await expect(guard.canActivate(buildContext(AUTHENTICATED_USER))).resolves.toBe(true);
  });

  it('fails closed with UnauthorizedException when the route requires permissions but request.user is absent', async () => {
    mockRouteRequirement(['project.read']);

    await expect(guard.canActivate(buildContext(undefined))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(permissionResolution.userHasPermissions).not.toHaveBeenCalled();
  });

  it('throws ForbiddenException ("unauthorized request fails") when the user lacks the required permission', async () => {
    mockRouteRequirement(['transfer.approve']);
    permissionResolution.userHasPermissions.mockResolvedValue(false);

    await expect(guard.canActivate(buildContext(AUTHENTICATED_USER))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(permissionResolution.userHasPermissions).toHaveBeenCalledWith(
      AUTHENTICATED_USER.id,
      ['transfer.approve'],
      'all',
    );
  });

  it('returns true ("authorized request succeeds") when the user holds the required permission', async () => {
    mockRouteRequirement(['project.read']);
    permissionResolution.userHasPermissions.mockResolvedValue(true);

    await expect(guard.canActivate(buildContext(AUTHENTICATED_USER))).resolves.toBe(true);
  });

  it('forwards the declared mode (e.g. "any") to the resolution service', async () => {
    mockRouteRequirement(['project.read', 'project.export'], 'any');
    permissionResolution.userHasPermissions.mockResolvedValue(true);

    await expect(guard.canActivate(buildContext(AUTHENTICATED_USER))).resolves.toBe(true);
    expect(permissionResolution.userHasPermissions).toHaveBeenCalledWith(
      AUTHENTICATED_USER.id,
      ['project.read', 'project.export'],
      'any',
    );
  });
});
