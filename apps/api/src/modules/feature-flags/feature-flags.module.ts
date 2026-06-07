import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FeatureFlagGuard } from './guards/feature-flag.guard';
import { FeatureFlagResolutionService } from './feature-flag-resolution.service';
import { FeatureFlagService } from './feature-flag.service';
import { FeatureFlagsController } from './feature-flags.controller';

/**
 * FeatureFlagsModule
 * =============================================================================
 * Wires together every Phase 0.4 Feature Flag Foundation capability:
 *
 *   - FeatureFlagService           → flag/assignment catalogue (define/list/assign/...)
 *   - FeatureFlagResolutionService → resolves "is this flag on for this user, right now"
 *                                    (single source of truth for both `FeatureFlagGuard`
 *                                    and `/feature-flags/me`)
 *   - FeatureFlagGuard             → Feature Flag Guard — release-state enforcement
 *   - FeatureFlagsController        → `GET /feature-flags/me` resolved-flag-map endpoint
 *
 * `PrismaService` is available here via the global `PrismaModule` (registered
 * once in `AppModule`) — no need to re-import it.
 *
 * Imports `AuthModule` solely for `JwtAuthGuard`/`@CurrentUser()`/
 * `AuthenticatedUser` — the *type* and the authentication primitives, not
 * any feature-flag-specific behaviour. `AuthModule` already exports
 * `AuthService`/`JwtAuthGuard` and friends for exactly this kind of reuse by
 * downstream modules (see its own header comment). This keeps the
 * dependency arrow one-directional (FeatureFlags → Auth) — `AuthModule`
 * itself has no knowledge of feature flags, preserving the separation of
 * concerns described in the controller's header comment.
 *
 * `FeatureFlagGuard` and the resolution/catalogue services are exported so
 * future business modules can apply
 * `@UseGuards(JwtAuthGuard, FeatureFlagGuard)` + `@RequireFeatureFlag(...)`
 * on their own controllers, exactly as they would `PermissionsGuard` +
 * `@RequirePermissions(...)` (Phase 0.3).
 * =============================================================================
 */
@Module({
  imports: [AuthModule],
  controllers: [FeatureFlagsController],
  providers: [FeatureFlagService, FeatureFlagResolutionService, FeatureFlagGuard],
  exports: [FeatureFlagService, FeatureFlagResolutionService, FeatureFlagGuard],
})
export class FeatureFlagsModule {}
