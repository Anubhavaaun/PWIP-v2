import { Injectable } from '@nestjs/common';
import { Permission } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * The shape every Permission write goes through. `code` is intentionally
 * NOT accepted here — it is *derived*, never supplied — so there is exactly
 * one source of truth for the resource/action ↔ code relationship (see the
 * Phase 0.3 design review: the hybrid model keeps both representations in
 * sync by construction, not by convention).
 */
export interface PermissionDefinition {
  resource: string;
  action: string;
  name: string;
  description?: string;
}

/**
 * Derives the flat lookup key from its structured parts.
 * The single, shared source of truth for the `resource.action` convention —
 * used here, in the seed script, and anywhere a code needs to be assembled
 * or matched, so the structured and flat representations can never drift.
 */
export function buildPermissionCode(resource: string, action: string): string {
  return `${resource}.${action}`;
}

/**
 * PermissionService
 * =============================================================================
 * Owns the lifecycle of `Permission` records — the structured/flat hybrid
 * model approved in the Phase 0.3 design review.
 *
 * Capabilities:
 *  - `define`      → idempotent create-or-update of a single permission,
 *                    deriving `code` from `resource`+`action` (used by the
 *                    seed script and any future permission-management API)
 *  - `findByCode`  → single-permission lookup by the flat key
 *  - `listAll`     → full catalogue (e.g. for an Administration permission
 *                    matrix UI — grouped by `resource` at the call site)
 *  - `listByResource` → structured query the flat model couldn't answer
 *                       cleanly without string parsing
 *
 * Deliberately thin for this foundation phase — it is the single place
 * `code` gets assembled from its parts, which is what makes the hybrid model
 * safe to extend later (bulk-grant by resource, wildcard grants, etc.).
 * =============================================================================
 */
@Injectable()
export class PermissionService {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates the permission if it doesn't exist, or updates its descriptive fields if it does — keyed on the derived `code`. */
  async define(definition: PermissionDefinition): Promise<Permission> {
    const code = buildPermissionCode(definition.resource, definition.action);

    return this.prisma.permission.upsert({
      where: { code },
      update: {
        name: definition.name,
        description: definition.description,
      },
      create: {
        resource: definition.resource,
        action: definition.action,
        code,
        name: definition.name,
        description: definition.description,
      },
    });
  }

  async findByCode(code: string): Promise<Permission | null> {
    return this.prisma.permission.findUnique({ where: { code } });
  }

  async listAll(): Promise<Permission[]> {
    return this.prisma.permission.findMany({ orderBy: [{ resource: 'asc' }, { action: 'asc' }] });
  }

  async listByResource(resource: string): Promise<Permission[]> {
    return this.prisma.permission.findMany({
      where: { resource },
      orderBy: { action: 'asc' },
    });
  }
}
