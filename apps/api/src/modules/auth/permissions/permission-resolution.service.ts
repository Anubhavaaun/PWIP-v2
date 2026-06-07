import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * PermissionResolutionService
 * =============================================================================
 * Answers exactly one question — "what is this user allowed to do?" — by
 * walking the full chain established across Phases 0.2–0.3:
 *
 *   User → UserRole → Role → RolePermission → Permission
 *
 * A user's *effective* permission set is the union of every permission
 * granted to every role they hold (a user with both `PLANNER` and
 * `PMO_HEAD` gets the union of both roles' grants — no special-casing).
 *
 * This is the **only** place that union/aggregation logic lives. Both the
 * `/auth/me` "current user" payload (so the frontend can do permission-based
 * rendering without a second round trip) and `PermissionsGuard` (so backend
 * routes enforce the same effective set) resolve through this service —
 * guaranteeing the frontend can never "see" a permission the backend
 * wouldn't also honour, or vice versa.
 *
 * Returns `Set<string>` of flat `code`s (e.g. `"project.read"`) — the
 * runtime-enforcement half of the hybrid model approved in the Phase 0.3
 * design review. Structured `resource`/`action` queries belong to
 * `PermissionService`; this service only ever deals in the derived flat key.
 * =============================================================================
 */
@Injectable()
export class PermissionResolutionService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolves the de-duplicated set of permission codes effectively granted
   * to a user, across all of their role memberships.
   */
  async resolvePermissionCodesForUser(userId: string): Promise<Set<string>> {
    const userRoles = await this.prisma.userRole.findMany({
      where: { userId },
      select: {
        role: {
          select: {
            permissions: {
              select: {
                permission: { select: { code: true } },
              },
            },
          },
        },
      },
    });

    const codes = new Set<string>();
    for (const userRole of userRoles) {
      for (const rolePermission of userRole.role.permissions) {
        codes.add(rolePermission.permission.code);
      }
    }

    return codes;
  }

  /** Convenience wrapper returning a plain array — e.g. for serialising onto the `/auth/me` response. */
  async resolvePermissionCodeListForUser(userId: string): Promise<string[]> {
    const codes = await this.resolvePermissionCodesForUser(userId);
    return Array.from(codes).sort();
  }

  /**
   * Checks whether a user's effective permission set satisfies a requirement.
   *
   * @param mode 'all' (default) requires every listed code to be present —
   *             the right default for guards combining independent
   *             capabilities (e.g. "must be able to both read AND approve").
   *             'any' requires at least one — useful for routes reachable by
   *             several different capabilities (e.g. "read OR export").
   */
  async userHasPermissions(
    userId: string,
    requiredCodes: string[],
    mode: 'all' | 'any' = 'all',
  ): Promise<boolean> {
    if (requiredCodes.length === 0) {
      return true;
    }

    const granted = await this.resolvePermissionCodesForUser(userId);

    return mode === 'any'
      ? requiredCodes.some((code) => granted.has(code))
      : requiredCodes.every((code) => granted.has(code));
  }
}
