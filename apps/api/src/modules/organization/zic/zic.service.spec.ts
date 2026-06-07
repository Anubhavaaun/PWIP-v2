import { ConflictException, NotFoundException } from '@nestjs/common';
import { SBG, ZIC } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { SbgRepository } from '../sbg/sbg.repository';
import { ZicRepository } from './zic.repository';
import { ZicService } from './zic.service';

/**
 * ZicService — unit tests
 * =============================================================================
 * Builds on `SbgService`'s mocked-repository pattern, adding coverage for the
 * one thing ZIC introduces over SBG: the `sbgId` foreign-key existence check
 * (both on create and on the optional re-parenting path of update).
 * =============================================================================
 */
describe('ZicService', () => {
  let service: ZicService;
  let zicRepository: {
    create: jest.Mock;
    findById: jest.Mock;
    findByCode: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
    setActive: jest.Mock;
  };
  let sbgRepository: { findById: jest.Mock };

  const SBG_RECORD: SBG = {
    id: 'sbg-1',
    code: 'SBG-INFRA',
    name: 'Infrastructure SBG',
    description: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const ZIC_RECORD: ZIC = {
    id: 'zic-1',
    code: 'ZIC-NORTH',
    name: 'North Zone',
    description: null,
    sbgId: 'sbg-1',
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(async () => {
    zicRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByCode: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      setActive: jest.fn(),
    };
    sbgRepository = { findById: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ZicService,
        { provide: ZicRepository, useValue: zicRepository },
        { provide: SbgRepository, useValue: sbgRepository },
      ],
    }).compile();

    service = moduleRef.get(ZicService);
  });

  describe('create', () => {
    it('creates a ZIC once code is unique and the parent SBG exists', async () => {
      zicRepository.findByCode.mockResolvedValue(null);
      sbgRepository.findById.mockResolvedValue(SBG_RECORD);
      zicRepository.create.mockResolvedValue(ZIC_RECORD);

      await expect(
        service.create({ code: 'ZIC-NORTH', name: 'North Zone', sbgId: 'sbg-1' }),
      ).resolves.toEqual(ZIC_RECORD);

      expect(zicRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'ZIC-NORTH', sbg: { connect: { id: 'sbg-1' } } }),
      );
    });

    it('rejects with 409 Conflict on a duplicate code', async () => {
      zicRepository.findByCode.mockResolvedValue(ZIC_RECORD);

      await expect(service.create({ code: 'ZIC-NORTH', name: 'Dup', sbgId: 'sbg-1' })).rejects.toThrow(
        ConflictException,
      );
      expect(sbgRepository.findById).not.toHaveBeenCalled();
      expect(zicRepository.create).not.toHaveBeenCalled();
    });

    it('rejects with 404 Not Found when the parent SBG does not exist ("FK existence pre-check")', async () => {
      zicRepository.findByCode.mockResolvedValue(null);
      sbgRepository.findById.mockResolvedValue(null);

      await expect(
        service.create({ code: 'ZIC-NORTH', name: 'North Zone', sbgId: 'missing-sbg' }),
      ).rejects.toThrow(NotFoundException);
      expect(zicRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('404s before attempting the write when the ZIC does not exist', async () => {
      zicRepository.findById.mockResolvedValue(null);

      await expect(service.update('missing', { name: 'New Name' })).rejects.toThrow(NotFoundException);
      expect(zicRepository.update).not.toHaveBeenCalled();
    });

    it('validates the new sbgId exists when re-parenting', async () => {
      zicRepository.findById.mockResolvedValue(ZIC_RECORD);
      sbgRepository.findById.mockResolvedValue(null);

      await expect(service.update('zic-1', { sbgId: 'missing-sbg' })).rejects.toThrow(NotFoundException);
      expect(zicRepository.update).not.toHaveBeenCalled();
    });

    it('re-parents to a new SBG when it exists', async () => {
      zicRepository.findById.mockResolvedValue(ZIC_RECORD);
      sbgRepository.findById.mockResolvedValue({ ...SBG_RECORD, id: 'sbg-2' });
      zicRepository.update.mockResolvedValue({ ...ZIC_RECORD, sbgId: 'sbg-2' });

      await service.update('zic-1', { sbgId: 'sbg-2' });

      expect(zicRepository.update).toHaveBeenCalledWith('zic-1', { sbg: { connect: { id: 'sbg-2' } } });
    });

    it('does not touch sbgId when not provided', async () => {
      zicRepository.findById.mockResolvedValue(ZIC_RECORD);
      zicRepository.update.mockResolvedValue({ ...ZIC_RECORD, name: 'Renamed' });

      await service.update('zic-1', { name: 'Renamed' });

      expect(sbgRepository.findById).not.toHaveBeenCalled();
      expect(zicRepository.update).toHaveBeenCalledWith('zic-1', { name: 'Renamed' });
    });
  });

  describe('deactivate / reactivate', () => {
    it('flips isActive through the repository', async () => {
      zicRepository.findById.mockResolvedValue(ZIC_RECORD);
      zicRepository.setActive.mockResolvedValue({ ...ZIC_RECORD, isActive: false });

      await service.deactivate('zic-1');
      expect(zicRepository.setActive).toHaveBeenCalledWith('zic-1', false);

      zicRepository.findById.mockResolvedValue({ ...ZIC_RECORD, isActive: false });
      zicRepository.setActive.mockResolvedValue(ZIC_RECORD);

      await service.reactivate('zic-1');
      expect(zicRepository.setActive).toHaveBeenCalledWith('zic-1', true);
    });
  });
});
