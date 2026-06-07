import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { AuditLog } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { AuditService } from './audit.service';

/**
 * AuditController
 * =============================================================================
 * Exposes the two endpoints named in the Phase 0.5 spec, mounted under the
 * global `api` prefix (configured in `main.ts`):
 *
 *   GET /api/audit/entity/:entityType/:entityId — Entity timeline retrieval
 *   GET /api/audit/recent                       — Recent activity (Query audit history)
 *
 * Both are gated behind `@RequirePermissions('governance.audit_view')` — the
 * very permission the Phase 0.3 seed catalogue already defined for exactly
 * this purpose ("View Audit Trails"), granted to ADMIN/CGM/DIRECTOR/PMO_HEAD/
 * VIEWER in `ROLE_PERMISSION_ASSIGNMENTS`. Reusing it here rather than
 * minting a new code is the hybrid permission model working as designed —
 * "view audit trails" was anticipated as a governance capability before this
 * foundation existed to need it, and now it does.
 *
 * `@UseGuards(JwtAuthGuard, PermissionsGuard)` is the same two-guard chain
 * (`authn` then `authz`) every permission-gated route in this codebase uses
 * — see `PermissionsGuard`'s header comment for the division of labour.
 * =============================================================================
 */
@Controller('audit')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  /** Entity timeline retrieval — every recorded event for one specific entity, oldest first. */
  @Get('entity/:entityType/:entityId')
  @RequirePermissions('governance.audit_view')
  async getEntityTimeline(
    @Param('entityType') entityType: string,
    @Param('entityId') entityId: string,
  ): Promise<{ entries: AuditLog[] }> {
    const entries = await this.auditService.getEntityTimeline(entityType, entityId);
    return { entries };
  }

  /**
   * Query audit history — the platform-wide recent-activity feed, newest
   * first. `?limit=` is optional (default 50, capped at 200 by the service —
   * see `AuditService.getRecentActivity` for why).
   */
  @Get('recent')
  @RequirePermissions('governance.audit_view')
  async getRecentActivity(
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ): Promise<{ entries: AuditLog[] }> {
    const entries = await this.auditService.getRecentActivity(limit ?? 50);
    return { entries };
  }
}
