import { Injectable, Logger } from '@nestjs/common';
import { AuditLog } from '@prisma/client';
import { AuditRepository } from './audit.repository';

/** The minimal actor identity an audit record needs — deliberately a structural subset of `AuthenticatedUser`, not the type itself, so this service has no compile-time dependency on the Auth module's shapes (only `AuditInterceptor`, which already sits beside `AuthenticatedUser`, narrows down to this). */
export interface AuditActor {
  id: string;
  username: string;
}

/** Parameters for recording one audit event — the **Create audit record** capability named in the spec. */
export interface RecordAuditEventParams {
  /** What kind of thing this event happened to — e.g. `"Project"`, `"Transfer"`, `"User"`. Free-form by design (see the schema's Phase 0.5 header comment). */
  entityType: string;
  /** The identifier of that thing — e.g. a project's UUID. Free-form by design — never FK'd, so the trail survives the entity's own lifecycle. */
  entityId: string;
  /** What happened — e.g. `"USER_LOGIN"`, `"PROJECT_UPDATE"`, `"TRANSFER_APPROVED"`. Conventionally `SCREAMING_SNAKE_CASE`, matching the `@AuditAction(...)` examples in the spec, but not enforced — workflow-shaped modules will need their own vocabularies, exactly as `Permission.action` does (Phase 0.3). */
  action: string;
  /** Who did it — `null`/omitted for system-initiated events (scheduled jobs, automated recalculations) that have no human actor. Captured as `{ id, username }` so the repository can denormalize both onto the record (see its header comment for why). */
  actor?: AuditActor | null;
  /** Free-form action-specific context — before/after values, decision notes, request parameters, … Stored verbatim as `metadataJson`. */
  metadata?: Record<string, unknown> | null;
}

/**
 * AuditService
 * =============================================================================
 * The **Audit Service** named in the Phase 0.5 spec — the single
 * orchestration point above `AuditRepository`, exposing exactly the three
 * capabilities the spec names:
 *
 *   - `record`              → **Create audit record**
 *   - `getEntityTimeline`   → **Entity timeline retrieval**
 *   - `getRecentActivity`   → **Query audit history** (platform-wide feed)
 *
 * `record(...)` is the landing point for *every* path that produces an audit
 * entry — both the declarative `@AuditAction(...)` + `AuditInterceptor` route
 * (Phase 0.5's "Audit Event Recording" capability, for the common case of
 * "log that this happened") and any future business module's direct calls
 * (for entity-specific context an interceptor cannot infer on its own — e.g.
 * "record the *before* and *after* values of this project update"). Keeping
 * one entry point — rather than letting callers write `AuditRepository`
 * directly — is what makes it possible to add cross-cutting policy later
 * (redaction rules, sampling, async/queued writes, …) in exactly one place.
 *
 * Deliberately thin otherwise: it does not interpret `action` codes, does
 * not validate `entityType` against a registry, and does not require an
 * actor — an audit foundation that is opinionated about what business
 * modules are allowed to record would be the tail wagging the dog. Its job
 * is to record faithfully and retrieve reliably; *what* gets recorded is
 * each call site's responsibility.
 * =============================================================================
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly auditRepository: AuditRepository) {}

  /** Create audit record — appends one immutable entry. Never throws on its own account (see `AuditInterceptor` for why best-effort recording matters); validation failures from Prisma still propagate, since a *malformed* record is a programmer error worth surfacing loudly during development. */
  async record(params: RecordAuditEventParams): Promise<AuditLog> {
    const entry = await this.auditRepository.create({
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      actorUserId: params.actor?.id ?? null,
      actorUsername: params.actor?.username ?? null,
      metadataJson: params.metadata ?? null,
    });

    this.logger.debug(
      `Recorded ${entry.action} on ${entry.entityType}:${entry.entityId}` +
        (entry.actorUsername ? ` by ${entry.actorUsername}` : ' (system)'),
    );

    return entry;
  }

  /** Entity timeline retrieval — the full recorded history of one specific entity, oldest first (the natural reading order for "what happened to this, over time"). */
  async getEntityTimeline(entityType: string, entityId: string): Promise<AuditLog[]> {
    return this.auditRepository.findByEntity(entityType, entityId);
  }

  /** Query audit history — the platform-wide recent-activity feed, newest first. Bounded by `limit` (default 50, capped at 200) so an unbounded query can never become an accidental denial-of-service vector against the audit table. */
  async getRecentActivity(limit = 50): Promise<AuditLog[]> {
    const bounded = Math.min(Math.max(1, limit), 200);
    return this.auditRepository.findRecent(bounded);
  }
}
