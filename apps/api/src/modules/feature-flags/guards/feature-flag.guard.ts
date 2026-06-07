import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedUser } from '../../auth/auth.service';
import { FEATURE_FLAG_METADATA_KEY } from '../decorators/require-feature-flag.decorator';
import { FeatureFlagResolutionService } from '../feature-flag-resolution.service';

/**
 * FeatureFlagGuard
 * =============================================================================
 * The **Feature Flag Guard** named in the Phase 0.4 spec — enforces the
 * requirement declared by `@RequireFeatureFlag(code)`.
 *
 * Mirrors `PermissionsGuard`'s shape and division of responsibilities
 * (Phase 0.3) deliberately — the two guards answer related-but-distinct
 * questions and a developer who understands one should immediately
 * recognise the other:
 *
 *   - `JwtAuthGuard`      → "is this a known, active user?"     (authn)
 *   - `PermissionsGuard`  → "is this user *allowed* to do this?" (authz)
 *   - `FeatureFlagGuard`  → "is this *capability* released to this caller?" (release-state)
 *
 * `FeatureFlagGuard` therefore always runs *after* `JwtAuthGuard` —
 * `@UseGuards(JwtAuthGuard, FeatureFlagGuard)` — and trusts `request.user`
 * to be populated. If it isn't, this guard fails closed with
 * `UnauthorizedException` rather than silently granting access (identical
 * fail-closed posture to `PermissionsGuard`, for the identical reason: a
 * gate that cannot identify its caller cannot meaningfully evaluate a
 * per-user/per-role override).
 *
 * Routes with no `@RequireFeatureFlag(...)` metadata pass through untouched
 * — opt-in per route, exactly like `PermissionsGuard`.
 *
 * A disabled flag yields `ForbiddenException` (403) — consistent with how
 * `PermissionsGuard` reports "you may not do this." A future phase could
 * choose to return 404 instead, to hide a not-yet-released feature's mere
 * existence from callers who cannot reach it; that is a product decision
 * deliberately left open rather than baked into this foundation.
 *
 * Resolution is delegated entirely to `FeatureFlagResolutionService` — the
 * single source of truth for "is this on for this caller," shared with the
 * `/feature-flags/me` endpoint, so backend enforcement and frontend
 * `<FeatureGate>` rendering can never disagree (mirrors the Phase 0.3
 * `PermissionResolutionService` guarantee exactly).
 * =============================================================================
 */
@Injectable()
export class FeatureFlagGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly featureFlagResolution: FeatureFlagResolutionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredCode = this.reflector.getAllAndOverride<string | undefined>(FEATURE_FLAG_METADATA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No @RequireFeatureFlag(...) on this route — nothing for this guard to enforce.
    if (!requiredCode) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser | undefined;

    if (!user) {
      // Fail closed: a feature-flag requirement with no authenticated user means
      // the route is misconfigured (missing JwtAuthGuard upstream), not "released".
      throw new UnauthorizedException('Authentication is required before a feature flag can be evaluated');
    }

    const enabled = await this.featureFlagResolution.isEnabledForUser(user.id, requiredCode);

    if (!enabled) {
      throw new ForbiddenException(`The '${requiredCode}' feature is not enabled for this account`);
    }

    return true;
  }
}
