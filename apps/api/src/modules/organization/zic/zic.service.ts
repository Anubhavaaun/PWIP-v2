import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ZIC } from '@prisma/client';
import { SbgRepository } from '../sbg/sbg.repository';
import { CreateZicDto, UpdateZicDto } from './dto/zic.dto';
import { ZicRepository } from './zic.repository';

/**
 * ZicService
 * =============================================================================
 * Owns the lifecycle of `ZIC` records — the second tier of the Organization
 * Backbone hierarchy (`SBG ──< ZIC ──< Project` / `EmployeePool`).
 *
 * Validation owned here:
 *   - `code` uniqueness — identical "friendly pre-check, DB constraint as
 *     backstop" rationale as `SbgService`.
 *   - `sbgId` existence — a ZIC cannot be created (or re-parented via update)
 *     against an SBG that doesn't exist; this is the FK-existence half of the
 *     "friendly error before DB constraint" pattern (the DB's own FK
 *     constraint would otherwise surface as an opaque `500`/`P2003`).
 *
 * Soft-delete only — see `SbgService`'s header for why hard-delete has no
 * place in this hierarchy (`onDelete: Restrict` cascades the same posture
 * down from SBG to ZIC to Project/EmployeePool).
 * =============================================================================
 */
@Injectable()
export class ZicService {
  constructor(
    private readonly zicRepository: ZicRepository,
    private readonly sbgRepository: SbgRepository,
  ) {}

  private async assertSbgExists(sbgId: string): Promise<void> {
    const sbg = await this.sbgRepository.findById(sbgId);
    if (!sbg) {
      throw new NotFoundException(`SBG '${sbgId}' was not found`);
    }
  }

  async create(dto: CreateZicDto): Promise<ZIC> {
    const existing = await this.zicRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictException(`A ZIC with code '${dto.code}' already exists`);
    }
    await this.assertSbgExists(dto.sbgId);

    return this.zicRepository.create({
      code: dto.code,
      name: dto.name,
      description: dto.description,
      sbg: { connect: { id: dto.sbgId } },
    });
  }

  async findById(id: string): Promise<ZIC> {
    const zic = await this.zicRepository.findById(id);
    if (!zic) {
      throw new NotFoundException(`ZIC '${id}' was not found`);
    }
    return zic;
  }

  async findAll(options: { includeInactive?: boolean; sbgId?: string } = {}): Promise<ZIC[]> {
    return this.zicRepository.findMany(options);
  }

  async update(id: string, dto: UpdateZicDto): Promise<ZIC> {
    await this.findById(id);
    if (dto.sbgId !== undefined) {
      await this.assertSbgExists(dto.sbgId);
    }

    return this.zicRepository.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      ...(dto.sbgId !== undefined ? { sbg: { connect: { id: dto.sbgId } } } : {}),
    });
  }

  async deactivate(id: string): Promise<ZIC> {
    await this.findById(id);
    return this.zicRepository.setActive(id, false);
  }

  async reactivate(id: string): Promise<ZIC> {
    await this.findById(id);
    return this.zicRepository.setActive(id, true);
  }
}
