import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { GradeMaster } from '@prisma/client';
import { CreateGradeMasterDto, UpdateGradeMasterDto } from './dto/grade-master.dto';
import { GradeMasterRepository } from './grade-master.repository';

/**
 * GradeMasterService
 * =============================================================================
 * Owns the lifecycle of `GradeMaster` records — a flat, FK-free catalogue
 * (closest sibling to `SbgService`; no parent-existence check needed).
 *
 * Validation owned here:
 *   - `code` uniqueness — same "friendly pre-check, DB constraint as backstop"
 *     rationale as every other catalogue entity in this phase.
 *
 * Soft-delete only — see `SbgService`'s header for the hierarchy-wide
 * rationale. (`Employee.gradeId` carries `onDelete: Restrict`, so a grade in
 * use could never be hard-deleted without orphaning employees regardless.)
 * =============================================================================
 */
@Injectable()
export class GradeMasterService {
  constructor(private readonly gradeMasterRepository: GradeMasterRepository) {}

  async create(dto: CreateGradeMasterDto): Promise<GradeMaster> {
    const existing = await this.gradeMasterRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictException(`A GradeMaster with code '${dto.code}' already exists`);
    }

    return this.gradeMasterRepository.create({
      code: dto.code,
      name: dto.name,
      sequence: dto.sequence,
      isPlanningFocus: dto.isPlanningFocus ?? false,
    });
  }

  async findById(id: string): Promise<GradeMaster> {
    const grade = await this.gradeMasterRepository.findById(id);
    if (!grade) {
      throw new NotFoundException(`GradeMaster '${id}' was not found`);
    }
    return grade;
  }

  async findAll(includeInactive = false): Promise<GradeMaster[]> {
    return this.gradeMasterRepository.findMany({ includeInactive });
  }

  async update(id: string, dto: UpdateGradeMasterDto): Promise<GradeMaster> {
    await this.findById(id);

    return this.gradeMasterRepository.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.sequence !== undefined ? { sequence: dto.sequence } : {}),
      ...(dto.isPlanningFocus !== undefined ? { isPlanningFocus: dto.isPlanningFocus } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
    });
  }

  async deactivate(id: string): Promise<GradeMaster> {
    await this.findById(id);
    return this.gradeMasterRepository.setActive(id, false);
  }

  async reactivate(id: string): Promise<GradeMaster> {
    await this.findById(id);
    return this.gradeMasterRepository.setActive(id, true);
  }
}
