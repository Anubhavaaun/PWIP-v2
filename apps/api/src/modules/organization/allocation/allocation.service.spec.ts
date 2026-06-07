import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Allocation, Employee, Prisma, Project } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { EmployeeRepository } from '../employee/employee.repository';
import { ProjectRepository } from '../project/project.repository';
import { AllocationRepository } from './allocation.repository';
import { AllocationService } from './allocation.service';

/**
 * AllocationService — unit tests
 * =============================================================================
 * The deepest test suite of this phase — covers all three spec-named rules:
 *   1. allocationPercent must be between 0 and 100
 *   2. an employee's active allocations cannot exceed 100%
 *   3. overlapping allocations must be validated
 *
 * ...as the SINGLE combined cap-over-overlap check the service implements
 * (see `AllocationService`'s header for why 2 and 3 are one rule, not two).
 * `findOverlapping` is mocked directly — these are unit tests of the
 * service's arithmetic/branching, not of the repository's SQL — so each case
 * simply asserts what the service does with whatever the repository SAYS
 * overlaps, decoupling "is the overlap query correct" (a repository concern)
 * from "does the service correctly enforce the cap given an overlap set" (a
 * service concern).
 * =============================================================================
 */
describe('AllocationService', () => {
  let service: AllocationService;
  let allocationRepository: {
    create: jest.Mock;
    findById: jest.Mock;
    findMany: jest.Mock;
    findOverlapping: jest.Mock;
    update: jest.Mock;
  };
  let employeeRepository: { findById: jest.Mock };
  let projectRepository: { findById: jest.Mock };

  const EMPLOYEE_RECORD = { id: 'emp-1' } as Employee;
  const PROJECT_RECORD = { id: 'project-1' } as Project;

  const baseAllocation = (overrides: Partial<Allocation> = {}): Allocation => ({
    id: 'alloc-1',
    allocationPercent: new Prisma.Decimal('40.00'),
    allocationType: 'PRIMARY',
    status: 'ACTIVE',
    effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
    effectiveTo: null,
    note: null,
    employeeId: 'emp-1',
    projectId: 'project-1',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  });

  const baseDto = (overrides: Partial<{ allocationPercent: number; status: string; effectiveFrom: string; effectiveTo: string }> = {}) => ({
    employeeId: 'emp-1',
    projectId: 'project-1',
    allocationPercent: 40,
    allocationType: 'PRIMARY',
    status: 'ACTIVE',
    effectiveFrom: '2026-01-01T00:00:00.000Z',
    ...overrides,
  });

  beforeEach(async () => {
    allocationRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findMany: jest.fn(),
      findOverlapping: jest.fn(),
      update: jest.fn(),
    };
    employeeRepository = { findById: jest.fn().mockResolvedValue(EMPLOYEE_RECORD) };
    projectRepository = { findById: jest.fn().mockResolvedValue(PROJECT_RECORD) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AllocationService,
        { provide: AllocationRepository, useValue: allocationRepository },
        { provide: EmployeeRepository, useValue: employeeRepository },
        { provide: ProjectRepository, useValue: projectRepository },
      ],
    }).compile();

    service = moduleRef.get(AllocationService);
    allocationRepository.findOverlapping.mockResolvedValue([]);
  });

  describe('Rule 1 — allocationPercent must be between 0 and 100', () => {
    it('rejects a percent above 100 on create, before any I/O', async () => {
      await expect(service.create(baseDto({ allocationPercent: 101 }))).rejects.toThrow(BadRequestException);
      expect(employeeRepository.findById).not.toHaveBeenCalled();
      expect(allocationRepository.create).not.toHaveBeenCalled();
    });

    it('rejects a negative percent on create, before any I/O', async () => {
      await expect(service.create(baseDto({ allocationPercent: -5 }))).rejects.toThrow(BadRequestException);
      expect(allocationRepository.create).not.toHaveBeenCalled();
    });

    it('rejects an out-of-range percent on update, before any I/O', async () => {
      await expect(service.update('alloc-1', { allocationPercent: 150 })).rejects.toThrow(BadRequestException);
      expect(allocationRepository.findById).not.toHaveBeenCalled();
      expect(allocationRepository.update).not.toHaveBeenCalled();
    });

    it('accepts the boundary values 0 and 100', async () => {
      allocationRepository.create.mockResolvedValue(baseAllocation({ allocationPercent: new Prisma.Decimal(0) }));
      await expect(service.create(baseDto({ allocationPercent: 0 }))).resolves.toBeTruthy();

      allocationRepository.create.mockResolvedValue(baseAllocation({ allocationPercent: new Prisma.Decimal(100) }));
      await expect(service.create(baseDto({ allocationPercent: 100 }))).resolves.toBeTruthy();
    });
  });

  describe('FK existence (employeeId / projectId)', () => {
    it('rejects with 404 when the employee does not exist', async () => {
      employeeRepository.findById.mockResolvedValue(null);

      await expect(service.create(baseDto())).rejects.toThrow(NotFoundException);
      expect(allocationRepository.create).not.toHaveBeenCalled();
    });

    it('rejects with 404 when the project does not exist', async () => {
      projectRepository.findById.mockResolvedValue(null);

      await expect(service.create(baseDto())).rejects.toThrow(NotFoundException);
      expect(allocationRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('effectiveTo must be after effectiveFrom', () => {
    it('rejects an effectiveTo at or before effectiveFrom on create', async () => {
      await expect(
        service.create(baseDto({ effectiveFrom: '2026-03-01T00:00:00.000Z', effectiveTo: '2026-01-01T00:00:00.000Z' })),
      ).rejects.toThrow(BadRequestException);
      expect(allocationRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('Rules 2 & 3 — combined overlap + 100% concurrent cap', () => {
    it('allows a new allocation when no overlapping allocations exist', async () => {
      allocationRepository.findOverlapping.mockResolvedValue([]);
      allocationRepository.create.mockResolvedValue(baseAllocation());

      await expect(service.create(baseDto({ allocationPercent: 80 }))).resolves.toBeTruthy();
      expect(allocationRepository.create).toHaveBeenCalled();
    });

    it('allows when the sum of candidate + overlapping is exactly 100 (boundary is inclusive)', async () => {
      allocationRepository.findOverlapping.mockResolvedValue([
        baseAllocation({ id: 'alloc-existing', allocationPercent: new Prisma.Decimal('60.00') }),
      ]);
      allocationRepository.create.mockResolvedValue(baseAllocation());

      await expect(service.create(baseDto({ allocationPercent: 40 }))).resolves.toBeTruthy();
    });

    it('rejects with 400 when candidate + overlapping sum exceeds 100 ("cannot exceed 100%")', async () => {
      allocationRepository.findOverlapping.mockResolvedValue([
        baseAllocation({ id: 'alloc-existing', allocationPercent: new Prisma.Decimal('70.00') }),
      ]);

      await expect(service.create(baseDto({ allocationPercent: 40 }))).rejects.toThrow(BadRequestException);
      expect(allocationRepository.create).not.toHaveBeenCalled();
    });

    it('sums across MULTIPLE overlapping allocations, not just the largest one', async () => {
      allocationRepository.findOverlapping.mockResolvedValue([
        baseAllocation({ id: 'a', allocationPercent: new Prisma.Decimal('30.00') }),
        baseAllocation({ id: 'b', allocationPercent: new Prisma.Decimal('30.00') }),
        baseAllocation({ id: 'c', allocationPercent: new Prisma.Decimal('30.00') }),
      ]);

      // 30+30+30+candidate(20) = 110 > 100
      await expect(service.create(baseDto({ allocationPercent: 20 }))).rejects.toThrow(BadRequestException);

      // 30+30+30+candidate(10) = 100 — exactly at the boundary, allowed
      allocationRepository.findOverlapping.mockResolvedValue([
        baseAllocation({ id: 'a', allocationPercent: new Prisma.Decimal('30.00') }),
        baseAllocation({ id: 'b', allocationPercent: new Prisma.Decimal('30.00') }),
        baseAllocation({ id: 'c', allocationPercent: new Prisma.Decimal('30.00') }),
      ]);
      allocationRepository.create.mockResolvedValue(baseAllocation({ allocationPercent: new Prisma.Decimal(10) }));
      await expect(service.create(baseDto({ allocationPercent: 10 }))).resolves.toBeTruthy();
    });

    it('queries overlap using the merged employeeId/window — non-terminal candidate statuses only', async () => {
      allocationRepository.create.mockResolvedValue(baseAllocation());

      await service.create(
        baseDto({ effectiveFrom: '2026-02-01T00:00:00.000Z', effectiveTo: '2026-06-01T00:00:00.000Z' }),
      );

      expect(allocationRepository.findOverlapping).toHaveBeenCalledWith(
        expect.objectContaining({
          employeeId: 'emp-1',
          effectiveFrom: new Date('2026-02-01T00:00:00.000Z'),
          effectiveTo: new Date('2026-06-01T00:00:00.000Z'),
        }),
      );
    });

    it('skips the cap check entirely for terminal-status candidates (CANCELLED/COMPLETED)', async () => {
      allocationRepository.create.mockResolvedValue(baseAllocation({ status: 'CANCELLED' }));

      await service.create(baseDto({ status: 'CANCELLED', allocationPercent: 90 }));

      expect(allocationRepository.findOverlapping).not.toHaveBeenCalled();
      expect(allocationRepository.create).toHaveBeenCalled();
    });
  });

  describe('update — merges patch onto existing record before re-checking the cap', () => {
    it('404s before any further work when the allocation does not exist', async () => {
      allocationRepository.findById.mockResolvedValue(null);

      await expect(service.update('missing', { allocationPercent: 50 })).rejects.toThrow(NotFoundException);
      expect(allocationRepository.update).not.toHaveBeenCalled();
    });

    it('excludes the row being updated from its own overlap comparison', async () => {
      allocationRepository.findById.mockResolvedValue(baseAllocation({ id: 'alloc-1', allocationPercent: new Prisma.Decimal('40.00') }));
      allocationRepository.findOverlapping.mockResolvedValue([]);
      allocationRepository.update.mockResolvedValue(baseAllocation({ allocationPercent: new Prisma.Decimal('50.00') }));

      await service.update('alloc-1', { allocationPercent: 50 });

      expect(allocationRepository.findOverlapping).toHaveBeenCalledWith(
        expect.objectContaining({ excludeId: 'alloc-1' }),
      );
    });

    it('uses the EXISTING window/percent for any field the patch omits when computing the cap', async () => {
      allocationRepository.findById.mockResolvedValue(
        baseAllocation({
          id: 'alloc-1',
          allocationPercent: new Prisma.Decimal('40.00'),
          effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
          effectiveTo: new Date('2026-06-01T00:00:00.000Z'),
        }),
      );
      allocationRepository.findOverlapping.mockResolvedValue([
        baseAllocation({ id: 'other', allocationPercent: new Prisma.Decimal('50.00') }),
      ]);

      // Patch only changes `note` — percent stays at 40, total = 40 + 50 = 90, allowed.
      allocationRepository.update.mockResolvedValue(baseAllocation({ note: 'updated note' }));
      await expect(service.update('alloc-1', { note: 'updated note' })).resolves.toBeTruthy();

      // Note: `allocationPercent` is part of the SERVICE's cap arithmetic
      // (`assertWithinConcurrentCap`'s own parameter), not part of the
      // repository's overlap query — `findOverlapping` only needs the window
      // and identity to find candidates; the service sums percentages itself.
      expect(allocationRepository.findOverlapping).toHaveBeenCalledWith(
        expect.objectContaining({
          employeeId: 'emp-1',
          effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
          effectiveTo: new Date('2026-06-01T00:00:00.000Z'),
          excludeId: 'alloc-1',
        }),
      );
    });

    it('rejects an update that would push the merged total over 100%', async () => {
      allocationRepository.findById.mockResolvedValue(baseAllocation({ allocationPercent: new Prisma.Decimal('40.00') }));
      allocationRepository.findOverlapping.mockResolvedValue([
        baseAllocation({ id: 'other', allocationPercent: new Prisma.Decimal('50.00') }),
      ]);

      // Bumping this allocation to 70 with a 50 overlap = 120 > 100
      await expect(service.update('alloc-1', { allocationPercent: 70 })).rejects.toThrow(BadRequestException);
      expect(allocationRepository.update).not.toHaveBeenCalled();
    });

    it('skips the cap re-check when transitioning a candidate to a terminal status', async () => {
      allocationRepository.findById.mockResolvedValue(baseAllocation({ status: 'ACTIVE' }));
      allocationRepository.update.mockResolvedValue(baseAllocation({ status: 'COMPLETED' }));

      await service.update('alloc-1', { status: 'COMPLETED', effectiveTo: '2026-12-01T00:00:00.000Z' });

      expect(allocationRepository.findOverlapping).not.toHaveBeenCalled();
      expect(allocationRepository.update).toHaveBeenCalled();
    });
  });
});
