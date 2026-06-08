import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { ResourcePlanningService } from './resource-planning.service';
import {
  BalancingOpportunitiesReport,
  PlanningFocusRiskReport,
  ResourcePlanningSummary,
  WorkforcePressureReport,
} from './resource-planning.types';

/**
 * ResourcePlanningController
 * =============================================================================
 *   GET /resource-planning/summary                  — organization planning summary (5 named counts + pressure census)
 *   GET /resource-planning/pressure                 — every pool's workforce-pressure read (4-tier census)
 *   GET /resource-planning/planning-focus-risk      — pools short on planning-focus headcount, ranked by severity
 *   GET /resource-planning/balancing-opportunities  — candidate surplus→shortage pairings, ranked by reduction potential
 *
 * Routing — flat `resource-planning/<view>`, the EXACT shape the spec's own
 * "Implement: GET /resource-planning/summary, GET /resource-planning/pressure,
 * ..." names verbatim, and precisely the "four flat, ORGANIZATION-WIDE routes,
 * one shared permission" shape `ResourceGapController`'s own header documents
 * one engine down — no `:id` subroute exists here at all (contrast that
 * controller's `pools/:poolId`): every recommendation type this layer
 * produces is an organization-wide read with no single-subject "detail" view
 * to drill into — a candidate pairing, a risk ranking, a pressure census, and
 * a summary are each already "the whole picture" for their own question.
 *
 * Guard chain identical to every gated controller in this codebase —
 * `JwtAuthGuard` (authn) then `PermissionsGuard` (authz); see `SbgController`'s
 * header for the canonical explanation this restates verbatim.
 *
 * === PERMISSIONS — "Reuse existing permissions whenever possible. Do not
 * introduce new permissions unless implementation becomes blocked" (the
 * spec's explicit instruction, restated verbatim from Phase 4.1) ===
 * Gated `organization-query.read`, and ONLY `organization-query.read` — the
 * SAME permission `ResourceGapController` carries, chosen for the SAME reason,
 * one layer further removed: every figure this layer surfaces — pressure
 * tiers, risk classifications, balancing candidates, summary counts — is
 * computed EXCLUSIVELY from `PoolResourceGap`/`ResourceGapSummary` rows
 * `ResourceGapController` ALREADY exposes to anyone holding `organization-
 * query.read` (`GET /resource-gap/pools`/`GET /resource-gap/summary` — the
 * exact same gate, over data this layer's own constructor injects directly,
 * never re-queries). A caller who can already see every pool's full
 * demand/supply/gap/status breakdown gains no new visibility from seeing
 * those same facts re-expressed as "pressure"/"risk"/"balancing candidates" —
 * inventing a bespoke `resource-planning.*` vocabulary for that would
 * fragment the permission model for no operational gain, the identical
 * "no new codes" reasoning `ResourceGapController`/`CalculatedMetricsController`/
 * `TransferIntelligenceQueryController` all document for their own
 * compositions over already-readable data. `organization-query.read` is ALSO
 * already granted to the same six roles (ADMIN, CGM, DIRECTOR, PMO_HEAD,
 * PLANNER, VIEWER — see the seed's `ROLE_PERMISSIONS`) every sibling read in
 * this lineage requires as its floor — the natural, zero-new-surface choice.
 * No implementation was blocked; ZERO new permission codes were required.
 *
 * AUDIT — NO `@AuditAction(...)` on any route, for the identical "read-only
 * layer, nothing to audit" posture `ResourceGapController`'s header documents,
 * restated here one composition further out: every route is a `GET` over an
 * aggregation this layer computes fresh on each call (by re-deriving from
 * `ResourceGapService`'s own fresh-computed-on-each-call outputs) and persists
 * nowhere. The spec's own framing could not be more explicit: "Read-only
 * intelligence layer. No employee mutations. No transfer creation. No
 * allocation changes. No workflow actions. No automated recommendations
 * execution. Only analysis and recommendations." There is categorically
 * nothing here for an audit trail to record.
 * =============================================================================
 */
@Controller('resource-planning')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ResourcePlanningController {
  constructor(private readonly resourcePlanningService: ResourcePlanningService) {}

  @Get('summary')
  @RequirePermissions('organization-query.read')
  async getSummary(): Promise<ResourcePlanningSummary> {
    return this.resourcePlanningService.getSummary();
  }

  @Get('pressure')
  @RequirePermissions('organization-query.read')
  async getPressure(): Promise<WorkforcePressureReport> {
    return this.resourcePlanningService.getPressure();
  }

  @Get('planning-focus-risk')
  @RequirePermissions('organization-query.read')
  async getPlanningFocusRisk(): Promise<PlanningFocusRiskReport> {
    return this.resourcePlanningService.getPlanningFocusRisk();
  }

  @Get('balancing-opportunities')
  @RequirePermissions('organization-query.read')
  async getBalancingOpportunities(): Promise<BalancingOpportunitiesReport> {
    return this.resourcePlanningService.getBalancingOpportunities();
  }
}
