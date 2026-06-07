import { ConflictException, NotFoundException } from '@nestjs/common';
import { GradeMaster } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { GradeMasterRepository } from './grade-master.repository';
import { GradeMasterService } from './grade-master.service';

/**
 * GradeMasterService — unit tests
 * =============================================================================
 * The flat, FK-free catalogue case — closest sibling to `SbgService`'s test
 * suite, plus coverage for `sequence`/`isPlanningFocus` passthrough, the two
 * fields this entity adds over the base SBG/ZIC shape.
 * =============================================================================
 */
describe('GradeMasterService', () => {
  let service: GradeMasterService;
  let repository: {
    create: jest.Mock;
    findById: jest.Mock;
    findByCode: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
    setActive: jest.Mock;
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

  beforeEach(async () => {
    repository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByCode: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      setActive: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [GradeMasterService, { provide: GradeMasterRepository, useValue: repository }],
    }).compile();

    service = moduleRef.get(GradeMasterService);
  });

  describe('create', () => {
    it('creates a grade once the code is unique, defaulting isPlanningFocus to false', async () => {
      repository.findByCode.mockResolvedValue(null);
      repository.create.mockResolvedValue(GRADE_RECORD);

      await service.create({ code: 'E5', name: 'Engineer 5', sequence: 5 });

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'E5', sequence: 5, isPlanningFocus: false }),
      );
    });

    it('honours an explicit isPlanningFocus', async () => {
      repository.findByCode.mockResolvedValue(null);
      repository.create.mockResolvedValue(GRADE_RECORD);

      await service.create({ code: 'E5', name: 'Engineer 5', sequence: 5, isPlanningFocus: true });

      expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ isPlanningFocus: true }));
    });

    it('rejects with 409 Conflict on a duplicate code', async () => {
      repository.findByCode.mockResolvedValue(GRADE_RECORD);

      await expect(service.create({ code: 'E5', name: 'Dup', sequence: 1 })).rejects.toThrow(ConflictException);
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe('findById', () => {
    it('404s when no record matches', async () => {
      repository.findById.mockResolvedValue(null);
      await expect(service.findById('missing')).rejects.toThrow(NotFoundException);
    });
  });

  describe('findAll', () => {
    it('lists active-only by default, ordered by sequence (delegated to the repository)', async () => {
      repository.findMany.mockResolvedValue([GRADE_RECORD]);

      await service.findAll();
      expect(repository.findMany).toHaveBeenCalledWith({ includeInactive: false });
    });
  });

  describe('update', () => {
    it('404s before attempting the write when the grade does not exist', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(service.update('missing', { sequence: 6 })).rejects.toThrow(NotFoundException);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('updates sequence and isPlanningFocus independently', async () => {
      repository.findById.mockResolvedValue(GRADE_RECORD);
      repository.update.mockResolvedValue({ ...GRADE_RECORD, sequence: 6, isPlanningFocus: false });

      await service.update('grade-1', { sequence: 6, isPlanningFocus: false });

      expect(repository.update).toHaveBeenCalledWith('grade-1', { sequence: 6, isPlanningFocus: false });
    });
  });

  describe('deactivate / reactivate', () => {
    it('flips isActive through the repository', async () => {
      repository.findById.mockResolvedValue(GRADE_RECORD);
      repository.setActive.mockResolvedValue({ ...GRADE_RECORD, isActive: false });

      await service.deactivate('grade-1');
      expect(repository.setActive).toHaveBeenCalledWith('grade-1', false);
    });
  });
});
