import { ConflictException, NotFoundException } from '@nestjs/common';
import { Employee, EmployeePool, GradeMaster } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { EmployeePoolRepository } from '../employee-pool/employee-pool.repository';
import { GradeMasterRepository } from '../grade-master/grade-master.repository';
import { EmployeeRepository } from './employee.repository';
import { EmployeeService } from './employee.service';

/**
 * EmployeeService — unit tests
 * =============================================================================
 * Dedicated, spec-named coverage for "employeeCode unique" (the rule the
 * Phase 1.2 spec calls out by name for this entity), plus the dual FK
 * existence checks (`poolId`/`gradeId`) this entity introduces over the
 * single-FK `ZicService`/`ProjectService` shape.
 * =============================================================================
 */
describe('EmployeeService', () => {
  let service: EmployeeService;
  let employeeRepository: {
    create: jest.Mock;
    findById: jest.Mock;
    findByEmployeeCode: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
    setActive: jest.Mock;
  };
  let poolRepository: { findById: jest.Mock };
  let gradeRepository: { findById: jest.Mock };

  const POOL_RECORD: EmployeePool = {
    id: 'pool-1',
    code: 'POOL-ENGG',
    name: 'Engineering Pool',
    description: null,
    zicId: 'zic-1',
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const GRADE_RECORD: GradeMaster = {
    id: 'grade-1',
    code: 'E5',
    name: 'Engineer 5',
    sequence: 5,
    isPlanningFocus: true,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const EMPLOYEE_RECORD: Employee = {
    id: 'emp-1',
    employeeCode: 'EMP-1001',
    name: 'Asha Verma',
    designation: 'Senior Engineer',
    email: 'asha.verma@example.com',
    phone: null,
    dateOfJoining: null,
    dateOfExit: null,
    isActive: true,
    poolId: 'pool-1',
    gradeId: 'grade-1',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(async () => {
    employeeRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByEmployeeCode: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      setActive: jest.fn(),
    };
    poolRepository = { findById: jest.fn() };
    gradeRepository = { findById: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        EmployeeService,
        { provide: EmployeeRepository, useValue: employeeRepository },
        { provide: EmployeePoolRepository, useValue: poolRepository },
        { provide: GradeMasterRepository, useValue: gradeRepository },
      ],
    }).compile();

    service = moduleRef.get(EmployeeService);
  });

  describe('employeeCode uniqueness ("employeeCode unique")', () => {
    it('creates an employee once employeeCode is unused and pool/grade both exist', async () => {
      employeeRepository.findByEmployeeCode.mockResolvedValue(null);
      poolRepository.findById.mockResolvedValue(POOL_RECORD);
      gradeRepository.findById.mockResolvedValue(GRADE_RECORD);
      employeeRepository.create.mockResolvedValue(EMPLOYEE_RECORD);

      await expect(
        service.create({ employeeCode: 'EMP-1001', name: 'Asha Verma', poolId: 'pool-1', gradeId: 'grade-1' }),
      ).resolves.toEqual(EMPLOYEE_RECORD);

      expect(employeeRepository.findByEmployeeCode).toHaveBeenCalledWith('EMP-1001');
      expect(employeeRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          employeeCode: 'EMP-1001',
          pool: { connect: { id: 'pool-1' } },
          grade: { connect: { id: 'grade-1' } },
        }),
      );
    });

    it('rejects with 409 Conflict when employeeCode is already taken — before checking FKs', async () => {
      employeeRepository.findByEmployeeCode.mockResolvedValue(EMPLOYEE_RECORD);

      await expect(
        service.create({ employeeCode: 'EMP-1001', name: 'Dup', poolId: 'pool-1', gradeId: 'grade-1' }),
      ).rejects.toThrow(ConflictException);

      expect(poolRepository.findById).not.toHaveBeenCalled();
      expect(gradeRepository.findById).not.toHaveBeenCalled();
      expect(employeeRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('FK existence (poolId / gradeId)', () => {
    it('rejects with 404 when poolId does not resolve', async () => {
      employeeRepository.findByEmployeeCode.mockResolvedValue(null);
      poolRepository.findById.mockResolvedValue(null);
      gradeRepository.findById.mockResolvedValue(GRADE_RECORD);

      await expect(
        service.create({ employeeCode: 'EMP-1001', name: 'X', poolId: 'missing-pool', gradeId: 'grade-1' }),
      ).rejects.toThrow(NotFoundException);
      expect(employeeRepository.create).not.toHaveBeenCalled();
    });

    it('rejects with 404 when gradeId does not resolve', async () => {
      employeeRepository.findByEmployeeCode.mockResolvedValue(null);
      poolRepository.findById.mockResolvedValue(POOL_RECORD);
      gradeRepository.findById.mockResolvedValue(null);

      await expect(
        service.create({ employeeCode: 'EMP-1001', name: 'X', poolId: 'pool-1', gradeId: 'missing-grade' }),
      ).rejects.toThrow(NotFoundException);
      expect(employeeRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('404s before attempting the write when the employee does not exist', async () => {
      employeeRepository.findById.mockResolvedValue(null);

      await expect(service.update('missing', { name: 'New' })).rejects.toThrow(NotFoundException);
      expect(employeeRepository.update).not.toHaveBeenCalled();
    });

    it('re-validates poolId/gradeId only when supplied (move pools / re-grade)', async () => {
      employeeRepository.findById.mockResolvedValue(EMPLOYEE_RECORD);
      poolRepository.findById.mockResolvedValue({ ...POOL_RECORD, id: 'pool-2' });
      employeeRepository.update.mockResolvedValue({ ...EMPLOYEE_RECORD, poolId: 'pool-2' });

      await service.update('emp-1', { poolId: 'pool-2' });

      expect(poolRepository.findById).toHaveBeenCalledWith('pool-2');
      expect(gradeRepository.findById).not.toHaveBeenCalled();
      expect(employeeRepository.update).toHaveBeenCalledWith(
        'emp-1',
        expect.objectContaining({ pool: { connect: { id: 'pool-2' } } }),
      );
    });

    it('rejects re-grading to a non-existent GradeMaster with 404', async () => {
      employeeRepository.findById.mockResolvedValue(EMPLOYEE_RECORD);
      gradeRepository.findById.mockResolvedValue(null);

      await expect(service.update('emp-1', { gradeId: 'missing-grade' })).rejects.toThrow(NotFoundException);
      expect(employeeRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('deactivate / reactivate', () => {
    it('flips isActive through the repository', async () => {
      employeeRepository.findById.mockResolvedValue(EMPLOYEE_RECORD);
      employeeRepository.setActive.mockResolvedValue({ ...EMPLOYEE_RECORD, isActive: false });

      await service.deactivate('emp-1');
      expect(employeeRepository.setActive).toHaveBeenCalledWith('emp-1', false);
    });
  });
});
