import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PermissionsGuard } from './guards/permissions.guard';
import { PermissionResolutionService } from './permissions/permission-resolution.service';
import { PermissionService } from './permissions/permission.service';
import { JwtStrategy } from './strategies/jwt.strategy';

/**
 * AuthModule
 * =============================================================================
 * Wires together every Phase 0.2 authentication capability, extended in
 * Phase 0.3 with the Authorization & RBAC Foundation:
 *
 *   - PassportModule            → Passport integration (default strategy: 'jwt')
 *   - JwtModule                 → JWT Generation (signing) — secret/expiry below
 *   - JwtStrategy               → JWT Validation (verifies tokens on guarded routes)
 *   - JwtAuthGuard              → Auth Guard — authentication ("who are you")
 *   - PermissionsGuard          → Authorization Guard — authorization ("what can you do")
 *   - PermissionService         → Permission catalogue (define/find/list)
 *   - PermissionResolutionService → resolves a user's effective permission set
 *                                   (single source of truth for both
 *                                   `PermissionsGuard` and `/auth/me`)
 *   - AuthService               → Login + Password Hashing + user resolution
 *   - AuthController            → Login Endpoint + Current User Endpoint
 *
 * `PrismaService` is available here via the global `PrismaModule` (registered
 * once in `AppModule`) — no need to re-import it.
 *
 * `PermissionsGuard` and the permission services are exported alongside
 * `AuthService` so future business modules can apply
 * `@UseGuards(JwtAuthGuard, PermissionsGuard)` + `@RequirePermissions(...)`
 * on their own controllers without re-providing this module's pieces.
 *
 * Configuration: `JWT_SECRET` and `JWT_EXPIRES_IN` are read from the process
 * environment (see `.env.example`), with safe development-only fallbacks so
 * the module boots even if they are not yet set. Production deployments MUST
 * supply a strong `JWT_SECRET` via the environment.
 * =============================================================================
 */
@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'pwip-dev-secret-change-me',
      signOptions: {
        expiresIn: process.env.JWT_EXPIRES_IN || '8h',
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    PermissionService,
    PermissionResolutionService,
    PermissionsGuard,
  ],
  exports: [AuthService, PermissionService, PermissionResolutionService, PermissionsGuard],
})
export class AuthModule {}
