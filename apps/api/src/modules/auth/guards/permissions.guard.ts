import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  PERMISSIONS_METADATA_KEY,
  PERMISSIONS_MODE_METADATA_KEY,
  PermissionRequirementMode,
} from '../decorators/require-permissions.decorator';
import { AuthenticatedUser } from '../auth.service';
import { PermissionResolutionService } from '../permissions/permission-resolution.service';

/**
 * PermissionsGuard
 * =============================================================================
 * The **Authorization Guard** named in the Phase 0.3 spec — enforces the
 * permission requirement(s) declared by `@RequirePermissions(...)`.
 *
 * Division of responsibilities versus `JwtAuthGuard`:
 *   - `JwtAuthGuard`     answers "is this a known, active user?" (authn)
 *   - `PermissionsGuard` answers "is this user allowed to do *this*?" (authz)
 *
 * `PermissionsGuard` therefore always runs *after* `JwtAuthGuard` in a
 * route's guard chain — `@UseGuards(JwtAuthGuard, PermissionsGuard)` — and
 * trusts `request.user` to already be populated. If it isn't (guard
 * misordering, or applied to a route with no authentication guard), this
 * guard fails closed with `UnauthorizedException` rather than silently
 * granting access.
 *
 * Routes with no `@RequirePermissions(...)` metadata pass through untouched
 * — this guard is opt-in per route, not a blanket authorization layer.
 *
 * Resolution is delegated entirely to `PermissionResolutionService`, the
 * single source of truth for "what can this user do" shared with the
 * `/auth/me` endpoint — so backend enforcement and frontend permission-based
 * rendering can never disagree about the effective permission set.
 * =============================================================================
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissionResolution: PermissionResolutionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredCodes = this.reflector.getAllAndOverride<string[] | undefined>(
      PERMISSIONS_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No @RequirePermissions(...) on this route — nothing for this guard to enforce.
    if (!requiredCodes || requiredCodes.length === 0) {
      return true;
    }

    const mode = this.reflector.getAllAndOverride<PermissionRequirementMode | undefined>(
      PERMISSIONS_MODE_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    ) ?? 'all';

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser | undefined;

    if (!user) {
      // Fail closed: a permission requirement with no authenticated user means
      // the route is misconfigured (missing JwtAuthGuard upstream), not "allowed".
      throw new UnauthorizedException('Authentication is required before authorization can be evaluated');
    }

    const satisfied = await this.permissionResolution.userHasPermissions(user.id, requiredCodes, mode);

    if (!satisfied) {
      throw new ForbiddenException(
        `Missing required permission${requiredCodes.length > 1 ? 's' : ''}: ${requiredCodes.join(', ')}`,
      );
    }

    return true;
  }
}
