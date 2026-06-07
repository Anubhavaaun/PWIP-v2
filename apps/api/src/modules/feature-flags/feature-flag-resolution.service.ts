import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Why a flag resolved the way it did — surfaced for debuggability (e.g. an
 * Administration "why is this on for this user?" panel) and for the unit
 * tests that prove each evaluation tier independently:
 *
 *   - 'user-override' → an explicit `FeatureFlagAssignment` exists for this user
 *   - 'role-override' → an explicit `FeatureFlagAssignment` exists for one of their roles
 *   - 'global'        → no override applies; the flag's global `isEnabled` is `true`
 *   - 'disabled'      → no override applies and the flag's global `isEnabled` is `false`
 *   - 'unknown'       → no `FeatureFlag` exists for the given code (fail-safe: resolves to *off*)
 */
export type FeatureFlagResolutionReason =
  | 'user-override'
  | 'role-override'
  | 'global'
  | 'disabled'
  | 'unknown';

export interface FeatureFlagResolution {
  code: string;
  enabled: boolean;
  reason: FeatureFlagResolutionReason;
}

/**
 * FeatureFlagResolutionService
 * =============================================================================
 * Answers exactly one question — "is this flag on, *for this user, right
 * now*?" — by evaluating the three tiers named in the Phase 0.4 spec, in
 * order of specificity:
 *
 *   1. User-based evaluation  → does an assignment exist for this exact user?
 *   2. Role-based evaluation  → does an assignment exist for any role they hold?
 *   3. Global evaluation      → falls back to the flag's own `isEnabled`.
 *
 * The result is the logical OR of all three signals — any one of them being
 * "on" makes the flag effectively on for that user (see the additive-grant
 * rationale in the Phase 0.4 header comment in
 * `governance-audit-access.prisma`). Reporting *which* tier decided it
 * (`reason`) costs nothing extra here (the tiers are checked in priority
 * order and the first match short-circuits) and makes both the guard's
 * decisions and the resolution logic itself far easier to reason about and
 * test than a bare boolean would be.
 *
 * This is the **only** place flag-evaluation logic lives — both
 * `FeatureFlagGuard` (backend enforcement) and the `/feature-flags/me`
 * endpoint (frontend hydration, consumed by `FeatureFlagProvider`/
 * `useFeatureFlag`/`<FeatureGate>`) resolve through it, mirroring exactly how
 * `PermissionResolutionService` keeps backend authorization and frontend
 * permission-based rendering from ever disagreeing (Phase 0.3).
 * =============================================================================
 */
@Injectable()
export class FeatureFlagResolutionService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolves a single flag (by its stable `code`) for a given user.
   *
   * An unknown `code` resolves to `{ enabled: false, reason: 'unknown' }`
   * rather than throwing — a guard or provider checking a mistyped/retired
   * code should fail closed (treat the feature as off), not surface a 500.
   */
  async resolveForUser(userId: string, code: string): Promise<FeatureFlagResolution> {
    const flag = await this.prisma.featureFlag.findUnique({
      where: { code },
      include: { assignments: true },
    });

    if (!flag) {
      return { code, enabled: false, reason: 'unknown' };
    }

    // Tier 1 — User-based evaluation: does an assignment name this user directly?
    const hasUserOverride = flag.assignments.some((assignment) => assignment.userId === userId);
    if (hasUserOverride) {
      return { code, enabled: true, reason: 'user-override' };
    }

    // Tier 2 — Role-based evaluation: does an assignment name any role this user holds?
    const userRoleIds = await this.roleIdsForUser(userId);
    const hasRoleOverride = flag.assignments.some(
      (assignment) => assignment.roleId !== null && userRoleIds.has(assignment.roleId),
    );
    if (hasRoleOverride) {
      return { code, enabled: true, reason: 'role-override' };
    }

    // Tier 3 — Global evaluation: no override applies; fall back to the platform default.
    return {
      code,
      enabled: flag.isEnabled,
      reason: flag.isEnabled ? 'global' : 'disabled',
    };
  }

  /**
   * Resolves *every* known flag for a user in one pass — e.g. for
   * `/feature-flags/me`, so the frontend can hydrate its whole feature-gate
   * map in a single round trip rather than one request per flag.
   */
  async resolveAllForUser(userId: string): Promise<FeatureFlagResolution[]> {
    const [flags, userRoleIds] = await Promise.all([
      this.prisma.featureFlag.findMany({ include: { assignments: true }, orderBy: { code: 'asc' } }),
      this.roleIdsForUser(userId),
    ]);

    return flags.map((flag) => {
      const hasUserOverride = flag.assignments.some((assignment) => assignment.userId === userId);
      if (hasUserOverride) {
        return { code: flag.code, enabled: true, reason: 'user-override' as const };
      }

      const hasRoleOverride = flag.assignments.some(
        (assignment) => assignment.roleId !== null && userRoleIds.has(assignment.roleId),
      );
      if (hasRoleOverride) {
        return { code: flag.code, enabled: true, reason: 'role-override' as const };
      }

      return {
        code: flag.code,
        enabled: flag.isEnabled,
        reason: flag.isEnabled ? ('global' as const) : ('disabled' as const),
      };
    });
  }

  /** Convenience wrapper for guards/checks that only care about the boolean outcome, not the reason. */
  async isEnabledForUser(userId: string, code: string): Promise<boolean> {
    const resolution = await this.resolveForUser(userId, code);
    return resolution.enabled;
  }

  /** Convenience wrapper for `/feature-flags/me` — flattens the resolution list into the `code → enabled` map the frontend wants. */
  async resolveFlagMapForUser(userId: string): Promise<Record<string, boolean>> {
    const resolutions = await this.resolveAllForUser(userId);
    const map: Record<string, boolean> = {};
    for (const resolution of resolutions) {
      map[resolution.code] = resolution.enabled;
    }
    return map;
  }

  /** The set of role IDs `userId` currently holds — the same `User → UserRole → Role` walk `PermissionResolutionService` performs. */
  private async roleIdsForUser(userId: string): Promise<Set<string>> {
    const userRoles = await this.prisma.userRole.findMany({
      where: { userId },
      select: { roleId: true },
    });
    return new Set(userRoles.map((userRole) => userRole.roleId));
  }
}
