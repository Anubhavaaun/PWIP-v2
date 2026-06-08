import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ResourceGapController } from './resource-gap.controller';
import { ResourceGapRepository } from './resource-gap.repository';
import { ResourceGapService } from './resource-gap.service';

/**
 * ResourceGapModule
 * =============================================================================
 * Wires the Phase 4.1 "Resource Gap Engine Foundation" — a single
 * Repository → Service → Controller triad, structured as its own top-level
 * module, a sibling of `OrganizationQueryModule`/`TransferIntelligenceQuery
 * Module` — mirroring the "one cohesive read-layer concern, one module"
 * precedent every read-layer module in this codebase establishes (see either
 * header for the fuller "why its own module" reasoning this restates).
 *
 * Carries its OWN `ResourceGapRepository` — the "nothing has yet computed
 * 'demand vs. supply vs. gap, by pool'" shape `TransferIntelligenceQueryModule`
 * documents for an identical reason ("nothing has yet computed 'pipeline
 * counts'... see that service's header for the full 'why a repository, not a
 * façade' architectural justification" — restated here, one domain over: this
 * is a NEW computation over EXISTING rows, not a re-export of an existing one).
 *
 * Imports only `AuthModule` — for `JwtAuthGuard`/`PermissionsGuard`/
 * `@RequirePermissions` (see the controller's header for the guard chain and
 * the "reuse `organization-query.read`, zero new permission codes" posture
 * the spec explicitly mandated). No `OrganizationModule`/`OrganizationQuery
 * Module` import: this engine reads `EmployeePool`/`Employee`/`GradeMaster`/
 * `Allocation` directly via `PrismaService` inside its own repository — the
 * SAME "a query layer reads raw Prisma, even across entities owned by sibling
 * domain modules, rather than injecting their repositories" posture
 * `OrganizationQueryRepository`/`TransferIntelligenceQueryRepository` both
 * document (see `ResourceGapRepository`'s header for the full restatement) —
 * so there is nothing to import FROM either sibling module.
 *
 * No `AuditModule` — mirrors `OrganizationQueryModule`/`TransferIntelligence
 * QueryModule`'s identical "read-only layer, nothing to audit" posture (see
 * either header, or this module's controller's own "AUDIT" section): every
 * route here is a `GET`, and the spec itself states "Read-only. No workforce
 * movement. No transfer creation. No employee mutations. No project mutations."
 *
 * `PrismaService` is available via the global `PrismaModule` — noted here
 * only for the same "no re-import needed" completeness every sibling read-
 * layer module's header observes (`ResourceGapRepository` queries it directly).
 *
 * `exports: [ResourceGapService]` — added for Phase 4.2 ("Resource Planning
 * Intelligence"): `ResourcePlanningModule` composes OVER this engine's already-
 * computed `demand`/`supply`/`gap`/`status` outputs (via `getSummary`/
 * `getPools`) the EXACT way `ProjectIntelligenceQueryModule` composes over
 * `CalculatedMetricsService` — "compose a sibling SERVICE, never re-derive its
 * logic" (see that module's header). Exporting the service, not the
 * repository, mirrors `CalculatedMetricsModule`'s identical choice for the
 * identical reason: the composing aggregate needs the COMPUTED shape, not raw
 * rows it would then have to re-derive itself.
 * =============================================================================
 */
@Module({
  imports: [AuthModule],
  controllers: [ResourceGapController],
  providers: [ResourceGapRepository, ResourceGapService],
  exports: [ResourceGapService],
})
export class ResourceGapModule {}
