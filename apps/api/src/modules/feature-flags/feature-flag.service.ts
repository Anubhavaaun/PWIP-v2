import { Injectable } from '@nestjs/common';
import { FeatureFlag } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * The shape every FeatureFlag write goes through. `code` is the stable,
 * machine-readable identifier (e.g. `"employee-intelligence"`) that guards,
 * `FeatureFlagResolutionService`, and the frontend `FeatureGate` all key on.
 */
export interface FeatureFlagDefinition {
  code: string;
  name: string;
  description?: string;
  isEnabled?: boolean;
}

/**
 * FeatureFlagService
 * =============================================================================
 * The **Feature Flag Service** named in the Phase 0.4 spec — owns the
 * lifecycle of `FeatureFlag` records and their role/user assignments
 * (the catalogue half of the foundation; *evaluating* a flag for a given
 * user is `FeatureFlagResolutionService`'s job, kept separate so the two
 * concerns — "what flags exist / who is opted in" vs. "is this flag on for
 * this caller right now" — can be reasoned about, tested, and cached
 * independently).
 *
 * Capabilities:
 *  - `define`           → idempotent create-or-update of a flag, keyed on
 *                         its unique `code` (used by the seed script and any
 *                         future flag-management API in Administration)
 *  - `findByCode`       → single-flag lookup
 *  - `listAll`          → full catalogue (e.g. for an Administration
 *                         feature-flag management UI)
 *  - `setEnabled`       → flips the *global* switch for a flag
 *  - `assignToRole` /
 *    `assignToUser`     → grants early access to a role/user (idempotent —
 *                         upserts on the `@@unique([featureFlagId, roleId])`
 *                         / `@@unique([featureFlagId, userId])` constraints)
 *  - `unassignFromRole` /
 *    `unassignFromUser` → revokes a previously-granted early-access override
 *
 * `assignToRole`/`assignToUser` are written as the only paths that create a
 * `FeatureFlagAssignment` row, and each sets exactly one of `roleId`/`userId`
 * — this is where the schema's documented XOR invariant (see the Phase 0.4
 * header comment in `governance-audit-access.prisma`) is actually enforced,
 * since it cannot be expressed as a database CHECK constraint without
 * hand-authoring schema/migration drift in this no-live-DB environment.
 * =============================================================================
 */
@Injectable()
export class FeatureFlagService {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates the flag if it doesn't exist, or updates its descriptive/enabled fields if it does — keyed on `code`. */
  async define(definition: FeatureFlagDefinition): Promise<FeatureFlag> {
    return this.prisma.featureFlag.upsert({
      where: { code: definition.code },
      update: {
        name: definition.name,
        description: definition.description,
        ...(definition.isEnabled !== undefined ? { isEnabled: definition.isEnabled } : {}),
      },
      create: {
        code: definition.code,
        name: definition.name,
        description: definition.description,
        isEnabled: definition.isEnabled ?? false,
      },
    });
  }

  async findByCode(code: string): Promise<FeatureFlag | null> {
    return this.prisma.featureFlag.findUnique({ where: { code } });
  }

  async listAll(): Promise<FeatureFlag[]> {
    return this.prisma.featureFlag.findMany({ orderBy: { code: 'asc' } });
  }

  /** Flips the *global* default for a flag — the baseline every role/user falls back to absent an override. */
  async setEnabled(code: string, isEnabled: boolean): Promise<FeatureFlag> {
    return this.prisma.featureFlag.update({
      where: { code },
      data: { isEnabled },
    });
  }

  /** Grants every member of `roleId` early access to `featureFlagId`, regardless of the flag's global state. Idempotent. */
  async assignToRole(featureFlagId: string, roleId: string): Promise<void> {
    await this.prisma.featureFlagAssignment.upsert({
      where: { featureFlagId_roleId: { featureFlagId, roleId } },
      update: {},
      create: { featureFlagId, roleId, userId: null },
    });
  }

  /** Grants `userId` early access to `featureFlagId`, regardless of the flag's global state or their roles. Idempotent. */
  async assignToUser(featureFlagId: string, userId: string): Promise<void> {
    await this.prisma.featureFlagAssignment.upsert({
      where: { featureFlagId_userId: { featureFlagId, userId } },
      update: {},
      create: { featureFlagId, userId, roleId: null },
    });
  }

  /** Revokes a previously-granted role-level override, if one exists. */
  async unassignFromRole(featureFlagId: string, roleId: string): Promise<void> {
    await this.prisma.featureFlagAssignment.deleteMany({
      where: { featureFlagId, roleId },
    });
  }

  /** Revokes a previously-granted user-level override, if one exists. */
  async unassignFromUser(featureFlagId: string, userId: string): Promise<void> {
    await this.prisma.featureFlagAssignment.deleteMany({
      where: { featureFlagId, userId },
    });
  }
}
