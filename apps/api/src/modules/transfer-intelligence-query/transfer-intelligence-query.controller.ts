import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { TransferIntelligenceQueryService } from './transfer-intelligence-query.service';
import {
  EmployeeTransferHistory,
  TransferAgingAnalysis,
  TransferIntelligenceSummary,
  TransferPipelineSummary,
  TransferSourceDestinationAnalytics,
} from './transfer-intelligence-query.types';

/**
 * TransferIntelligenceQueryController
 * =============================================================================
 *   GET /transfer-intelligence/summary                       — org-wide rollup
 *   GET /transfer-intelligence/pipeline                       — counts by status
 *   GET /transfer-intelligence/aging                          — active-request aging
 *   GET /transfer-intelligence/source-destination             — per-pool analytics
 *   GET /transfer-intelligence/employees/:employeeId/history  — one employee's complete transfer timeline
 *
 * Routing — flat `transfer-intelligence/<view>`, exactly the shape the spec's
 * own "Implement routes similar to: GET /transfer-intelligence/summary, ..."
 * lists verbatim (no refinement needed — the spec's suggested naming already
 * IS this codebase's strongest existing convention: `organization-query`'s
 * flat `/organization-query/<view>` siblings, not the project-scoped NESTED
 * shape `ProjectIntelligenceQueryController` uses. The difference is exactly
 * what each domain's data shape demands — see that controller's header:
 * "the Project Intelligence summary FOR project X... is, and only ever will
 * be, a single composed view OF one project." Transfer Intelligence's FIVE
 * views are, by contrast, ORGANIZATION-WIDE aggregates (mirroring
 * `OrganizationQueryController`'s five `organization-query/<view>` reads,
 * field for field) — only `:employeeId/history` is subject-scoped, the one
 * route here that earns a path parameter on the same "no independent identity
 * to look up by an `:id`; it IS the view of that one subject" grounds
 * `ProjectIntelligenceQueryController` documents.
 *
 * Guard chain identical to every gated controller in this codebase —
 * `JwtAuthGuard` (authn) then `PermissionsGuard` (authz); see `SbgController`'s
 * header for the canonical explanation this restates verbatim.
 *
 * === PERMISSIONS — "reuse existing permissions... do not create new
 * permissions unless implementation is blocked" (the spec's explicit
 * instruction, verbatim) ===
 * Gated `transfer.read`, and ONLY `transfer.read` — the SAME "one read
 * permission already covers every view this layer composes FROM" judgment
 * `ProjectIntelligenceQueryController` reaches for `project.read` (see its
 * header: "An 'intelligence summary' is exactly as sensitive as the project
 * record... it is composed FROM"). Every figure surfaced here — pipeline
 * counts, aging, pool aggregates, an employee's request/lifecycle history —
 * is computed exclusively from `TransferRequest`/`TransferStatusTransition`
 * rows ALREADY readable by anyone holding `transfer.read`
 * (`TransferRequestController.findAll`/`findOne`/`getStatusTransitions` — the
 * exact same gate, see that controller's header). A caller who can already
 * read every individual transfer request and its lifecycle trail gains no new
 * visibility from seeing them aggregated, bucketed, or grouped by pool —
 * inventing a bespoke `transfer-intelligence.*` vocabulary for that would
 * fragment the permission model for no operational gain, the identical
 * "no new codes" reasoning `CalculatedMetricsController`/
 * `ProjectIntelligenceQueryController` both document. `transfer.read` is
 * ALSO the universally-granted permission (ADMIN, CGM, DIRECTOR, PMO_HEAD,
 * PLANNER, VIEWER — see `TransferRequestController`'s header) every transfer
 * route already requires as its floor — the natural, zero-new-surface choice.
 * No implementation was blocked; ZERO new permission codes were required.
 *
 * AUDIT — NO `@AuditAction(...)` on any route. Every route here is a `GET`
 * over an aggregation this layer computes fresh on each call and persists
 * nowhere; like `OrganizationQueryController`/`ProjectIntelligenceQueryController`
 * (see either header — "reads are never audited, only writes are"), and the
 * spec's own explicit framing — "This phase must remain strictly read-only…
 * Only analytics, aggregations, dashboards, and history views" — there is
 * categorically nothing here for an audit trail to record.
 * =============================================================================
 */
@Controller('transfer-intelligence')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TransferIntelligenceQueryController {
  constructor(private readonly transferIntelligenceQueryService: TransferIntelligenceQueryService) {}

  @Get('summary')
  @RequirePermissions('transfer.read')
  async getSummary(): Promise<TransferIntelligenceSummary> {
    return this.transferIntelligenceQueryService.getSummary();
  }

  @Get('pipeline')
  @RequirePermissions('transfer.read')
  async getPipeline(): Promise<TransferPipelineSummary> {
    return this.transferIntelligenceQueryService.getPipeline();
  }

  @Get('aging')
  @RequirePermissions('transfer.read')
  async getAging(): Promise<TransferAgingAnalysis> {
    return this.transferIntelligenceQueryService.getAging();
  }

  @Get('source-destination')
  @RequirePermissions('transfer.read')
  async getSourceDestinationAnalytics(): Promise<TransferSourceDestinationAnalytics> {
    return this.transferIntelligenceQueryService.getSourceDestinationAnalytics();
  }

  @Get('employees/:employeeId/history')
  @RequirePermissions('transfer.read')
  async getEmployeeHistory(@Param('employeeId') employeeId: string): Promise<EmployeeTransferHistory> {
    return this.transferIntelligenceQueryService.getEmployeeHistory(employeeId);
  }
}
