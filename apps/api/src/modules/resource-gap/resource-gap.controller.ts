import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { ResourceGapService } from './resource-gap.service';
import { CriticalShortagesReport, PoolResourceGap, ResourceGapSummary } from './resource-gap.types';

/**
 * ResourceGapController
 * =============================================================================
 *   GET /resource-gap/summary       — org-wide demand/supply/gap rollup + status census
 *   GET /resource-gap/pools         — every pool's complete demand/supply/gap analysis
 *   GET /resource-gap/pools/:poolId — one pool's complete demand/supply/gap analysis
 *   GET /resource-gap/critical      — pools whose overall status is CRITICAL_SHORTAGE
 *
 * Routing — flat `resource-gap/<view>`, exactly the shape the spec's own
 * "Implement: GET /resource-gap/summary, GET /resource-gap/pools, ..." names
 * verbatim, and precisely the established "five flat, ORGANIZATION-WIDE
 * routes... static sidebar entries, gated by one shared permission" shape
 * `TransferIntelligenceQueryController`'s header documents for its own
 * identically-flat sibling — generalized here to FOUR routes, three
 * organization-wide and one (`:poolId`) subject-scoped on exactly the same
 * "no independent identity to look up by an `:id`; it IS the view of that one
 * subject" grounds `ProjectIntelligenceQueryController`/
 * `TransferIntelligenceQueryController.getEmployeeHistory` both document.
 *
 * Guard chain identical to every gated controller in this codebase —
 * `JwtAuthGuard` (authn) then `PermissionsGuard` (authz); see `SbgController`'s
 * header for the canonical explanation this restates verbatim.
 *
 * === PERMISSIONS — "Reuse existing permissions whenever possible. Do not
 * introduce new permissions unless implementation becomes blocked" (the
 * spec's explicit instruction, verbatim) ===
 * Gated `organization-query.read`, and ONLY `organization-query.read` — the
 * SAME "one read permission already covers every view this layer composes
 * FROM" judgment `OrganizationQueryController` reaches for its own five views,
 * and `TransferIntelligenceQueryController`/`ProjectIntelligenceQueryController`
 * each reach for `transfer.read`/`project.read` (see either header for the
 * identical "an intelligence read is exactly as sensitive as the records it
 * is composed FROM" reasoning this restates one domain over).
 *
 * Every figure this engine surfaces — demand, supply, gap, status, at the
 * pool or organization level — is computed EXCLUSIVELY from `EmployeePool`/
 * `ZIC`/`Employee`/`GradeMaster`/`Allocation` rows ALREADY readable by anyone
 * holding `organization-query.read` (`OrganizationQueryController.getTree`/
 * `getPoolCapacity`/`getEmployeeAllocation` — the exact same gate, over the
 * exact same five entities `organizational-backbone.prisma`'s header names as
 * "every future intelligence module's" foundation, this one included). A
 * caller who can already read every pool's capacity, every employee's grade
 * and allocations, and the full org tree gains no new visibility from seeing
 * those same facts re-expressed as "demand vs. supply vs. gap" — inventing a
 * bespoke `resource-gap.*` vocabulary for that would fragment the permission
 * model for no operational gain, the identical "no new codes" reasoning
 * `CalculatedMetricsController`/`TransferIntelligenceQueryController` both
 * document for their own compositions over already-readable data.
 * `organization-query.read` is ALSO already granted to the same six roles
 * (ADMIN, CGM, DIRECTOR, PMO_HEAD, PLANNER, VIEWER — see the seed's
 * `ROLE_PERMISSIONS`) every one of those sibling reads requires as its floor —
 * the natural, zero-new-surface choice. No implementation was blocked; ZERO
 * new permission codes were required.
 *
 * AUDIT — NO `@AuditAction(...)` on any route. Every route here is a `GET`
 * over an aggregation this layer computes fresh on each call and persists
 * nowhere — the identical "reads are never audited, only writes are" posture
 * `OrganizationQueryController`/`TransferIntelligenceQueryController` both
 * document, and the spec's own explicit framing: "Read-only. No workforce
 * movement. No transfer creation. No employee mutations. No project
 * mutations." There is categorically nothing here for an audit trail to record.
 * =============================================================================
 */
@Controller('resource-gap')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ResourceGapController {
  constructor(private readonly resourceGapService: ResourceGapService) {}

  @Get('summary')
  @RequirePermissions('organization-query.read')
  async getSummary(): Promise<ResourceGapSummary> {
    return this.resourceGapService.getSummary();
  }

  @Get('pools')
  @RequirePermissions('organization-query.read')
  async getPools(): Promise<{ pools: PoolResourceGap[] }> {
    const pools = await this.resourceGapService.getPools();
    return { pools };
  }

  @Get('critical')
  @RequirePermissions('organization-query.read')
  async getCritical(): Promise<CriticalShortagesReport> {
    return this.resourceGapService.getCritical();
  }

  /**
   * `pools/:poolId` — a path-param subroute of `pools`, not a sibling of
   * `summary`/`critical` at the controller's own top level (the spec's own
   * `GET /resource-gap/pools/:poolId` naming, verbatim). No registration-order
   * hazard exists here the way it would for a flat `:poolId` at the
   * controller's root: `pools` (this literal segment) and `critical`/`summary`
   * (distinct first-segment literals) never compete for the same path position
   * Nest's router would otherwise have to disambiguate by declaration order.
   */
  @Get('pools/:poolId')
  @RequirePermissions('organization-query.read')
  async getPoolById(@Param('poolId') poolId: string): Promise<PoolResourceGap> {
    return this.resourceGapService.getPoolById(poolId);
  }
}
