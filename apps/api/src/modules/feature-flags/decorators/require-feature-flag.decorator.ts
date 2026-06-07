import { SetMetadata } from '@nestjs/common';

/**
 * Reflector metadata key used by `FeatureFlagGuard`. Exported so the guard
 * and decorator stay in lockstep without a magic string duplicated between
 * them — mirrors `PERMISSIONS_METADATA_KEY` / `RequirePermissions` (Phase 0.3).
 */
export const FEATURE_FLAG_METADATA_KEY = 'pwip:required-feature-flag';

/**
 * @RequireFeatureFlag(code)
 * =============================================================================
 * Declares that a route is gated behind a platform feature flag, for
 * `FeatureFlagGuard` to enforce:
 *
 *   @Get()
 *   @UseGuards(JwtAuthGuard, FeatureFlagGuard)
 *   @RequireFeatureFlag('employee-intelligence')
 *   findAll() { ... }
 *
 * Deliberately single-flag (unlike `@RequirePermissions`, which accepts
 * `'all' | 'any'` combinations of several codes): a route belongs to exactly
 * one releasable unit of functionality, so "is this feature on for this
 * caller" is a single yes/no question — no combination semantics are needed
 * here, and not inventing them keeps this decorator simple to read and to
 * reason about for the foundation phase. (A future phase could extend this
 * the same way `RequirePermissions` was extended, without a breaking change,
 * if a genuine multi-flag-route need ever arises.)
 *
 * Routes with no `@RequireFeatureFlag(...)` are left untouched by
 * `FeatureFlagGuard` — exactly like `PermissionsGuard`, it is opt-in per
 * route, not a blanket gate.
 * =============================================================================
 */
export function RequireFeatureFlag(code: string) {
  return SetMetadata(FEATURE_FLAG_METADATA_KEY, code);
}
