import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, Project, ZIC } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { ZicRepository } from '../zic/zic.repository';
import { ProjectRepository } from './project.repository';
import { ProjectService } from './project.service';

/**
 * ProjectService — unit tests
 * =============================================================================
 * Builds on the `ZicService` pattern (code uniqueness + FK existence), with
 * dedicated, spec-named coverage for "projectValue must be >= 0" — exercised
 * on BOTH create and update, and confirmed to short-circuit before any
 * repository I/O (the service is the one layer every caller passes through;
 * see `ProjectService`'s header for why the re-assertion is not redundant).
 * =============================================================================
 */
describe('ProjectService', () => {
  let service: ProjectService;
  let projectRepository: {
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

  const PROJECT_RECORD: Project = {
    id: 'project-1',
    code: 'PRJ-001',
    name: 'Highway Expansion',
    description: null,
    projectValue: new Prisma.Decimal('1000000.00'),
    status: 'ACTIVE',
    isActive: true,
    plannedStartDate: null,
    plannedEndDate: null,
    actualEndDate: null,
    zicId: 'zic-1',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(async () => {
    projectRepository = {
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
        ProjectService,
        { provide: ProjectRepository, useValue: projectRepository },
        { provide: ZicRepository, useValue: zicRepository },
      ],
    }).compile();

    service = moduleRef.get(ProjectService);
  });

  describe('projectValue >= 0 ("projectValue must be >= 0")', () => {
    it('rejects a negative projectValue on create with 400 Bad Request, before any I/O', async () => {
      await expect(
        service.create({ code: 'PRJ-001', name: 'X', projectValue: -1, status: 'DRAFT', zicId: 'zic-1' }),
      ).rejects.toThrow(BadRequestException);

      expect(projectRepository.findByCode).not.toHaveBeenCalled();
      expect(zicRepository.findById).not.toHaveBeenCalled();
      expect(projectRepository.create).not.toHaveBeenCalled();
    });

    it('rejects a negative projectValue on update with 400 Bad Request, before any I/O', async () => {
      await expect(service.update('project-1', { projectValue: -0.01 })).rejects.toThrow(BadRequestException);

      expect(projectRepository.findById).not.toHaveBeenCalled();
      expect(projectRepository.update).not.toHaveBeenCalled();
    });

    it('accepts projectValue === 0 (boundary is inclusive)', async () => {
      projectRepository.findByCode.mockResolvedValue(null);
      zicRepository.findById.mockResolvedValue(ZIC_RECORD);
      projectRepository.create.mockResolvedValue({ ...PROJECT_RECORD, projectValue: new Prisma.Decimal(0) });

      await expect(
        service.create({ code: 'PRJ-001', name: 'X', projectValue: 0, status: 'DRAFT', zicId: 'zic-1' }),
      ).resolves.toBeTruthy();
    });
  });

  describe('create', () => {
    it('creates a project once code is unique and the ZIC exists', async () => {
      projectRepository.findByCode.mockResolvedValue(null);
      zicRepository.findById.mockResolvedValue(ZIC_RECORD);
      projectRepository.create.mockResolvedValue(PROJECT_RECORD);

      await expect(
        service.create({
          code: 'PRJ-001',
          name: 'Highway Expansion',
          projectValue: 1000000,
          status: 'ACTIVE',
          zicId: 'zic-1',
        }),
      ).resolves.toEqual(PROJECT_RECORD);

      expect(projectRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'PRJ-001', zic: { connect: { id: 'zic-1' } } }),
      );
    });

    it('rejects with 409 Conflict on a duplicate code', async () => {
      projectRepository.findByCode.mockResolvedValue(PROJECT_RECORD);

      await expect(
        service.create({ code: 'PRJ-001', name: 'Dup', projectValue: 1, status: 'DRAFT', zicId: 'zic-1' }),
      ).rejects.toThrow(ConflictException);
      expect(projectRepository.create).not.toHaveBeenCalled();
    });

    it('rejects with 404 Not Found when the ZIC does not exist', async () => {
      projectRepository.findByCode.mockResolvedValue(null);
      zicRepository.findById.mockResolvedValue(null);

      await expect(
        service.create({ code: 'PRJ-001', name: 'X', projectValue: 1, status: 'DRAFT', zicId: 'missing' }),
      ).rejects.toThrow(NotFoundException);
      expect(projectRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('404s before attempting the write when the project does not exist', async () => {
      projectRepository.findById.mockResolvedValue(null);

      await expect(service.update('missing', { name: 'New' })).rejects.toThrow(NotFoundException);
      expect(projectRepository.update).not.toHaveBeenCalled();
    });

    it('validates a re-assigned zicId exists', async () => {
      projectRepository.findById.mockResolvedValue(PROJECT_RECORD);
      zicRepository.findById.mockResolvedValue(null);

      await expect(service.update('project-1', { zicId: 'missing-zic' })).rejects.toThrow(NotFoundException);
      expect(projectRepository.update).not.toHaveBeenCalled();
    });

    it('updates projectValue, converting to Prisma.Decimal', async () => {
      projectRepository.findById.mockResolvedValue(PROJECT_RECORD);
      projectRepository.update.mockResolvedValue({ ...PROJECT_RECORD, projectValue: new Prisma.Decimal(2000) });

      await service.update('project-1', { projectValue: 2000 });

      expect(projectRepository.update).toHaveBeenCalledWith(
        'project-1',
        expect.objectContaining({ projectValue: expect.any(Prisma.Decimal) }),
      );
    });
  });

  describe('deactivate / reactivate', () => {
    it('flips isActive through the repository', async () => {
      projectRepository.findById.mockResolvedValue(PROJECT_RECORD);
      projectRepository.setActive.mockResolvedValue({ ...PROJECT_RECORD, isActive: false });

      await service.deactivate('project-1');
      expect(projectRepository.setActive).toHaveBeenCalledWith('project-1', false);
    });
  });
});
