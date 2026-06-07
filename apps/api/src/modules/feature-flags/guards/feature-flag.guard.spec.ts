import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AuthenticatedUser } from '../../auth/auth.service';
import { FEATURE_FLAG_METADATA_KEY } from '../decorators/require-feature-flag.decorator';
import { FeatureFlagResolutionService } from '../feature-flag-resolution.service';
import { FeatureFlagGuard } from './feature-flag.guard';

/**
 * FeatureFlagGuard — unit tests
 * =============================================================================
 * Mirrors `permissions.guard.spec.ts` (Phase 0.3) in shape and intent — this
 * is the authoritative proof, for the Phase 0.4 validation checklist, that
 * the guard:
 *   - passes routes through untouched when no `@RequireFeatureFlag(...)` is declared
 *   - fails closed (401) when a flag check is required but there is no authenticated caller
 *   - fails closed (403) when the resolved flag is off for this caller
 *   - allows the request through (200) when the resolved flag is on for this caller
 *
 * `Reflector` and `FeatureFlagResolutionService` are mocked — no live
 * database, HTTP server, or JWTs required (see the Phase 0.2/0.3 environment
 * notes on PostgreSQL availability, which apply identically here).
 * =============================================================================
 */
describe('FeatureFlagGuard', () => {
  let guard: FeatureFlagGuard;
  let reflector: { getAllAndOverride: jest.Mock };
  let featureFlagResolution: { isEnabledForUser: jest.Mock };

  const AUTHENTICATED_USER: AuthenticatedUser = {
    id: 'user-1',
    username: 'planner.dev',
    email: 'planner@pwip.local',
    isActive: true,
    roles: ['PLANNER'],
    permissions: ['project.read'],
  };

  beforeEach(async () => {
    reflector = { getAllAndOverride: jest.fn() };
    featureFlagResolution = { isEnabledForUser: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        FeatureFlagGuard,
        { provide: Reflector, useValue: reflector },
        { provide: FeatureFlagResolutionService, useValue: featureFlagResolution },
      ],
    }).compile();

    guard = moduleRef.get(FeatureFlagGuard);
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

  /** Configures `reflector.getAllAndOverride` to return the metadata a `@RequireFeatureFlag(...)`-decorated route would carry. */
  function mockRouteRequirement(code: string | undefined) {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === FEATURE_FLAG_METADATA_KEY) return code;
      return undefined;
    });
  }

  it('allows the request through when the route declares no @RequireFeatureFlag(...) metadata', async () => {
    mockRouteRequirement(undefined);

    await expect(guard.canActivate(buildContext(AUTHENTICATED_USER))).resolves.toBe(true);
    expect(featureFlagResolution.isEnabledForUser).not.toHaveBeenCalled();
  });

  it('fails closed with UnauthorizedException when the route requires a flag but request.user is absent', async () => {
    mockRouteRequirement('employee-intelligence');

    await expect(guard.canActivate(buildContext(undefined))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(featureFlagResolution.isEnabledForUser).not.toHaveBeenCalled();
  });

  it('throws ForbiddenException ("disabled feature blocks the request") when the flag resolves to off for this caller', async () => {
    mockRouteRequirement('transfer-hub');
    featureFlagResolution.isEnabledForUser.mockResolvedValue(false);

    await expect(guard.canActivate(buildContext(AUTHENTICATED_USER))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(featureFlagResolution.isEnabledForUser).toHaveBeenCalledWith(
      AUTHENTICATED_USER.id,
      'transfer-hub',
    );
  });

  it('returns true ("enabled feature allows the request") when the flag resolves to on for this caller', async () => {
    mockRouteRequirement('project-intelligence');
    featureFlagResolution.isEnabledForUser.mockResolvedValue(true);

    await expect(guard.canActivate(buildContext(AUTHENTICATED_USER))).resolves.toBe(true);
    expect(featureFlagResolution.isEnabledForUser).toHaveBeenCalledWith(
      AUTHENTICATED_USER.id,
      'project-intelligence',
    );
  });
});
