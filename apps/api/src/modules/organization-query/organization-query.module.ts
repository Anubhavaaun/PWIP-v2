import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OrganizationQueryController } from './organization-query.controller';
import { OrganizationQueryRepository } from './organization-query.repository';
import { OrganizationQueryService } from './organization-query.service';

/**
 * OrganizationQueryModule
 * =============================================================================
 * Wires the Phase 1.3 "Organization Query Layer" — a single
 * Repository → Service → Controller triad serving five read-optimized
 * aggregation queries (tree, pool capacity, project staffing, employee
 * allocation, utilization). Unlike `OrganizationModule` (seven entity
 * triads, cross-wired for FK pre-checks), this module has exactly one
 * cohesive concern and no sibling-repository dependencies — it reads
 * across the organization's existing tables but never writes to, nor
 * validates against, any of them.
 *
 * Imports only `AuthModule` — for `JwtAuthGuard`/`PermissionsGuard`/
 * `@RequirePermissions` (see `OrganizationQueryController`'s header for the
 * guard chain). No `AuditModule`: the spec explicitly waives audit logging
 * for this read-only layer ("No audit logging required. Read-only queries."),
 * so there is nothing here for `@AuditAction(...)` to decorate.
 *
 * `PrismaService` is available via the global `PrismaModule` (registered
 * once in `AppModule`) — no need to re-import it here either, exactly as
 * `OrganizationModule`'s header notes for its own repositories.
 * =============================================================================
 */
@Module({
  imports: [AuthModule],
  controllers: [OrganizationQueryController],
  providers: [OrganizationQueryRepository, OrganizationQueryService],
})
export class OrganizationQueryModule {}
