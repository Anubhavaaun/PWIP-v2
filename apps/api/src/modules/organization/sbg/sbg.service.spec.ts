import { ConflictException, NotFoundException } from '@nestjs/common';
import { SBG } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { SbgRepository } from './sbg.repository';
import { SbgService } from './sbg.service';

/**
 * SbgService — unit tests
 * =============================================================================
 * Exercises against a mocked `SbgRepository` (no live database — see the
 * Phase 0.2-1.1 environment notes on PostgreSQL availability, which apply
 * identically here). Establishes the pattern every other organization-backbone
 * service spec in this phase follows: uniqueness pre-checks resolve to clean
 * HTTP exceptions, lookups 404 before mutating, and the soft-delete lifecycle
 * is the only deletion path.
 * =============================================================================
 */
describe('SbgService', () => {
  let service: SbgService;
  let repository: {
    create: jest.Mock;
    findById: jest.Mock;
    findByCode: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
    setActive: jest.Mock;
  };

  const SBG_RECORD: SBG = {
    id: 'sbg-1',
    code: 'SBG-INFRA',
    name: 'Infrastructure SBG',
    description: null,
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
      providers: [SbgService, { provide: SbgRepository, useValue: repository }],
    }).compile();

    service = moduleRef.get(SbgService);
  });

  describe('create', () => {
    it('creates a new SBG once it confirms the code is unused', async () => {
      repository.findByCode.mockResolvedValue(null);
      repository.create.mockResolvedValue(SBG_RECORD);

      await expect(
        service.create({ code: 'SBG-INFRA', name: 'Infrastructure SBG' }),
      ).resolves.toEqual(SBG_RECORD);

      expect(repository.findByCode).toHaveBeenCalledWith('SBG-INFRA');
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'SBG-INFRA', name: 'Infrastructure SBG' }),
      );
    });

    it('rejects with 409 Conflict when the code is already in use ("code uniqueness")', async () => {
      repository.findByCode.mockResolvedValue(SBG_RECORD);

      await expect(service.create({ code: 'SBG-INFRA', name: 'Duplicate' })).rejects.toThrow(ConflictException);
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe('findById', () => {
    it('returns the record when found', async () => {
      repository.findById.mockResolvedValue(SBG_RECORD);
      await expect(service.findById('sbg-1')).resolves.toEqual(SBG_RECORD);
    });

    it('throws 404 Not Found when no record matches', async () => {
      repository.findById.mockResolvedValue(null);
      await expect(service.findById('missing')).rejects.toThrow(NotFoundException);
    });
  });

  describe('findAll', () => {
    it('delegates to the repository, defaulting to active-only', async () => {
      repository.findMany.mockResolvedValue([SBG_RECORD]);

      await expect(service.findAll()).resolves.toEqual([SBG_RECORD]);
      expect(repository.findMany).toHaveBeenCalledWith({ includeInactive: false });
    });

    it('passes includeInactive through when requested', async () => {
      repository.findMany.mockResolvedValue([SBG_RECORD]);

      await service.findAll(true);
      expect(repository.findMany).toHaveBeenCalledWith({ includeInactive: true });
    });
  });

  describe('update', () => {
    it('404s before attempting the write when the record does not exist', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(service.update('missing', { name: 'New Name' })).rejects.toThrow(NotFoundException);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('updates only the fields provided', async () => {
      repository.findById.mockResolvedValue(SBG_RECORD);
      repository.update.mockResolvedValue({ ...SBG_RECORD, name: 'Renamed SBG' });

      await service.update('sbg-1', { name: 'Renamed SBG' });

      expect(repository.update).toHaveBeenCalledWith('sbg-1', { name: 'Renamed SBG' });
    });
  });

  describe('deactivate / reactivate', () => {
    it('flips isActive to false on deactivate ("soft-delete, not hard-delete")', async () => {
      repository.findById.mockResolvedValue(SBG_RECORD);
      repository.setActive.mockResolvedValue({ ...SBG_RECORD, isActive: false });

      await service.deactivate('sbg-1');
      expect(repository.setActive).toHaveBeenCalledWith('sbg-1', false);
    });

    it('flips isActive back to true on reactivate', async () => {
      repository.findById.mockResolvedValue({ ...SBG_RECORD, isActive: false });
      repository.setActive.mockResolvedValue(SBG_RECORD);

      await service.reactivate('sbg-1');
      expect(repository.setActive).toHaveBeenCalledWith('sbg-1', true);
    });

    it('404s deactivate/reactivate against a non-existent record', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(service.deactivate('missing')).rejects.toThrow(NotFoundException);
      await expect(service.reactivate('missing')).rejects.toThrow(NotFoundException);
      expect(repository.setActive).not.toHaveBeenCalled();
    });
  });
});
