import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FeatureFlagResolutionService } from './feature-flag-resolution.service';

/**
 * FeatureFlagsController
 * =============================================================================
 * Exposes the one endpoint the frontend foundation needs to hydrate itself:
 *
 *   GET /api/feature-flags/me — resolved `code → enabled` map for the caller (JWT-protected)
 *
 * Mirrors `GET /api/auth/me` deliberately: both are "give me everything I,
 * the current caller, need to render myself correctly" endpoints, resolved
 * fresh on every call from the same single-source-of-truth resolution
 * service the corresponding guard uses (`FeatureFlagResolutionService` here,
 * `PermissionResolutionService` for `/auth/me` — see the Phase 0.3
 * precedent). `FeatureFlagProvider` fetches this on session bootstrap and
 * whenever the authenticated user changes (see ./feature-flag-context.tsx
 * on the frontend).
 *
 * Deliberately its own controller/endpoint rather than appending flags onto
 * `/auth/me`: feature-flag evaluation is a release-management concern, not
 * an identity concern, and keeping it out of `AuthService`/`AuthModule`
 * means neither module needs to depend on the other — `FeatureFlagsModule`
 * only needs `PrismaService` (global) and the caller's `id`, which
 * `JwtAuthGuard` + `@CurrentUser()` already provide without any cross-module
 * wiring.
 * =============================================================================
 */
@Controller('feature-flags')
export class FeatureFlagsController {
  constructor(private readonly featureFlagResolution: FeatureFlagResolutionService) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUser() user: AuthenticatedUser): Promise<{ flags: Record<string, boolean> }> {
    const flags = await this.featureFlagResolution.resolveFlagMapForUser(user.id);
    return { flags };
  }
}
