import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EmployeePool, Prisma } from '@prisma/client';
import { ZicRepository } from '../zic/zic.repository';
import { CreateEmployeePoolDto, UpdateEmployeePoolDto } from './dto/employee-pool.dto';
import { EmployeePoolRepository } from './employee-pool.repository';

/**
 * EmployeePoolService
 * =============================================================================
 * Owns the lifecycle of `EmployeePool` records.
 *
 * Validation owned here:
 *   - `code` uniqueness — same rationale as `SbgService`/`ZicService`.
 *   - `zicId` existence WHEN PROVIDED — `null`/omitted is a legitimate,
 *     first-class state ("shared, organization-wide pool"; see the model's
 *     header comment), so the FK-existence check only fires for a non-null
 *     `zicId`. This is the service-layer expression of the same nullable-FK
 *     design the schema encodes structurally.
 *
 * Soft-delete only — see `SbgService`'s header for the hierarchy-wide
 * rationale (`onDelete: Restrict` posture).
 * =============================================================================
 */
@Injectable()
export class EmployeePoolService {
  constructor(
    private readonly employeePoolRepository: EmployeePoolRepository,
    private readonly zicRepository: ZicRepository,
  ) {}

  private async assertZicExists(zicId: string): Promise<void> {
    const zic = await this.zicRepository.findById(zicId);
    if (!zic) {
      throw new NotFoundException(`ZIC '${zicId}' was not found`);
    }
  }

  /** Builds the `zic` relation clause for create/update — `null`/omitted means "shared pool" (see class header). */
  private buildZicRelation(
    zicId: string | null | undefined,
  ): { zic: { connect: { id: string } } } | { zic: { disconnect: true } } | Record<string, never> {
    if (zicId === undefined) {
      return {};
    }
    if (zicId === null) {
      return { zic: { disconnect: true } };
    }
    return { zic: { connect: { id: zicId } } };
  }

  async create(dto: CreateEmployeePoolDto): Promise<EmployeePool> {
    const existing = await this.employeePoolRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictException(`An EmployeePool with code '${dto.code}' already exists`);
    }
    if (dto.zicId !== undefined && dto.zicId !== null) {
      await this.assertZicExists(dto.zicId);
    }

    return this.employeePoolRepository.create({
      code: dto.code,
      name: dto.name,
      description: dto.description,
      ...(dto.zicId ? { zic: { connect: { id: dto.zicId } } } : {}),
    } as Prisma.EmployeePoolCreateInput);
  }

  async findById(id: string): Promise<EmployeePool> {
    const pool = await this.employeePoolRepository.findById(id);
    if (!pool) {
      throw new NotFoundException(`EmployeePool '${id}' was not found`);
    }
    return pool;
  }

  async findAll(options: { includeInactive?: boolean; zicId?: string | null } = {}): Promise<EmployeePool[]> {
    return this.employeePoolRepository.findMany(options);
  }

  async update(id: string, dto: UpdateEmployeePoolDto): Promise<EmployeePool> {
    await this.findById(id);
    if (dto.zicId !== undefined && dto.zicId !== null) {
      await this.assertZicExists(dto.zicId);
    }

    return this.employeePoolRepository.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      ...this.buildZicRelation(dto.zicId),
    } as Prisma.EmployeePoolUpdateInput);
  }

  async deactivate(id: string): Promise<EmployeePool> {
    await this.findById(id);
    return this.employeePoolRepository.setActive(id, false);
  }

  async reactivate(id: string): Promise<EmployeePool> {
    await this.findById(id);
    return this.employeePoolRepository.setActive(id, true);
  }
}
