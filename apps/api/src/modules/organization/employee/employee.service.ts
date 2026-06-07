import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Employee, Prisma } from '@prisma/client';
import { EmployeePoolRepository } from '../employee-pool/employee-pool.repository';
import { GradeMasterRepository } from '../grade-master/grade-master.repository';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';
import { EmployeeRepository } from './employee.repository';

/**
 * EmployeeService
 * =============================================================================
 * Owns the lifecycle of `Employee` records — the entity the Phase 1.2 spec
 * names explicitly for its uniqueness rule ("employeeCode unique") and for
 * audit coverage ("Employee Created"/"Employee Updated").
 *
 * Validation owned here (everything the spec calls for, plus the FK-existence
 * pre-checks the hierarchy's convention requires):
 *   - `employeeCode` uniqueness — the spec-named rule; same friendly
 *     pre-check / DB-constraint-backstop division of labour as `code` on
 *     `SBG`/`ZIC`/etc, just spelled `employeeCode` here because that is the
 *     schema's actual column name for this entity's natural key.
 *   - `poolId`/`gradeId` existence — required on create, and re-validated
 *     whenever supplied on update (an employee can move pools or be
 *     re-graded), mirroring `ZicService`'s `sbgId` check.
 *
 * Audit ("Employee Created"/"Employee Updated") is recorded declaratively at
 * the controller via `@AuditAction(...)` + the globally-registered
 * `AuditInterceptor` — see `EmployeeController`'s header for why that is
 * sufficient and no direct `AuditService.record(...)` call belongs here.
 *
 * Soft-delete only — see `SbgService`'s header for the hierarchy-wide
 * rationale (`onDelete: Restrict` cascades all the way down to `Employee`).
 * =============================================================================
 */
@Injectable()
export class EmployeeService {
  constructor(
    private readonly employeeRepository: EmployeeRepository,
    private readonly employeePoolRepository: EmployeePoolRepository,
    private readonly gradeMasterRepository: GradeMasterRepository,
  ) {}

  private async assertPoolExists(poolId: string): Promise<void> {
    const pool = await this.employeePoolRepository.findById(poolId);
    if (!pool) {
      throw new NotFoundException(`EmployeePool '${poolId}' was not found`);
    }
  }

  private async assertGradeExists(gradeId: string): Promise<void> {
    const grade = await this.gradeMasterRepository.findById(gradeId);
    if (!grade) {
      throw new NotFoundException(`GradeMaster '${gradeId}' was not found`);
    }
  }

  async create(dto: CreateEmployeeDto): Promise<Employee> {
    const existing = await this.employeeRepository.findByEmployeeCode(dto.employeeCode);
    if (existing) {
      throw new ConflictException(`An Employee with employeeCode '${dto.employeeCode}' already exists`);
    }
    await Promise.all([this.assertPoolExists(dto.poolId), this.assertGradeExists(dto.gradeId)]);

    return this.employeeRepository.create({
      employeeCode: dto.employeeCode,
      name: dto.name,
      designation: dto.designation,
      email: dto.email,
      phone: dto.phone,
      dateOfJoining: dto.dateOfJoining ? new Date(dto.dateOfJoining) : undefined,
      dateOfExit: dto.dateOfExit ? new Date(dto.dateOfExit) : undefined,
      pool: { connect: { id: dto.poolId } },
      grade: { connect: { id: dto.gradeId } },
    });
  }

  async findById(id: string): Promise<Employee> {
    const employee = await this.employeeRepository.findById(id);
    if (!employee) {
      throw new NotFoundException(`Employee '${id}' was not found`);
    }
    return employee;
  }

  async findAll(
    options: { includeInactive?: boolean; poolId?: string; gradeId?: string } = {},
  ): Promise<Employee[]> {
    return this.employeeRepository.findMany(options);
  }

  async update(id: string, dto: UpdateEmployeeDto): Promise<Employee> {
    await this.findById(id);

    const checks: Promise<void>[] = [];
    if (dto.poolId !== undefined) checks.push(this.assertPoolExists(dto.poolId));
    if (dto.gradeId !== undefined) checks.push(this.assertGradeExists(dto.gradeId));
    await Promise.all(checks);

    const data: Prisma.EmployeeUpdateInput = {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.designation !== undefined ? { designation: dto.designation } : {}),
      ...(dto.email !== undefined ? { email: dto.email } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      ...(dto.dateOfJoining !== undefined ? { dateOfJoining: new Date(dto.dateOfJoining) } : {}),
      ...(dto.dateOfExit !== undefined ? { dateOfExit: new Date(dto.dateOfExit) } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      ...(dto.poolId !== undefined ? { pool: { connect: { id: dto.poolId } } } : {}),
      ...(dto.gradeId !== undefined ? { grade: { connect: { id: dto.gradeId } } } : {}),
    };

    return this.employeeRepository.update(id, data);
  }

  async deactivate(id: string): Promise<Employee> {
    await this.findById(id);
    return this.employeeRepository.setActive(id, false);
  }

  async reactivate(id: string): Promise<Employee> {
    await this.findById(id);
    return this.employeeRepository.setActive(id, true);
  }
}
