import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { SBG } from '@prisma/client';
import { CreateSbgDto, UpdateSbgDto } from './dto/sbg.dto';
import { SbgRepository } from './sbg.repository';

/**
 * SbgService
 * =============================================================================
 * Owns the lifecycle of `SBG` records — the root of the Organization
 * Backbone hierarchy (`SBG ──< ZIC ──< Project` / `EmployeePool`).
 *
 * Validation owned here (everything this entity's spec calls for):
 *   - `code` uniqueness — checked explicitly, *before* the write, so callers
 *     get a clean `409 Conflict` with a meaningful message rather than a raw
 *     Prisma unique-constraint error surfacing as a `500`. The database's own
 *     `@unique` constraint remains the authoritative backstop (race-condition
 *     safe); this check exists purely for response-shape quality — exactly
 *     the same "friendly pre-check, DB constraint as backstop" division of
 *     labour `AuthService`/`PermissionService` already established.
 *
 * Soft-delete only: `deactivate`/`reactivate` flip `isActive` — there is
 * deliberately no hard-delete here, matching the schema's `onDelete: Restrict`
 * posture (see the Phase 1 schema header comment): an SBG with ZICs beneath it
 * could never be hard-deleted without orphaning them, so the soft-delete
 * lifecycle is not a stopgap, it is *the* deletion model for this entity.
 * =============================================================================
 */
@Injectable()
export class SbgService {
  constructor(private readonly sbgRepository: SbgRepository) {}

  async create(dto: CreateSbgDto): Promise<SBG> {
    const existing = await this.sbgRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictException(`An SBG with code '${dto.code}' already exists`);
    }

    return this.sbgRepository.create({
      code: dto.code,
      name: dto.name,
      description: dto.description,
    });
  }

  async findById(id: string): Promise<SBG> {
    const sbg = await this.sbgRepository.findById(id);
    if (!sbg) {
      throw new NotFoundException(`SBG '${id}' was not found`);
    }
    return sbg;
  }

  async findAll(includeInactive = false): Promise<SBG[]> {
    return this.sbgRepository.findMany({ includeInactive });
  }

  async update(id: string, dto: UpdateSbgDto): Promise<SBG> {
    await this.findById(id); // 404s before attempting the write — see the class header on response-shape quality.

    return this.sbgRepository.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
    });
  }

  /** Soft-deletes (`isActive: false`) — the only "delete" this entity supports. See the class header for why. */
  async deactivate(id: string): Promise<SBG> {
    await this.findById(id);
    return this.sbgRepository.setActive(id, false);
  }

  /** Reverses `deactivate` — restores a soft-deleted SBG to active status. */
  async reactivate(id: string): Promise<SBG> {
    await this.findById(id);
    return this.sbgRepository.setActive(id, true);
  }
}
