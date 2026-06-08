import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { ExecutiveIntelligenceService } from './executive-intelligence.service';
import { ExecutiveAlertsReport, ExecutiveSummary, OrganizationHealthSnapshot, PlanningOutlook } from './executive-intelligence.types';

/**
 * ExecutiveIntelligenceController
 * =============================================================================
 *   GET /executive-intelligence/summary              — cross-domain headline figures (organization, transfers, resource gap, planning)
 *   GET /executive-intelligence/alerts                — every currently-open cross-domain alert, CRITICAL first
 *   GET /executive-intelligence/organization-health   — every pool's utilization × resource-gap × pressure rollup
 *   GET /executive-intelligence/planning-outlook      — bounded "what needs attention soonest" cut of the planning engine
 *
 * Routing — flat `executive-intelligence/<view>`, the EXACT shape the spec's
 * own four named views map onto, and precisely the "flat, ORGANIZATION-WIDE
 * routes, one shared permission" posture `ResourcePlanningController`'s own
 * header documents one composition layer down: no `:id` subroute exists here
 * either — every one of these four reads is already "the whole picture" for
 * its own question (a cross-domain headline, an alert feed, a per-pool
 * rollup, a bounded outlook), with nothing single-subject to drill into that
 * isn't already a click away on the source engine's own, deeper page.
 *
 * Guard chain identical to every gated controller in this codebase —
 * `JwtAuthGuard` (authn) then `PermissionsGuard` (authz); see `SbgController`'s
 * header for the canonical explanation this restates verbatim.
 *
 * === PERMISSIONS — "Reuse existing permissions whenever possible. Do not
 * introduce new permissions unless implementation becomes blocked" ===
 * Gated `organization-query.read`, and ONLY `organization-query.read` — the
 * SAME permission `ResourceGapController`/`ResourcePlanningController` carry,
 * chosen for the SAME reason, generalized one composition hop further: every
 * figure this layer surfaces is composed EXCLUSIVELY from the already-resolved
 * responses of `OrganizationQueryService.getUtilizationSummary`/
 * `getPoolCapacitySummary`, `TransferIntelligenceQueryService.getSummary`,
 * `ResourceGapService.getSummary`/`getPools`, and
 * `ResourcePlanningService.getSummary`/`getPressure`/`getPlanningFocusRisk`/
 * `getBalancingOpportunities` — EVERY one of which is ALREADY exposed, in
 * full, to anyone holding `organization-query.read` (the Resource Gap and
 * Resource Planning routes) or `transfer.read` (the Transfer Intelligence
 * routes). Critically, the seed's `ROLE_PERMISSIONS` grants BOTH codes to the
 * identical six roles — ADMIN, CGM, DIRECTOR, PMO_HEAD, PLANNER, VIEWER — so
 * "holds `organization-query.read`" and "holds `transfer.read`" are, in this
 * codebase, the SAME population; gating this composition on either alone
 * grants no caller new visibility into anything they could not already piece
 * together by visiting all four source dashboards in turn. `organization-
 * query.read` is the natural choice of the two because it is the permission
 * `ResourceGapController`/`ResourcePlanningController` — the two engines this
 * layer composes most heavily (three of its four routes touch at least one of
 * them) — already carry, the identical "a caller who can already see X gains
 * no new visibility from seeing X re-expressed" reasoning
 * `ResourcePlanningController`'s header documents, restated here one
 * composition further out still. No implementation was blocked; ZERO new
 * permission codes were required.
 *
 * AUDIT — NO `@AuditAction(...)` on any route, for the identical "read-only
 * layer, nothing to audit" posture every sibling composing controller in this
 * lineage documents: every route here is a `GET` over an aggregation this
 * layer computes fresh on each call (by re-deriving from four sibling
 * services' own fresh-computed-on-each-call outputs) and persists nowhere.
 * The spec's own framing restates the identical posture established across
 * Phases 1.3/3.2/4.1/4.2: an executive reporting layer that reads, never
 * writes, has categorically nothing for an audit trail to record.
 * =============================================================================
 */
@Controller('executive-intelligence')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ExecutiveIntelligenceController {
  constructor(private readonly executiveIntelligenceService: ExecutiveIntelligenceService) {}

  @Get('summary')
  @RequirePermissions('organization-query.read')
  async getSummary(): Promise<ExecutiveSummary> {
    return this.executiveIntelligenceService.getSummary();
  }

  @Get('alerts')
  @RequirePermissions('organization-query.read')
  async getAlerts(): Promise<ExecutiveAlertsReport> {
    return this.executiveIntelligenceService.getAlerts();
  }

  @Get('organization-health')
  @RequirePermissions('organization-query.read')
  async getOrganizationHealth(): Promise<OrganizationHealthSnapshot> {
    return this.executiveIntelligenceService.getOrganizationHealth();
  }

  @Get('planning-outlook')
  @RequirePermissions('organization-query.read')
  async getPlanningOutlook(): Promise<PlanningOutlook> {
    return this.executiveIntelligenceService.getPlanningOutlook();
  }
}
