import { Injectable } from '@nestjs/common';
import { Prisma, SBG } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * SbgRepository
 * =============================================================================
 * Thin Prisma data-access layer for `SBG` — owns every query shape
 * `SbgService` needs and nothing else (mirrors `AuditRepository`'s
 * Service+Repository split rationale: persistence details can change without
 * the service's orchestration/validation logic ever noticing).
 *
 * `SBG` sits at the root of the Organization Backbone hierarchy
 * (`SBG ──< ZIC ──< ...`) and carries no foreign keys of its own — its
 * repository is therefore the simplest of the seven, a close cousin of
 * `FeatureFlagService`'s direct-Prisma shape rather than `AuditRepository`'s
 * append-only one (full CRUD is the correct contract for a first-class,
 * `isActive`-soft-deletable organizational record).
 * =============================================================================
 */
@Injectable()
export class SbgRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.SBGCreateInput): Promise<SBG> {
    return this.prisma.sBG.create({ data });
  }

  async findById(id: string): Promise<SBG | null> {
    return this.prisma.sBG.findUnique({ where: { id } });
  }

  async findByCode(code: string): Promise<SBG | null> {
    return this.prisma.sBG.findUnique({ where: { code } });
  }

  /** Lists every SBG, optionally restricted to active ones — the default an index/listing endpoint should use. */
  async findMany(options: { includeInactive?: boolean } = {}): Promise<SBG[]> {
    return this.prisma.sBG.findMany({
      where: options.includeInactive ? {} : { isActive: true },
      orderBy: { code: 'asc' },
    });
  }

  async update(id: string, data: Prisma.SBGUpdateInput): Promise<SBG> {
    return this.prisma.sBG.update({ where: { id }, data });
  }

  /** Soft-delete: flips `isActive` to `false`. There is deliberately no hard-delete method — see `SbgService.deactivate`'s header comment for why. */
  async setActive(id: string, isActive: boolean): Promise<SBG> {
    return this.prisma.sBG.update({ where: { id }, data: { isActive } });
  }
}
