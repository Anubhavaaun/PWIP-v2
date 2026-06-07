import { Injectable } from '@nestjs/common';
import { AuditLog, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * The shape every `AuditLog` write goes through. Mirrors the Prisma model
 * field-for-field (see the Phase 0.5 header comment in
 * `governance-audit-access.prisma` for why each field is shaped the way it
 * is — denormalized actor identity, free-form entity reference, schemaless
 * metadata, no FK relations whatsoever).
 */
export interface CreateAuditLogInput {
  entityType: string;
  entityId: string;
  action: string;
  actorUserId: string | null;
  actorUsername: string | null;
  metadataJson: Record<string, unknown> | null;
  /** Optional explicit timestamp — primarily for the seed script's representative sample timeline; live recording always lets the database default (`now()`) stand. */
  timestamp?: Date;
}

/**
 * AuditRepository
 * =============================================================================
 * The **Audit Repository** named in the Phase 0.5 spec — the thin data-access
 * layer between `AuditService` and `PrismaService`, owning exactly the three
 * query shapes the foundation needs and nothing else:
 *
 *   - `create`         → append one immutable record (never update/delete —
 *                        there is deliberately no `update`/`delete` method on
 *                        this repository; an audit trail that can be edited
 *                        after the fact is not an audit trail)
 *   - `findByEntity`   → entity timeline retrieval, oldest → newest (the
 *                        natural reading order for "what happened to this,
 *                        over time")
 *   - `findRecent`     → platform-wide recent-activity feed, newest → oldest
 *                        (the natural reading order for "what just happened")
 *
 * Kept separate from `AuditService` (per the spec's explicit Service +
 * Repository split) so the persistence shape can change — partitioning,
 * read replicas, an eventual move to an append-only store — without
 * `AuditService`'s callers (or its recording/query semantics) ever noticing.
 * =============================================================================
 */
@Injectable()
export class AuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Appends one immutable audit record. There is intentionally no corresponding update/delete — see the class header. */
  async create(input: CreateAuditLogInput): Promise<AuditLog> {
    return this.prisma.auditLog.create({
      data: {
        entityType: input.entityType,
        entityId: input.entityId,
        action: input.action,
        actorUserId: input.actorUserId,
        actorUsername: input.actorUsername,
        metadataJson: (input.metadataJson ?? undefined) as Prisma.InputJsonValue | undefined,
        ...(input.timestamp ? { timestamp: input.timestamp } : {}),
      },
    });
  }

  /** Entity timeline retrieval — every record naming this exact `(entityType, entityId)` pair, oldest first. */
  async findByEntity(entityType: string, entityId: string): Promise<AuditLog[]> {
    return this.prisma.auditLog.findMany({
      where: { entityType, entityId },
      orderBy: { timestamp: 'asc' },
    });
  }

  /** Platform-wide recent-activity feed — the most recent `limit` records across every entity, newest first. */
  async findRecent(limit: number): Promise<AuditLog[]> {
    return this.prisma.auditLog.findMany({
      orderBy: { timestamp: 'desc' },
      take: limit,
    });
  }
}
