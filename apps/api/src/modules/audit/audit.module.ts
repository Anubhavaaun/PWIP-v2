import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module';
import { AuditController } from './audit.controller';
import { AuditRepository } from './audit.repository';
import { AuditService } from './audit.service';
import { AuditInterceptor } from './interceptors/audit.interceptor';

/**
 * AuditModule
 * =============================================================================
 * Wires together every Phase 0.5 Audit Foundation capability:
 *
 *   - AuditRepository   → the **Audit Repository** — owns the three Prisma
 *                         query shapes the foundation needs (create / by-entity / recent)
 *   - AuditService      → the **Audit Service** — orchestration + the three
 *                         named capabilities (record / entity timeline / recent activity)
 *   - AuditInterceptor  → the **Audit Event Recording** mechanism, registered
 *                         globally via `APP_INTERCEPTOR` (see below for why
 *                         that is a deliberate departure from the per-route
 *                         `@UseGuards(...)` shape used elsewhere)
 *   - AuditController   → `GET /audit/entity/:entityType/:entityId` and
 *                         `GET /audit/recent`
 *
 * `PrismaService` is available here via the global `PrismaModule` (registered
 * once in `AppModule`) — no need to re-import it.
 *
 * Imports `AuthModule` for two reasons, both reuse of primitives that module
 * already exports for exactly this purpose (see its own header comment):
 *   1. `JwtAuthGuard` + `PermissionsGuard` + `@RequirePermissions(...)`,
 *      to gate `AuditController`'s routes behind the existing
 *      `governance.audit_view` permission (Phase 0.3) — no new permission
 *      code needed, the catalogue already anticipated this need.
 *   2. `AuthenticatedUser`, the type `AuditInterceptor` reads `request.user`
 *      as — a compile-time-only dependency with zero runtime DI implications.
 *
 * --- Why `AuditInterceptor` is global (`APP_INTERCEPTOR`), unlike the
 *     per-route guards (`PermissionsGuard`/`FeatureFlagGuard`) ---
 * A missed `@UseGuards(...)` on a permission- or feature-gated route is a
 * *visible* failure (the route behaves as if ungated — something a security
 * review or an integration test will catch). A missed
 * `@UseInterceptors(AuditInterceptor)` on an `@AuditAction(...)`-decorated
 * route is an *invisible* one: the route works perfectly and simply produces
 * no audit record — exactly the kind of silent gap that defeats the purpose
 * of "operational traceability" the spec names as this foundation's
 * objective. Registering the interceptor globally makes `@AuditAction(...)`
 * alone always sufficient, eliminating that failure mode by construction.
 * The interceptor itself is a no-op for any route that does not declare
 * `@AuditAction(...)` (one `Reflector` lookup, then `return next.handle()`),
 * so global registration costs nothing for the overwhelming majority of
 * routes that will never need it.
 * =============================================================================
 */
@Module({
  imports: [AuthModule],
  controllers: [AuditController],
  providers: [
    AuditRepository,
    AuditService,
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditInterceptor,
    },
  ],
  exports: [AuditService, AuditRepository],
})
export class AuditModule {}
