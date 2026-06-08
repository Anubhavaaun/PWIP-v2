import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { TransferRequest, TransferStatusTransition } from '@prisma/client';
import { AuthenticatedUser } from '../../auth/auth.service';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator';
import { AuditAction } from '../../audit/decorators/audit-action.decorator';
import { CreateTransferRequestDto, TransferTransitionDto } from './dto/transfer-request.dto';
import { TransferRequestService } from './transfer-request.service';

/**
 * TransferRequestController
 * =============================================================================
 *   GET  /organization/transfer-requests                      — list (?employeeId&sourcePoolId&destinationPoolId&status)
 *   GET  /organization/transfer-requests/:id                  — single record
 *   GET  /organization/transfer-requests/:id/status-transitions — lifecycle history (oldest-first)
 *   POST /organization/transfer-requests                      — create (status: DRAFT)        (transfer.initiate)
 *   POST /organization/transfer-requests/:id/transition       — lifecycle transition           (see PERMISSIONS below)
 *
 * Same authn-then-authz guard chain as `ProjectController`/`ProjectFinancial
 * Controller` — `@UseGuards(JwtAuthGuard, PermissionsGuard)` at the class
 * level, `@RequirePermissions(...)` per route. Flat `organization/<plural-
 * entity>` routing with `?employeeId=`/`?status=` query filtering — the same
 * "no nested-resource precedent" posture `ProjectFinancialController`'s
 * header documents (mirrors `AllocationController`'s `?employeeId&projectId`).
 *
 * === PERMISSIONS — Architectural Rule 4 evaluation (no new permissions) ===
 * The approved Phase 3.1 design review concluded the FOUR existing
 * `transfer.*` permissions fully cover this controller's surface — see that
 * review's §6 for the complete reasoning. Mapped here:
 *
 *   - `findAll`/`findOne`/`getStatusTransitions` → `transfer.read`
 *     (universally granted — ADMIN, CGM, DIRECTOR, PMO_HEAD, PLANNER, VIEWER)
 *   - `create` (request + submit-from-DRAFT, both via `transfer.initiate`'s
 *     "start/own a transfer request" authority — see `transition` below for
 *     why SUBMIT and CANCEL share this same permission with CREATE)
 *     → `transfer.initiate` (ADMIN, PMO_HEAD, PLANNER)
 *   - `transition` → permission depends on the TARGET, decided inside
 *     `TransferRequestService`'s caller (this controller) by inspecting
 *     `dto.targetStatus`:
 *       • `SUBMITTED`/`CANCELLED` — the SAME actor managing their own
 *         request's lifecycle (start it, withdraw it) → `transfer.initiate`
 *         (the design review's reasoned EXTENSION of this permission's
 *         scope — "the actor who can start a request can also withdraw it,"
 *         not a new `transfer.cancel` grant; see §6 for the full "why not a
 *         new permission" justification)
 *       • `APPROVED` → `transfer.approve` (ADMIN, CGM, DIRECTOR)
 *       • `REJECTED` → `transfer.reject` (catalogued; assignment corrected
 *         to CGM/DIRECTOR alongside `.approve` in this phase's seed update —
 *         see `seed.ts`'s `ROLE_PERMISSION_ASSIGNMENTS` comment for the gap
 *         this closes)
 *
 * Because `PermissionsGuard`/`@RequirePermissions` is a single, route-level,
 * AND-of-codes gate — and the correct code for `transition` varies by
 * REQUEST BODY, not by route — the guard alone cannot express this split.
 * `transitionPermissionFor(...)` resolves the right code from `targetStatus`
 * and `TransferRequestService.assertTransitionAllowed` is NOT a separate
 * service method; instead this controller performs the lookup BEFORE
 * delegating, throwing the same `ForbiddenException` shape `PermissionsGuard`
 * itself would for a missing code — see `transition`'s body. This keeps
 * `PermissionsGuard` doing what it always does (gate on `transfer.read` as
 * the FLOOR — every transitioner must, at minimum, be able to read transfers)
 * while the body-dependent refinement happens in the one place that has
 * already parsed the body. No new guard shape invented — `RequirePermissions`
 * remains the single source of "what permission codes exist and gate what."
 *
 * AUDIT: `create` carries `@AuditAction('TRANSFER_REQUESTED', { entityType:
 * 'Transfer' })` — extending the `<ENTITY>_<VERB>` vocabulary established by
 * `PROJECT_CREATE`/`EMPLOYEE_CREATE`/`ALLOCATION_CREATE`, and DELIBERATELY
 * omitting `entityIdParam` for the exact reason those three omit it too:
 * `AuditInterceptor.resolveEntity`'s own header documents that a creation
 * route has "no id in its path yet", so any `entityIdParam` naming a
 * non-existent route param (this route is `POST /transfer-requests` — no
 * `:id` segment) would silently fall through to the SAME actor-id fallback
 * as omitting it altogether, just less honestly. (The decorator's literal
 * `@AuditAction('TRANSFER_APPROVED', { entityType: 'Transfer', entityIdParam:
 * 'transferId' })` doc-comment example documents the OTHER case — a route
 * that genuinely carries `:transferId` — not this one; `transition` below,
 * which DOES have `:id` in its path, is where that shape would apply, and it
 * deliberately reaches for a different tool — see next paragraph.) Verified
 * live: `POST /transfer-requests` records `TRANSFER_REQUESTED` with
 * `entityId = <actor's user id>`, identically to how `PROJECT_CREATE`/
 * `EMPLOYEE_CREATE`/`ALLOCATION_CREATE` already behave — a pre-existing,
 * documented codebase limitation for creation-route audit entries, not a
 * regression this phase introduces or could fix without touching shared
 * `AuditInterceptor` machinery well outside Phase 3.1's scope.
 *
 * `transition` carries NO `@AuditAction(...)` — like `ProjectController`'s,
 * it records `TRANSFER_<TARGET>` via a DIRECT `auditService.record(...)`
 * call inside `TransferRequestService.transition`, to carry the rich
 * `{ fromStatus, toStatus, reason }` metadata no decorator can express AND
 * to stamp the correct `entityId` (`:id` IS present and correct on this
 * route — `auditService.record` is given it directly, sidestepping
 * `resolveEntity`'s param-name guesswork entirely; see that method's header).
 * =============================================================================
 */
