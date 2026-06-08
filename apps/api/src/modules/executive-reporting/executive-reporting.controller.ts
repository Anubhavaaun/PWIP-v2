import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { ExecutiveReportingService } from './executive-reporting.service';
import {
  ExecutiveReportEnvelope,
  ExecutiveSummaryReport,
  PortfolioReport,
  TransferReport,
  WorkforceReport,
} from './executive-reporting.types';

/**
 * ExecutiveReportingController
 * =============================================================================
 *   GET /executive-reporting/executive-summary  — front-door management bundle: organization, portfolio, workforce, transfer, and alert headlines, in one document
 *   GET /executive-reporting/workforce           — resource-gap, pressure, planning-focus-risk, and balancing-opportunity reads, bundled as one workforce report
 *   GET /executive-reporting/transfers            — pipeline counts, approval/rejection rate, aging summary, and transfer trends, bundled as one transfer report
 *   GET /executive-reporting/portfolio            — project-status census, schedule-stress census, workforce-pressure context, and executive alerts, bundled as one portfolio report
 *
 * Routing — flat `executive-reporting/<report>`, the EXACT same "flat,
 * ORGANIZATION-WIDE routes, one shared permission" posture
 * `ExecutiveIntelligenceController`'s own header documents one composition
 * layer down (and `ResourcePlanningController`'s before that): no `:id`
 * subroute exists here either — every one of these four reports is already
 * "the whole document" for its own audience question, each one a reusable,
 * "export-ready" management bundle (see `ExecutiveReportEnvelope`'s header
 * for exactly what "export-ready" means here and why no separate `/export`
 * route exists).
 *
 * Guard chain identical to every gated controller in this codebase —
 * `JwtAuthGuard` (authn) then `PermissionsGuard` (authz); see `SbgController`'s
 * header for the canonical explanation this restates verbatim.
 *
 * === PERMISSIONS — "Reuse existing permissions whenever possible. Do not
 * create new permissions unless implementation becomes blocked" ===
 * Gated `organization-query.read`, and ONLY `organization-query.read` — the
 * SAME permission `ExecutiveIntelligenceController` carries, chosen for the
 * SAME reason, generalized one composition hop further still: every figure
 * this layer surfaces is composed EXCLUSIVELY from `ExecutiveIntelligence
 * Service.getSummary`/`getAlerts` (itself gated `organization-query.read`),
 * `ResourceGapService.getSummary`, `ResourcePlanningService.getSummary`/
 * `getPressure`/`getPlanningFocusRisk`/`getBalancingOpportunities`,
 * `TransferIntelligenceQueryService.getPipeline`/`getSummary`/`getAging`/
 * `getSourceDestinationAnalytics`, `CalculatedMetricsService.
 * getScheduleMetric`, and `ProjectService.findAll` — EVERY one of which is
 * ALREADY exposed, in full, to anyone holding `organization-query.read` (the
 * Executive Intelligence, Resource Gap, Resource Planning, and Organization
 * Query routes all carry it; `transfer.read` and `organization-query.read`
 * are, per `ExecutiveIntelligenceController`'s own header, granted to the
 * IDENTICAL six roles). A caller who can already reach every source view this
 * layer composes over gains no new visibility from seeing them re-bundled
 * into a report — the SAME "no new visibility, no new permission" reasoning
 * `ExecutiveIntelligenceController` documents, restated here one composition
 * layer further out. No implementation was blocked; ZERO new permission
 * codes were required.
 *
 * AUDIT — NO `@AuditAction(...)` on any route, for the identical "read-only
 * layer, nothing to audit" posture every sibling composing controller in this
 * lineage documents (Phases 1.3/3.2/4.1/4.2/5.1, restated verbatim here):
 * every route is a `GET` over an aggregation computed fresh on each call,
 * persisting nowhere, mutating nothing. The spec's own framing — "This phase
 * is read-only. No mutations. No workflow actions. No approval logic." —
 * names the identical posture this whole lineage already established.
 * =============================================================================
 */
@Controller('executive-reporting')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ExecutiveReportingController {
  constructor(private readonly executiveReportingService: ExecutiveReportingService) {}

  @Get('executive-summary')
  @RequirePermissions('organization-query.read')
  async getExecutiveSummary(): Promise<ExecutiveReportEnvelope<ExecutiveSummaryReport>> {
    return this.executiveReportingService.getExecutiveSummaryReport();
  }

  @Get('workforce')
  @RequirePermissions('organization-query.read')
  async getWorkforce(): Promise<ExecutiveReportEnvelope<WorkforceReport>> {
    return this.executiveReportingService.getWorkforceReport();
  }

  @Get('transfers')
  @RequirePermissions('organization-query.read')
  async getTransfers(): Promise<ExecutiveReportEnvelope<TransferReport>> {
    return this.executiveReportingService.getTransferReport();
  }

  @Get('portfolio')
  @RequirePermissions('organization-query.read')
  async getPortfolio(): Promise<ExecutiveReportEnvelope<PortfolioReport>> {
    return this.executiveReportingService.getPortfolioReport();
  }
}
