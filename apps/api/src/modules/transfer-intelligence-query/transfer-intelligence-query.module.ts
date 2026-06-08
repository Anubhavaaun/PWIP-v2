import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OrganizationModule } from '../organization/organization.module';
import { TransferIntelligenceQueryController } from './transfer-intelligence-query.controller';
import { TransferIntelligenceQueryRepository } from './transfer-intelligence-query.repository';
import { TransferIntelligenceQueryService } from './transfer-intelligence-query.service';

/**
 * TransferIntelligenceQueryModule
 * =============================================================================
 * Wires the Phase 3.2 "Transfer Intelligence & Analytics" read layer — a
 * Repository → Service → Controller triad, structured as its OWN top-level
 * module, a sibling of `OrganizationQueryModule`/`ProjectIntelligenceQueryModule`
 * — mirroring the "one cohesive read-layer concern, one module" precedent
 * both establish (see `ProjectIntelligenceQueryModule`'s header for the
 * fuller "why its own module" reasoning this restates).
 *
 * Unlike `ProjectIntelligenceQueryModule` (a façade with NO repository — see
 * its header for why "nothing existed to query, everything existed to
 * compose" was the wrong shape THERE), this module carries its own
 * `TransferIntelligenceQueryRepository` — because here the inverse is true:
 * nothing has yet computed "pipeline counts," "aging buckets," "per-pool
 * approval tallies," or "approval rate" as first-class figures (see
 * `TransferIntelligenceQueryService`'s header for the full "why a repository,
 * not a façade" architectural justification). This makes the module's SHAPE
 * the Transfer-domain mirror of `OrganizationQueryModule` — "a single
 * cohesive concern... reads across [the domain]'s existing tables but never
 * writes to, nor validates against, any of them" (that module's own words,
 * verbatim-applicable here).
 *
 * Imports:
 *   - `AuthModule`         — `JwtAuthGuard`/`PermissionsGuard`/
 *                            `@RequirePermissions` (see the controller's
 *                            header for the guard chain and the "reuse
 *                            `transfer.read`, zero new permission codes"
 *                            posture the spec explicitly mandated).
 *   - `OrganizationModule` — provides `TransferRequestRepository` directly:
 *     `TransferIntelligenceQueryService.getEmployeeHistory` REUSES its
 *     `findMany({ employeeId })` verbatim for the Employee Transfer History
 *     view's `transferRequests` array (per the spec's explicit "Reuse
 *     Existing Logic: ...TransferRequestRepository" instruction — see that
 *     service's header for exactly where "reuse the existing repository" and
 *     "this layer needs its own bulk-shaped fetch" diverge). `TransferRequest
 *     Repository` is now exported from `OrganizationModule` alongside
 *     `ProjectRepository`/`ProjectService`/etc. — the SAME "exporting the
 *     existing, fully-tested instance is the one-class-of-truth choice"
 *     judgment that module's header documents for each of ITS Phase 2.4/2.5
 *     additions, generalized to a fourth entity's repository for a fourth
 *     composing sibling module.
 *
 * No `AuditModule` — mirrors `OrganizationQueryModule`/
 * `ProjectIntelligenceQueryModule`'s identical "read-only layer, nothing to
 * audit" posture (see either header, or this module's controller's own
 * "AUDIT" section): every route here is a `GET`, and the spec itself states
 * "This phase must remain strictly read-only."
 *
 * `PrismaService` is available via the global `PrismaModule` — noted here
 * only for the same "no re-import needed" completeness every sibling read-
 * layer module's header observes (`TransferIntelligenceQueryRepository`
 * queries it directly — see that class's header for why a query layer reads
 * raw Prisma even across sibling-domain entities).
 *
 * `exports: [TransferIntelligenceQueryService]` — added for Phase 5.1
 * ("Executive Intelligence & Reporting Foundation"): `ExecutiveIntelligence
 * Module` composes OVER this layer's already-computed `getSummary` output
 * (pipeline totals, approval/rejection rates, average approval time) for the
 * cross-domain executive headline — the EXACT "compose a sibling SERVICE,
 * never re-derive its logic" posture `ResourcePlanningModule` documents for
 * `ResourceGapModule`'s identical addition, generalized here to a second
 * composed domain. Exporting the service, not the repository, mirrors every
 * sibling's identical choice: the composing aggregate needs the COMPUTED
 * shape (`TransferIntelligenceSummary`), not raw `TransferRequest` rows it
 * would then have to re-derive pipeline/aging/rate figures from itself.
 * =============================================================================
 */
@Module({
  imports: [AuthModule, OrganizationModule],
  controllers: [TransferIntelligenceQueryController],
  providers: [TransferIntelligenceQueryRepository, TransferIntelligenceQueryService],
  exports: [TransferIntelligenceQueryService],
})
export class TransferIntelligenceQueryModule {}