const TRANSITION_PERMISSION_BY_TARGET: Record<string, string> = {
  SUBMITTED: 'transfer.initiate',
  CANCELLED: 'transfer.initiate',
  APPROVED: 'transfer.approve',
  REJECTED: 'transfer.reject',
};

@Controller('organization/transfer-requests')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TransferRequestController {
  constructor(private readonly transferRequestService: TransferRequestService) {}

  @Get()
  @RequirePermissions('transfer.read')
  async findAll(
    @Query('employeeId') employeeId?: string,
    @Query('sourcePoolId') sourcePoolId?: string,
    @Query('destinationPoolId') destinationPoolId?: string,
    @Query('status') status?: string,
  ): Promise<{ transferRequests: TransferRequest[] }> {
    const transferRequests = await this.transferRequestService.findAll({
      employeeId,
      sourcePoolId,
      destinationPoolId,
      status,
    });
    return { transferRequests };
  }

  @Get(':id')
  @RequirePermissions('transfer.read')
  async findOne(@Param('id') id: string): Promise<TransferRequest> {
    return this.transferRequestService.findById(id);
  }

  @Get(':id/status-transitions')
  @RequirePermissions('transfer.read')
  async getStatusTransitions(@Param('id') id: string): Promise<{ statusTransitions: TransferStatusTransition[] }> {
    const statusTransitions = await this.transferRequestService.getStatusTransitions(id);
    return { statusTransitions };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('transfer.initiate')
  @AuditAction('TRANSFER_REQUESTED', { entityType: 'Transfer' })
  async create(
    @Body() dto: CreateTransferRequestDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TransferRequest> {
    return this.transferRequestService.create(dto, { id: user.id, username: user.username });
  }

  /**
   * `targetStatus`-dependent permission resolution — see class header
   * "PERMISSIONS" for the full rationale. `RequirePermissions('transfer.read')`
   * on the route guarantees a FLOOR (every transitioner can, at minimum, read
   * transfers — the same universally-granted permission every other route on
   * this controller requires); this explicit check then layers the
   * target-specific requirement on top, throwing the EXACT SAME
   * `ForbiddenException(string)` shape `PermissionsGuard` itself throws (see
   * its `Missing required permission: <code>` message) — so a caller sees no
   * difference between "the guard rejected you" and "the body-dependent
   * check rejected you": one consistent 403 contract either way, with no new
   * error shape invented.
   *
   * `TRANSITION_PERMISSION_BY_TARGET` has no entry for an unrecognised
   * `targetStatus` — such a value reaches `WorkflowService.validateTransition`
   * unobstructed and is rejected there with the proper `409` (current/
   * requested/allowed states), exactly the layering `TransitionDto`'s own
   * doc-comment describes ("rejecting an unrecognised target is
   * `validateTransition`'s job... not this layer's"). This permission check
   * only ever narrows an otherwise-legal target to the right actor — it
   * never substitutes for workflow validation.
   */
  @Post(':id/transition')
  @RequirePermissions('transfer.read')
  async transition(
    @Param('id') id: string,
    @Body() dto: TransferTransitionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TransferRequest> {
    const requiredPermission = TRANSITION_PERMISSION_BY_TARGET[dto.targetStatus];
    if (requiredPermission && !user.permissions.includes(requiredPermission)) {
      throw new ForbiddenException(`Missing required permission: ${requiredPermission}`);
    }

    return this.transferRequestService.transition(id, dto.targetStatus, { id: user.id, username: user.username }, dto.reason);
  }
}
