import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, Project, ProjectStatusTransition, ZIC } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { AuditService } from '../../audit/audit.service';
import { WorkflowService } from '../../workflow/workflow.service';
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
 *
 * Phase 2.3 adds `transition` coverage — manual-mocking `WorkflowService`
 * and `AuditService` exactly like every repository here, so these specs
 * assert ONLY what `ProjectService.transition` itself is responsible for
 * (calling `executeTransition` with the right shape, recording the status-
 * transition row, recording the audit entry with the right metadata) without
 * re-testing `WorkflowService`'s own validation logic — that lives in
 * `workflow.service.spec.ts`, exactly the "don't re-test your dependency's
 * internals through your own spec" boundary `findById`'s 404 tests already
 * draw around `ProjectRepository`.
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
    recordStatusTransition: jest.Mock;
    findStatusTransitions: jest.Mock;
  };
  let zicRepository: { findById: jest.Mock };
  let workflowService: { executeTransition: jest.Mock };
  let auditService: { record: jest.Mock };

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

  const ACTOR = { id: 'user-1', username: 'priya.s' };

  beforeEach(async () => {
    projectRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByCode: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      setActive: jest.fn(),
      recordStatusTransition: jest.fn(),
      findStatusTransitions: jest.fn(),
    };
    zicRepository = { findById: jest.fn() };
    workflowService = { executeTransition: jest.fn() };
    auditService = { record: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProjectService,
        { provide: ProjectRepository, useValue: projectRepository },
        { provide: ZicRepository, useValue: zicRepository },
        { provide: WorkflowService, useValue: workflowService },
        { provide: AuditService, useValue: auditService },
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

  describe('transition — Project Lifecycle API (Phase 2.3 §5)', () => {
    it('404s before touching the workflow engine when the project does not exist', async () => {
      projectRepository.findById.mockResolvedValue(null);

      await expect(service.transition('missing', 'PLANNED', ACTOR)).rejects.toThrow(NotFoundException);
      expect(workflowService.executeTransition).not.toHaveBeenCalled();
      expect(projectRepository.recordStatusTransition).not.toHaveBeenCalled();
      expect(auditService.record).not.toHaveBeenCalled();
    });

    it('success: delegates to WorkflowService.executeTransition with entityType/currentState/targetState and a persist closure', async () => {
      const draftProject = { ...PROJECT_RECORD, status: 'DRAFT' };
      projectRepository.findById.mockResolvedValue(draftProject);
      workflowService.executeTransition.mockImplementation(async (params: { persist: (s: string) => Promise<unknown> }) =>
        params.persist('PLANNED'),
      );
      projectRepository.update.mockResolvedValue({ ...draftProject, status: 'PLANNED' });

      const result = await service.transition('project-1', 'PLANNED', ACTOR);

      expect(workflowService.executeTransition).toHaveBeenCalledWith(
        expect.objectContaining({
          entityType: 'Project',
          currentState: 'DRAFT',
          targetState: 'PLANNED',
          persist: expect.any(Function),
        }),
      );
      expect(projectRepository.update).toHaveBeenCalledWith('project-1', { status: 'PLANNED' });
      expect(result).toEqual({ ...draftProject, status: 'PLANNED' });
    });

    it('success: appends a permanent project_status_transitions row with the actor and from/to statuses', async () => {
      const draftProject = { ...PROJECT_RECORD, status: 'DRAFT' };
      projectRepository.findById.mockResolvedValue(draftProject);
      workflowService.executeTransition.mockImplementation(async (params: { persist: (s: string) => Promise<unknown> }) =>
        params.persist('PLANNED'),
      );
      projectRepository.update.mockResolvedValue({ ...draftProject, status: 'PLANNED' });

      await service.transition('project-1', 'PLANNED', ACTOR);

      expect(projectRepository.recordStatusTransition).toHaveBeenCalledWith({
        projectId: 'project-1',
        fromStatus: 'DRAFT',
        toStatus: 'PLANNED',
        actorUserId: 'user-1',
        actorUsername: 'priya.s',
      });
    });

    it('success: records PROJECT_STATUS_CHANGE via AuditService.record(...) directly, with { fromStatus, toStatus } metadata', async () => {
      const activeProject = { ...PROJECT_RECORD, status: 'ACTIVE' };
      projectRepository.findById.mockResolvedValue(activeProject);
      workflowService.executeTransition.mockImplementation(async (params: { persist: (s: string) => Promise<unknown> }) =>
        params.persist('ON_HOLD'),
      );
      projectRepository.update.mockResolvedValue({ ...activeProject, status: 'ON_HOLD' });

      await service.transition('project-1', 'ON_HOLD', ACTOR);

      expect(auditService.record).toHaveBeenCalledWith({
        entityType: 'Project',
        entityId: 'project-1',
        action: 'PROJECT_STATUS_CHANGE',
        actor: ACTOR,
        metadata: { fromStatus: 'ACTIVE', toStatus: 'ON_HOLD' },
      });
    });

    it('failure: propagates WorkflowService.executeTransition’s 409 ConflictException untouched, and never persists/audits', async () => {
      const completedProject = { ...PROJECT_RECORD, status: 'COMPLETED' };
      projectRepository.findById.mockResolvedValue(completedProject);
      const conflict = new ConflictException({
        message: "Cannot transition Project from 'COMPLETED' to 'ACTIVE'",
        currentState: 'COMPLETED',
        requestedState: 'ACTIVE',
        allowedStates: [],
      });
      workflowService.executeTransition.mockRejectedValue(conflict);

      await expect(service.transition('project-1', 'ACTIVE', ACTOR)).rejects.toBe(conflict);

      expect(workflowService.executeTransition).toHaveBeenCalledWith(
        expect.objectContaining({ entityType: 'Project', currentState: 'COMPLETED', targetState: 'ACTIVE' }),
      );
      expect(projectRepository.update).not.toHaveBeenCalled();
      expect(projectRepository.recordStatusTransition).not.toHaveBeenCalled();
      expect(auditService.record).not.toHaveBeenCalled();
    });
  });

  describe('getStatusTransitions — Phase 2.5 lifecycle-history read path', () => {
    const TRANSITION_RECORD: ProjectStatusTransition = {
      id: 'transition-1',
      fromStatus: 'DRAFT',
      toStatus: 'ACTIVE',
      actorUserId: 'user-1',
      actorUsername: 'priya.s',
      reason: null,
      transitionedAt: new Date('2026-01-02T00:00:00.000Z'),
      projectId: 'project-1',
    };

    it('404s before querying the transition table when the project does not exist', async () => {
      projectRepository.findById.mockResolvedValue(null);

      await expect(service.getStatusTransitions('missing')).rejects.toThrow(NotFoundException);
      expect(projectRepository.findStatusTransitions).not.toHaveBeenCalled();
    });

    it('delegates to ProjectRepository.findStatusTransitions and returns its rows verbatim, oldest-first', async () => {
      projectRepository.findById.mockResolvedValue(PROJECT_RECORD);
      projectRepository.findStatusTransitions.mockResolvedValue([TRANSITION_RECORD]);

      const result = await service.getStatusTransitions('project-1');

      expect(projectRepository.findStatusTransitions).toHaveBeenCalledWith('project-1');
      expect(result).toEqual([TRANSITION_RECORD]);
    });

    it('returns an empty array — not a 404 — for a project that exists but has no recorded transitions yet', async () => {
      projectRepository.findById.mockResolvedValue(PROJECT_RECORD);
      projectRepository.findStatusTransitions.mockResolvedValue([]);

      await expect(service.getStatusTransitions('project-1')).resolves.toEqual([]);
    });
  });
});
