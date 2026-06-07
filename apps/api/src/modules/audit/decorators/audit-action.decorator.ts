import { applyDecorators, SetMetadata } from '@nestjs/common';

/**
 * Reflector metadata keys used by `AuditInterceptor`. Exported so the
 * interceptor and decorator stay in lockstep without magic strings
 * duplicated between them — mirrors `PERMISSIONS_METADATA_KEY`/
 * `RequirePermissions` (Phase 0.3) and `FEATURE_FLAG_METADATA_KEY`/
 * `RequireFeatureFlag` (Phase 0.4).
 */
export const AUDIT_ACTION_METADATA_KEY = 'pwip:audit-action';
export const AUDIT_ACTION_OPTIONS_METADATA_KEY = 'pwip:audit-action-options';

export interface AuditActionOptions {
  /**
   * What kind of thing this action happened to — e.g. `"Project"`,
   * `"Transfer"`. When omitted, the interceptor treats the *acting user
   * themselves* as the entity (`entityType: 'User'`, `entityId: actor.id`)
   * — the right default for identity-centric actions like `USER_LOGIN`,
   * where there is no other natural subject.
   */
  entityType?: string;
  /**
   * The name of the route parameter holding the acted-upon entity's id —
   * e.g. `'projectId'` for a route declared `@Put(':projectId')`. Defaults
   * to `'id'`, the overwhelmingly common REST convention. Only consulted
   * when `entityType` is provided — see above.
   */
  entityIdParam?: string;
}

/**
 * @AuditAction(action, options?)
 * =============================================================================
 * The **`@AuditAction()`** decorator named in the Phase 0.5 spec — declares
 * that a successful call to a route should produce an audit record, for
 * `AuditInterceptor` to create automatically:
 *
 *   @Post('login')
 *   @AuditAction('USER_LOGIN')
 *   login() { ... }
 *   // → records { entityType: 'User', entityId: <actor.id>, action: 'USER_LOGIN' }
 *   //   (no `entityType` given ⇒ the actor *is* the entity — see `AuditActionOptions`)
 *
 *   @Patch(':id')
 *   @AuditAction('PROJECT_UPDATE', { entityType: 'Project' })
 *   update(@Param('id') id: string) { ... }
 *   // → records { entityType: 'Project', entityId: <route param `id`>, action: 'PROJECT_UPDATE' }
 *
 *   @Post(':transferId/approve')
 *   @AuditAction('TRANSFER_APPROVED', { entityType: 'Transfer', entityIdParam: 'transferId' })
 *   approve(@Param('transferId') transferId: string) { ... }
 *
 * This is the **declarative, convention-based** half of "Audit Event
 * Recording" — it answers "log that *this kind of thing* happened, to *the
 * entity named by this route*" purely from request shape, with zero
 * business-module code. It deliberately cannot express richer context (e.g.
 * "record the *before* and *after* values of this update") — that is what
 * `AuditService.record(...)` direct calls are for, and business modules will
 * reach for them when they have entity-specific detail an interceptor could
 * never infer from the request alone. The two are complementary, not
 * competing: this decorator covers the common "log that it happened" case
 * with no code; `AuditService.record(...)` covers the "log *exactly what
 * changed*" case with one call.
 *
 * Routes with no `@AuditAction(...)` are left completely untouched by
 * `AuditInterceptor` — opt-in per route, exactly like `@RequirePermissions`/
 * `@RequireFeatureFlag`.
 * =============================================================================
 */
export function AuditAction(action: string, options?: AuditActionOptions) {
  return applyDecorators(
    SetMetadata(AUDIT_ACTION_METADATA_KEY, action),
    SetMetadata(AUDIT_ACTION_OPTIONS_METADATA_KEY, options ?? {}),
  );
}
