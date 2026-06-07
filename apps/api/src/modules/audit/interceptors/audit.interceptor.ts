import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuthenticatedUser } from '../../auth/auth.service';
import {
  AUDIT_ACTION_METADATA_KEY,
  AUDIT_ACTION_OPTIONS_METADATA_KEY,
  AuditActionOptions,
} from '../decorators/audit-action.decorator';
import { AuditService } from '../audit.service';

/**
 * AuditInterceptor
 * =============================================================================
 * The **Audit Event Recording** mechanism named in the Phase 0.5 spec —
 * watches for `@AuditAction(...)` metadata and, when a decorated handler
 * *succeeds*, records the declared event automatically via `AuditService`.
 *
 * Registered globally (`APP_INTERCEPTOR` in `AuditModule` — see its header
 * comment for why this is a deliberate departure from the per-route
 * `@UseGuards(...)` shape `PermissionsGuard`/`FeatureFlagGuard` use): a
 * missed `@UseInterceptors(AuditInterceptor)` would silently produce *no
 * audit record at all* — a far worse failure mode for compliance-relevant
 * tooling than a missed authorization guard (which a security review would
 * at least have a chance of catching). Global registration means
 * `@AuditAction(...)` alone is always sufficient.
 *
 * Routes with no `@AuditAction(...)` metadata pass through with zero
 * overhead beyond one `Reflector` lookup — this interceptor does nothing
 * unless explicitly told to.
 *
 * Three deliberate safety properties, all worth calling out explicitly:
 *
 *   1. **Records on success only.** Recording happens in `tap`'s success
 *      channel — a thrown exception never produces a misleading "this
 *      succeeded" record. (Failure-path auditing — e.g. `LOGIN_FAILED` — is
 *      a richer, action-specific concern business modules can implement via
 *      direct `AuditService.record(...)` calls in their own catch blocks;
 *      baking it into this generic interceptor would force a one-size
 *      failure vocabulary onto every module.)
 *
 *   2. **Never fails the request.** Audit recording is wrapped in its own
 *      `catch` and merely logged on error — a transient audit-write failure
 *      must never be the reason a user-facing request fails. An audit trail
 *      that can crash the system it observes would be worse than no audit
 *      trail at all.
 *
 *   3. **Fire-and-forget, off the response path.** The recording promise is
 *      intentionally not awaited inside `tap` — the response is returned to
 *      the caller the moment the handler completes, not after a database
 *      round trip the caller has no stake in. (`void` + `.catch(...)` is the
 *      explicit, lint-clean way to say "deliberately not awaited.")
 * =============================================================================
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly auditService: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const action = this.reflector.getAllAndOverride<string | undefined>(AUDIT_ACTION_METADATA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No @AuditAction(...) on this route — nothing for this interceptor to record.
    if (!action) {
      return next.handle();
    }

    const options =
      this.reflector.getAllAndOverride<AuditActionOptions | undefined>(AUDIT_ACTION_OPTIONS_METADATA_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? {};

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser | undefined;

    return next.handle().pipe(
      tap(() => {
        // Deliberately not awaited — see safety property 3 in the class header.
        void this.recordSafely(action, options, request, user);
      }),
    );
  }

  /** Resolves entityType/entityId from the route per `AuditActionOptions`' conventions, then records — swallowing (and logging) any failure. See safety property 2 in the class header for why this never throws. */
  private async recordSafely(
    action: string,
    options: AuditActionOptions,
    request: { params?: Record<string, unknown> },
    user: AuthenticatedUser | undefined,
  ): Promise<void> {
    try {
      const { entityType, entityId } = this.resolveEntity(options, request, user);

      await this.auditService.record({
        entityType,
        entityId,
        action,
        actor: user ? { id: user.id, username: user.username } : null,
      });
    } catch (error) {
      // Best-effort by design — a broken audit write must never break the
      // request it is observing (see safety property 2 in the class header).
      this.logger.warn(
        `Failed to record audit action '${action}': ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Derives `{ entityType, entityId }` purely from request shape:
   *   - No `entityType` declared  → the actor *is* the entity (`'User'`, `actor.id`)
   *   - `entityType` declared     → `entityId` comes from the named route param
   *                                 (`entityIdParam`, defaulting to the `'id'` convention),
   *                                 falling back to the actor's id if the param is absent
   *                                 (e.g. a creation route with no id in its path yet)
   */
  private resolveEntity(
    options: AuditActionOptions,
    request: { params?: Record<string, unknown> },
    user: AuthenticatedUser | undefined,
  ): { entityType: string; entityId: string } {
    if (!options.entityType) {
      return { entityType: 'User', entityId: user?.id ?? 'unknown' };
    }

    const paramName = options.entityIdParam ?? 'id';
    const paramValue = request.params?.[paramName];
    const entityId = paramValue !== undefined && paramValue !== null ? String(paramValue) : (user?.id ?? 'unknown');

    return { entityType: options.entityType, entityId };
  }
}
