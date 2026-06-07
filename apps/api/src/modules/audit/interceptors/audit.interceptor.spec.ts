import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { of, throwError } from 'rxjs';
import { AuthenticatedUser } from '../../auth/auth.service';
import {
  AUDIT_ACTION_METADATA_KEY,
  AUDIT_ACTION_OPTIONS_METADATA_KEY,
  AuditActionOptions,
} from '../decorators/audit-action.decorator';
import { AuditService } from '../audit.service';
import { AuditInterceptor } from './audit.interceptor';

/**
 * AuditInterceptor — unit tests
 * =============================================================================
 * Mirrors `feature-flag.guard.spec.ts` (Phase 0.4) in shape and intent — the
 * authoritative proof, for the Phase 0.5 validation checklist, that the
 * **Audit Event Recording** mechanism:
 *   - passes routes through untouched (and never calls `AuditService`) when
 *     no `@AuditAction(...)` is declared
 *   - records on the *success* channel only — using the actor-is-the-entity
 *     convention when no `entityType` is declared, and the named route param
 *     when one is
 *   - never fails the observed request, even when recording itself throws
 *     (best-effort, swallow-and-log — see the class header's safety property 2)
 *   - never records when the underlying handler *throws* (records on success
 *     only — safety property 1)
 *
 * `Reflector` and `AuditService` are mocked — no live database, HTTP server,
 * or JWTs required (see the Phase 0.2-0.4 environment notes on PostgreSQL
 * availability, which apply identically here).
 * =============================================================================
 */
