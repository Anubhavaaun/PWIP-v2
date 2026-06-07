import { ConflictException, NotFoundException } from '@nestjs/common';
import { EmployeePool, ZIC } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { ZicRepository } from '../zic/zic.repository';
import { EmployeePoolRepository } from './employee-pool.repository';
import { EmployeePoolService } from './employee-pool.service';

/**
 * EmployeePoolService — unit tests
 * =============================================================================
 * Builds on the `ZicService` pattern, with the added wrinkle this entity
 * introduces: `zicId` is NULLABLE (shared-pool support — see the model's
 * header comment), so the FK-existence check must fire only for non-null
 * values, and `null` must be a legitimate, distinguishable "clear the owning
 * ZIC" instruction on update.
 * =============================================================================
 */
describe('EmployeePoolService', () => {
  let service: EmployeePoolService;
  let poolRepository: {
    create: jest.Mock;
    findById: jest.Mock;
    findByCode: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
    setActive: jest.Mock;
  };
  let zicRepository: { findById: jest.Mock };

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

  beforeEach(async () => {
    poolRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByCode: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      setActive: jest.fn(),
    };
    zicRepository = { findById: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        EmployeePoolService,
        { provide: EmployeePoolRepository, useValue: poolRepository },
        { provide: ZicRepository, useValue: zicRepository },
      ],
    }).compile();

    service = moduleRef.get(EmployeePoolService);
  });

  describe('create', () => {
    it('creates a pool scoped to a ZIC once code is unique and the ZIC exists', async () => {
      poolRepository.findByCode.mockResolvedValue(null);
      zicRepository.findById.mockResolvedValue(ZIC_RECORD);
      poolRepository.create.mockResolvedValue(POOL_RECORD);

      await expect(
        service.create({ code: 'POOL-ENGG', name: 'Engineering Pool', zicId: 'zic-1' }),
      ).resolves.toEqual(POOL_RECORD);

      expect(poolRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ zic: { connect: { id: 'zic-1' } } }),
      );
    });

    it('creates a SHARED pool (no zicId) without consulting ZicRepository ("null is first-class")', async () => {
      poolRepository.findByCode.mockResolvedValue(null);
      poolRepository.create.mockResolvedValue({ ...POOL_RECORD, zicId: null });

      await service.create({ code: 'POOL-SHARED', name: 'Shared Pool' });

      expect(zicRepository.findById).not.toHaveBeenCalled();
      expect(poolRepository.create).toHaveBeenCalledWith(
        expect.not.objectContaining({ zic: expect.anything() }),
      );
    });

    it('rejects with 409 Conflict on a duplicate code', async () => {
      poolRepository.findByCode.mockResolvedValue(POOL_RECORD);

      await expect(service.create({ code: 'POOL-ENGG', name: 'Dup' })).rejects.toThrow(ConflictException);
      expect(poolRepository.create).not.toHaveBeenCalled();
    });

    it('rejects with 404 Not Found when the given zicId does not resolve', async () => {
      poolRepository.findByCode.mockResolvedValue(null);
      zicRepository.findById.mockResolvedValue(null);

      await expect(
        service.create({ code: 'POOL-ENGG', name: 'Engineering Pool', zicId: 'missing-zic' }),
      ).rejects.toThrow(NotFoundException);
      expect(poolRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('404s when the pool does not exist', async () => {
      poolRepository.findById.mockResolvedValue(null);

      await expect(service.update('missing', { name: 'New' })).rejects.toThrow(NotFoundException);
      expect(poolRepository.update).not.toHaveBeenCalled();
    });

    it('clears the owning ZIC when zicId is explicitly null ("disconnect, not a no-op")', async () => {
      poolRepository.findById.mockResolvedValue(POOL_RECORD);
      poolRepository.update.mockResolvedValue({ ...POOL_RECORD, zicId: null });

      await service.update('pool-1', { zicId: null });

      expect(zicRepository.findById).not.toHaveBeenCalled();
      expect(poolRepository.update).toHaveBeenCalledWith('pool-1', { zic: { disconnect: true } });
    });

    it('re-scopes to a new ZIC once it is verified to exist', async () => {
      poolRepository.findById.mockResolvedValue(POOL_RECORD);
      zicRepository.findById.mockResolvedValue({ ...ZIC_RECORD, id: 'zic-2' });
      poolRepository.update.mockResolvedValue({ ...POOL_RECORD, zicId: 'zic-2' });

      await service.update('pool-1', { zicId: 'zic-2' });

      expect(poolRepository.update).toHaveBeenCalledWith('pool-1', { zic: { connect: { id: 'zic-2' } } });
    });

    it('leaves zicId untouched when omitted from the patch', async () => {
      poolRepository.findById.mockResolvedValue(POOL_RECORD);
      poolRepository.update.mockResolvedValue({ ...POOL_RECORD, name: 'Renamed' });

      await service.update('pool-1', { name: 'Renamed' });

      expect(zicRepository.findById).not.toHaveBeenCalled();
      expect(poolRepository.update).toHaveBeenCalledWith('pool-1', { name: 'Renamed' });
    });
  });

  describe('deactivate / reactivate', () => {
    it('flips isActive through the repository', async () => {
      poolRepository.findById.mockResolvedValue(POOL_RECORD);
      poolRepository.setActive.mockResolvedValue({ ...POOL_RECORD, isActive: false });

      await service.deactivate('pool-1');
      expect(poolRepository.setActive).toHaveBeenCalledWith('pool-1', false);
    });
  });
});
