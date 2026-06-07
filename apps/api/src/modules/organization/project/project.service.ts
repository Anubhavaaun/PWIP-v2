import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Project } from '@prisma/client';
import { ZicRepository } from '../zic/zic.repository';
import { CreateProjectDto, UpdateProjectDto } from './dto/project.dto';
import { ProjectRepository } from './project.repository';

/**
 * ProjectService
 * =============================================================================
 * Owns the lifecycle of `Project` records.
 *
 * Validation owned here (the spec names "projectValue must be >= 0" for this
 * entity specifically):
 *   - `projectValue >= 0` — re-asserted HERE, in the service, even though the
 *     DTO already carries `@Min(0)` and the migration carries a hand-authored
 *     `CHECK (project_value >= 0)` constraint (see the model's AMENDMENT 1
 *     header comment). This is not redundancy for its own sake: the service
 *     is the one layer that sits between EVERY caller (HTTP today; whatever
 *     internal orchestration — e.g. a future bulk-import or recalculation
 *     job — calls `ProjectService` directly tomorrow) and the database, so it
 *     is the only place a `>= 0` violation can be guaranteed to surface as a
 *     clean `400 Bad Request` rather than either a `class-validator` 422 (HTTP
 *     callers only) or an opaque constraint-violation `500` (everyone else).
 *     Three layers, three distinct failure-shape guarantees — exactly the
 *     "mandatory AND non-negative... must never be allowed to corrupt" posture
 *     the schema's AMENDMENT 1 comment insists on.
 *   - `code` uniqueness — same rationale as `SbgService`/etc.
 *   - `zicId` existence — same FK pre-check rationale as `ZicService`'s `sbgId`.
 *
 * Audit ("Project Created"/"Project Updated") is recorded declaratively at
 * the controller via `@AuditAction(...)` — see `ProjectController`'s header.
 *
 * Soft-delete only — see `SbgService`'s header for the hierarchy-wide rationale.
 * =============================================================================
 */
@Injectable()
export class ProjectService {
  constructor(
    private readonly projectRepository: ProjectRepository,
    private readonly zicRepository: ZicRepository,
  ) {}

  private assertProjectValueValid(projectValue: number | undefined): void {
    if (projectValue !== undefined && projectValue < 0) {
      throw new BadRequestException('projectValue must be greater than or equal to 0');
    }
  }

  private async assertZicExists(zicId: string): Promise<void> {
    const zic = await this.zicRepository.findById(zicId);
    if (!zic) {
      throw new NotFoundException(`ZIC '${zicId}' was not found`);
    }
  }

  async create(dto: CreateProjectDto): Promise<Project> {
    this.assertProjectValueValid(dto.projectValue);

    const existing = await this.projectRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictException(`A Project with code '${dto.code}' already exists`);
    }
    await this.assertZicExists(dto.zicId);

    return this.projectRepository.create({
      code: dto.code,
      name: dto.name,
      description: dto.description,
      projectValue: new Prisma.Decimal(dto.projectValue),
      status: dto.status,
      plannedStartDate: dto.plannedStartDate ? new Date(dto.plannedStartDate) : undefined,
      plannedEndDate: dto.plannedEndDate ? new Date(dto.plannedEndDate) : undefined,
      actualEndDate: dto.actualEndDate ? new Date(dto.actualEndDate) : undefined,
      zic: { connect: { id: dto.zicId } },
    });
  }

  async findById(id: string): Promise<Project> {
    const project = await this.projectRepository.findById(id);
    if (!project) {
      throw new NotFoundException(`Project '${id}' was not found`);
    }
    return project;
  }

  async findAll(
    options: { includeInactive?: boolean; zicId?: string; status?: string } = {},
  ): Promise<Project[]> {
    return this.projectRepository.findMany(options);
  }

  async update(id: string, dto: UpdateProjectDto): Promise<Project> {
    this.assertProjectValueValid(dto.projectValue);
    await this.findById(id);
    if (dto.zicId !== undefined) {
      await this.assertZicExists(dto.zicId);
    }

    const data: Prisma.ProjectUpdateInput = {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.projectValue !== undefined ? { projectValue: new Prisma.Decimal(dto.projectValue) } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      ...(dto.plannedStartDate !== undefined ? { plannedStartDate: new Date(dto.plannedStartDate) } : {}),
      ...(dto.plannedEndDate !== undefined ? { plannedEndDate: new Date(dto.plannedEndDate) } : {}),
      ...(dto.actualEndDate !== undefined ? { actualEndDate: new Date(dto.actualEndDate) } : {}),
      ...(dto.zicId !== undefined ? { zic: { connect: { id: dto.zicId } } } : {}),
    };

    return this.projectRepository.update(id, data);
  }

  async deactivate(id: string): Promise<Project> {
    await this.findById(id);
    return this.projectRepository.setActive(id, false);
  }

  async reactivate(id: string): Promise<Project> {
    await this.findById(id);
    return this.projectRepository.setActive(id, true);
  }
}