describe('AuditInterceptor', () => {
  let interceptor: AuditInterceptor;
  let reflector: { getAllAndOverride: jest.Mock };
  let auditService: { record: jest.Mock };

  const AUTHENTICATED_USER: AuthenticatedUser = {
    id: 'user-1',
    username: 'planner.dev',
    email: 'planner@pwip.local',
    isActive: true,
    roles: ['PLANNER'],
    permissions: ['project.read'],
  };

  beforeEach(async () => {
    reflector = { getAllAndOverride: jest.fn() };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuditInterceptor,
        { provide: Reflector, useValue: reflector },
        { provide: AuditService, useValue: auditService },
      ],
    }).compile();

    interceptor = moduleRef.get(AuditInterceptor);
  });

  /** Builds a minimal fake `ExecutionContext` carrying the given `request.user`/`request.params`. */
  function buildContext(user: AuthenticatedUser | undefined, params: Record<string, unknown> = {}): ExecutionContext {
    const request = { user, params };
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
  }

  /** Configures `reflector.getAllAndOverride` to return the metadata an `@AuditAction(...)`-decorated route would carry. */
  function mockRouteMetadata(action: string | undefined, options?: AuditActionOptions) {
    reflector.getAllAndOverride.mockImplementation((key: string) => {
      if (key === AUDIT_ACTION_METADATA_KEY) return action;
      if (key === AUDIT_ACTION_OPTIONS_METADATA_KEY) return options ?? {};
      return undefined;
    });
  }

  /** A `CallHandler` whose `handle()` emits the given value (success channel). */
  function successHandler(value: unknown = { ok: true }): CallHandler {
    return { handle: () => of(value) };
  }

  /** A `CallHandler` whose `handle()` errors (the route handler threw). */
  function failingHandler(error: unknown = new Error('handler failed')): CallHandler {
    return { handle: () => throwError(() => error) };
  }

  /** Drains an Observable to completion/error, the way Nest's pipeline would, so `tap`'s side effects actually run. */
  function drain(observable: ReturnType<CallHandler['handle']>): Promise<void> {
    return new Promise((resolve, reject) => {
      observable.subscribe({ next: () => undefined, error: () => resolve(), complete: () => resolve() });
      // Both branches resolve — this helper only cares that the pipeline ran, not which channel it took. Tests assert behaviour via the mocks, not via this helper's resolution.
      void reject;
    });
  }

  it('passes the request through untouched and never calls AuditService when no @AuditAction(...) is declared', async () => {
    mockRouteMetadata(undefined);
    const handler = successHandler({ ok: true });

    const result$ = interceptor.intercept(buildContext(AUTHENTICATED_USER), handler);
    await drain(result$);

    expect(auditService.record).not.toHaveBeenCalled();
  });

  it('records using the actor-is-the-entity convention when no entityType is declared (e.g. @AuditAction("USER_LOGIN"))', async () => {
    mockRouteMetadata('USER_LOGIN');
    const handler = successHandler({ accessToken: 'jwt' });

    await drain(interceptor.intercept(buildContext(AUTHENTICATED_USER), handler));
    // recordSafely is fire-and-forget — flush the microtask queue so its awaited call lands.
    await Promise.resolve();
    await Promise.resolve();

    expect(auditService.record).toHaveBeenCalledWith({
      entityType: 'User',
      entityId: AUTHENTICATED_USER.id,
      action: 'USER_LOGIN',
      actor: { id: AUTHENTICATED_USER.id, username: AUTHENTICATED_USER.username },
    });
  });

  it('records against the declared entityType, reading entityId from the named route param', async () => {
    mockRouteMetadata('PROJECT_UPDATE', { entityType: 'Project', entityIdParam: 'projectId' });
    const handler = successHandler({ id: 'project-9' });

    await drain(interceptor.intercept(buildContext(AUTHENTICATED_USER, { projectId: 'project-9' }), handler));
    await Promise.resolve();
    await Promise.resolve();

    expect(auditService.record).toHaveBeenCalledWith({
      entityType: 'Project',
      entityId: 'project-9',
      action: 'PROJECT_UPDATE',
      actor: { id: AUTHENTICATED_USER.id, username: AUTHENTICATED_USER.username },
    });
  });

  it('falls back to the default "id" route param when entityIdParam is not given', async () => {
    mockRouteMetadata('TRANSFER_APPROVED', { entityType: 'Transfer' });
    const handler = successHandler({ ok: true });

    await drain(interceptor.intercept(buildContext(AUTHENTICATED_USER, { id: 'transfer-1' }), handler));
    await Promise.resolve();
    await Promise.resolve();

    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'Transfer', entityId: 'transfer-1' }),
    );
  });

  it('never records when the underlying handler throws (records on success only — safety property 1)', async () => {
    mockRouteMetadata('PROJECT_UPDATE', { entityType: 'Project' });
    const handler = failingHandler(new Error('validation failed'));

    await drain(interceptor.intercept(buildContext(AUTHENTICATED_USER, { id: 'project-1' }), handler));
    await Promise.resolve();
    await Promise.resolve();

    expect(auditService.record).not.toHaveBeenCalled();
  });

  it('never fails the observed request when AuditService.record itself throws (best-effort, swallow-and-log — safety property 2)', async () => {
    mockRouteMetadata('USER_LOGIN');
    auditService.record.mockRejectedValue(new Error('database unavailable'));
    const handler = successHandler({ accessToken: 'jwt' });

    const emitted: unknown[] = [];
    let errored = false;

    await new Promise<void>((resolve) => {
      interceptor.intercept(buildContext(AUTHENTICATED_USER), handler).subscribe({
        next: (value) => emitted.push(value),
        error: () => {
          errored = true;
          resolve();
        },
        complete: resolve,
      });
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(errored).toBe(false);
    expect(emitted).toEqual([{ accessToken: 'jwt' }]);
    expect(auditService.record).toHaveBeenCalled();
  });

  it('records "System"/unknown identity for an @AuditAction(...) route reached without an authenticated caller', async () => {
    mockRouteMetadata('USER_LOGIN');
    const handler = successHandler({ ok: true });

    await drain(interceptor.intercept(buildContext(undefined), handler));
    await Promise.resolve();
    await Promise.resolve();

    expect(auditService.record).toHaveBeenCalledWith({
      entityType: 'User',
      entityId: 'unknown',
      action: 'USER_LOGIN',
      actor: null,
    });
  });
});
