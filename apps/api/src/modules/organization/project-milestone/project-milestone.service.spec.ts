import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Project, ProjectMilestone } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { AuditService } from '../../audit/audit.service';
import { WorkflowService } from '../../workflow/workflow.service';
import { ProjectRepository } from '../project/project.repository';
import { ProjectMilestoneRepository } from './project-milestone.repository';
import { MILESTONE_STATUS_VOCABULARY, ProjectMilestoneService } from './project-milestone.service';

/**
 * ProjectMilestoneService — unit tests
 * =============================================================================
 * Mirrors `AllocationService`/`ProjectService`'s manual-mock
 * `Test.createTestingModule` pattern. Covers every rule the Phase 2.2 brief
 * names for this service:
 *   - CRUD operations (create/findById/findAll/update)
 *   - Sequence enforcement (>= 1, AND uniqueness-within-project as a 409)
 *   - Planned vs Actual validation (COMPLETED requires an actualDate)
 *   - Status updates (validated against MILESTONE_STATUS_VOCABULARY, merged
 *     onto the existing record before re-validation — mirrors
 *     AllocationService.update's merge-then-validate posture)
 *   - FK existence (projectId)
 * =============================================================================
 */
describe('ProjectMilestoneService', () => {
  let service: ProjectMilestoneService;
  let projectMilestoneRepository: {
    create: jest.Mock;
    findById: jest.Mock;
    findByProjectIdAndSequence: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
  };
  let projectRepository: { findById: jest.Mock };
  let workflowService: { executeTransition: jest.Mock };
  let auditService: { record: jest.Mock };

  const ACTOR = { id: 'user-1', username: 'priya.s' };

  const PROJECT_RECORD = { id: 'project-1' } as Project;

  const baseMilestone = (overrides: Partial<ProjectMilestone> = {}): ProjectMilestone => ({
    id: 'mile-1',
    sequence: 1,
    title: 'Kickoff',
    description: null,
    plannedDate: new Date('2026-02-01T00:00:00.000Z'),
    actualDate: null,
    status: 'PLANNED',
    projectId: 'project-1',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  });

  const baseDto = (
    overrides: Partial<{ sequence: number; title: string; plannedDate: string; actualDate: string; status: string }> = {},
  ) => ({
    projectId: 'project-1',
    sequence: 1,
    title: 'Kickoff',
    plannedDate: '2026-02-01T00:00:00.000Z',
    status: 'PLANNED',
    ...overrides,
  });

  beforeEach(async () => {
    projectMilestoneRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByProjectIdAndSequence: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    };
    projectRepository = { findById: jest.fn().mockResolvedValue(PROJECT_RECORD) };
    workflowService = { executeTransition: jest.fn() };
    auditService = { record: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProjectMilestoneService,
        { provide: ProjectMilestoneRepository, useValue: projectMilestoneRepository },
        { provide: ProjectRepository, useValue: projectRepository },
        { provide: WorkflowService, useValue: workflowService },
        { provide: AuditService, useValue: auditService },
      ],
    }).compile();

    service = moduleRef.get(ProjectMilestoneService);
    projectMilestoneRepository.findByProjectIdAndSequence.mockResolvedValue(null);
  });

  describe('Sequence enforcement — must be >= 1 AND unique within project', () => {
    it('rejects sequence 0 on create, before any I/O', async () => {
      await expect(service.create(baseDto({ sequence: 0 }))).rejects.toThrow(BadRequestException);
      expect(projectRepository.findById).not.toHaveBeenCalled();
      expect(projectMilestoneRepository.create).not.toHaveBeenCalled();
    });

    it('rejects a negative sequence on update, before loading the existing record', async () => {
      await expect(service.update('mile-1', { sequence: -1 })).rejects.toThrow(BadRequestException);
      expect(projectMilestoneRepository.findById).not.toHaveBeenCalled();
    });

    it('rejects with 409 when the project already has a milestone at that sequence', async () => {
      projectMilestoneRepository.findByProjectIdAndSequence.mockResolvedValue(baseMilestone({ id: 'other' }));

      await expect(service.create(baseDto({ sequence: 1 }))).rejects.toThrow(ConflictException);
      expect(projectMilestoneRepository.create).not.toHaveBeenCalled();
    });

    it('allows create when no milestone occupies that sequence yet', async () => {
      projectMilestoneRepository.findByProjectIdAndSequence.mockResolvedValue(null);
      projectMilestoneRepository.create.mockResolvedValue(baseMilestone());

      await expect(service.create(baseDto())).resolves.toBeTruthy();
      expect(projectMilestoneRepository.create).toHaveBeenCalled();
    });

    it('update: excludes the row being revised from its own sequence-uniqueness check', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(baseMilestone({ id: 'mile-1', sequence: 1 }));
      projectMilestoneRepository.findByProjectIdAndSequence.mockResolvedValue(baseMilestone({ id: 'mile-1', sequence: 2 }));
      projectMilestoneRepository.update.mockResolvedValue(baseMilestone({ sequence: 2 }));

      await service.update('mile-1', { sequence: 2 });

      expect(projectMilestoneRepository.findByProjectIdAndSequence).toHaveBeenCalledWith('project-1', 2);
      expect(projectMilestoneRepository.update).toHaveBeenCalled();
    });

    it('update: rejects with 409 when the target sequence is occupied by ANOTHER milestone', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(baseMilestone({ id: 'mile-1', sequence: 1 }));
      projectMilestoneRepository.findByProjectIdAndSequence.mockResolvedValue(baseMilestone({ id: 'someone-else', sequence: 3 }));

      await expect(service.update('mile-1', { sequence: 3 })).rejects.toThrow(ConflictException);
      expect(projectMilestoneRepository.update).not.toHaveBeenCalled();
    });

    it('update: skips the uniqueness check entirely when sequence is unchanged', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(baseMilestone({ id: 'mile-1', sequence: 1 }));
      projectMilestoneRepository.update.mockResolvedValue(baseMilestone({ title: 'Renamed' }));

      await service.update('mile-1', { sequence: 1, title: 'Renamed' });

      expect(projectMilestoneRepository.findByProjectIdAndSequence).not.toHaveBeenCalled();
    });
  });

  describe('Status vocabulary — MILESTONE_STATUS_VOCABULARY', () => {
    it('rejects an unrecognised status on create', async () => {
      await expect(service.create(baseDto({ status: 'BOGUS' }))).rejects.toThrow(BadRequestException);
      expect(projectMilestoneRepository.create).not.toHaveBeenCalled();
    });

    it('rejects an unrecognised status on update', async () => {
      await expect(service.update('mile-1', { status: 'BOGUS' })).rejects.toThrow(BadRequestException);
      expect(projectMilestoneRepository.findById).not.toHaveBeenCalled();
    });

    it('accepts every status in MILESTONE_STATUS_VOCABULARY (with actualDate where COMPLETED requires it)', async () => {
      for (const status of MILESTONE_STATUS_VOCABULARY) {
        projectMilestoneRepository.create.mockResolvedValue(baseMilestone({ status }));
        const dto =
          status === 'COMPLETED'
            ? baseDto({ status, actualDate: '2026-03-01T00:00:00.000Z' })
            : baseDto({ status });
        await expect(service.create(dto)).resolves.toBeTruthy();
      }
    });
  });

  describe('Planned vs Actual validation — COMPLETED requires an actualDate', () => {
    it('rejects creating a COMPLETED milestone with no actualDate', async () => {
      await expect(service.create(baseDto({ status: 'COMPLETED' }))).rejects.toThrow(BadRequestException);
      expect(projectMilestoneRepository.create).not.toHaveBeenCalled();
    });

    it('allows creating a COMPLETED milestone WITH an actualDate', async () => {
      projectMilestoneRepository.create.mockResolvedValue(
        baseMilestone({ status: 'COMPLETED', actualDate: new Date('2026-03-01T00:00:00.000Z') }),
      );

      await expect(
        service.create(baseDto({ status: 'COMPLETED', actualDate: '2026-03-01T00:00:00.000Z' })),
      ).resolves.toBeTruthy();
    });

    it('does NOT require an actualDate for CANCELLED (the other terminal status)', async () => {
      projectMilestoneRepository.create.mockResolvedValue(baseMilestone({ status: 'CANCELLED' }));

      await expect(service.create(baseDto({ status: 'CANCELLED' }))).resolves.toBeTruthy();
    });

    it('update: rejects transitioning to COMPLETED when neither the patch nor the existing record carries an actualDate', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(baseMilestone({ status: 'IN_PROGRESS', actualDate: null }));

      await expect(service.update('mile-1', { status: 'COMPLETED' })).rejects.toThrow(BadRequestException);
      expect(projectMilestoneRepository.update).not.toHaveBeenCalled();
    });

    it('update: allows transitioning to COMPLETED when the EXISTING record already carries an actualDate', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(
        baseMilestone({ status: 'IN_PROGRESS', actualDate: new Date('2026-03-01T00:00:00.000Z') }),
      );
      projectMilestoneRepository.update.mockResolvedValue(baseMilestone({ status: 'COMPLETED' }));

      await expect(service.update('mile-1', { status: 'COMPLETED' })).resolves.toBeTruthy();
      expect(projectMilestoneRepository.update).toHaveBeenCalled();
    });

    it('update: allows transitioning to COMPLETED when the PATCH supplies the actualDate', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(baseMilestone({ status: 'IN_PROGRESS', actualDate: null }));
      projectMilestoneRepository.update.mockResolvedValue(baseMilestone({ status: 'COMPLETED' }));

      await expect(
        service.update('mile-1', { status: 'COMPLETED', actualDate: '2026-03-01T00:00:00.000Z' }),
      ).resolves.toBeTruthy();
    });

    it('update: an already-COMPLETED milestone stays valid when the patch touches unrelated fields', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(
        baseMilestone({ status: 'COMPLETED', actualDate: new Date('2026-03-01T00:00:00.000Z') }),
      );
      projectMilestoneRepository.update.mockResolvedValue(baseMilestone({ title: 'Renamed', status: 'COMPLETED' }));

      await expect(service.update('mile-1', { title: 'Renamed' })).resolves.toBeTruthy();
    });
  });

  describe('FK existence (projectId)', () => {
    it('rejects with 404 when the project does not exist', async () => {
      projectRepository.findById.mockResolvedValue(null);

      await expect(service.create(baseDto())).rejects.toThrow(NotFoundException);
      expect(projectMilestoneRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('create — persists with a `connect` on the FK and a converted Date', () => {
    it('passes plannedDate/actualDate as Date instances and connects the project', async () => {
      projectMilestoneRepository.create.mockResolvedValue(baseMilestone());

      await service.create(baseDto({ plannedDate: '2026-02-01T00:00:00.000Z' }));

      expect(projectMilestoneRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          plannedDate: new Date('2026-02-01T00:00:00.000Z'),
          status: 'PLANNED',
          project: { connect: { id: 'project-1' } },
        }),
      );
    });
  });

  describe('findById / findAll', () => {
    it('404s when the milestone does not exist', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(null);
      await expect(service.findById('missing')).rejects.toThrow(NotFoundException);
    });

    it('findAll passes filters straight through to the repository', async () => {
      projectMilestoneRepository.findMany.mockResolvedValue([baseMilestone()]);

      const results = await service.findAll({ projectId: 'project-1', status: 'PLANNED' });

      expect(projectMilestoneRepository.findMany).toHaveBeenCalledWith({ projectId: 'project-1', status: 'PLANNED' });
      expect(results).toHaveLength(1);
    });
  });

  describe('update — success / 404 / conditional-spread merge', () => {
    it('404s before any write when the milestone does not exist', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(null);

      await expect(service.update('missing', { title: 'New title' })).rejects.toThrow(NotFoundException);
      expect(projectMilestoneRepository.update).not.toHaveBeenCalled();
    });

    it('builds a conditional-spread Prisma.ProjectMilestoneUpdateInput, omitting untouched fields', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(baseMilestone());
      projectMilestoneRepository.update.mockResolvedValue(baseMilestone({ title: 'Renamed' }));

      await service.update('mile-1', { title: 'Renamed' });

      expect(projectMilestoneRepository.update).toHaveBeenCalledWith('mile-1', { title: 'Renamed' });
    });

    it('converts plannedDate/actualDate strings to Date instances on update', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(baseMilestone({ status: 'IN_PROGRESS' }));
      projectMilestoneRepository.update.mockResolvedValue(baseMilestone({ status: 'COMPLETED' }));

      await service.update('mile-1', { plannedDate: '2026-02-15T00:00:00.000Z', actualDate: '2026-02-20T00:00:00.000Z', status: 'COMPLETED' });

      expect(projectMilestoneRepository.update).toHaveBeenCalledWith('mile-1', {
        plannedDate: new Date('2026-02-15T00:00:00.000Z'),
        actualDate: new Date('2026-02-20T00:00:00.000Z'),
        status: 'COMPLETED',
      });
    });
  });

  describe('transition — Milestone Lifecycle API (Phase 2.3 §7)', () => {
    it('404s before touching the workflow engine when the milestone does not exist', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(null);

      await expect(service.transition('missing', 'IN_PROGRESS', ACTOR)).rejects.toThrow(NotFoundException);
      expect(workflowService.executeTransition).not.toHaveBeenCalled();
      expect(auditService.record).not.toHaveBeenCalled();
    });

    it('re-asserts Rule 3 (Planned vs Actual) BEFORE invoking the workflow engine — rejects COMPLETED with no actualDate on the existing record', async () => {
      projectMilestoneRepository.findById.mockResolvedValue(
        baseMilestone({ status: 'IN_PROGRESS', actualDate: null }),
      );

      await expect(service.transition('mile-1', 'COMPLETED', ACTOR)).rejects.toThrow(BadRequestException);

      // The validation-bypass guard: must short-circuit BEFORE delegating, not after
      expect(workflowService.executeTransition).not.toHaveBeenCalled();
      expect(auditService.record).not.toHaveBeenCalled();
    });

    it('allows transitioning to COMPLETED when the EXISTING record already carries an actualDate', async () => {
      const inProgress = baseMilestone({ status: 'IN_PROGRESS', actualDate: new Date('2026-03-01T00:00:00.000Z') });
      projectMilestoneRepository.findById.mockResolvedValue(inProgress);
      workflowService.executeTransition.mockImplementation(async (params: { persist: (s: string) => Promise<unknown> }) =>
        params.persist('COMPLETED'),
      );
      projectMilestoneRepository.update.mockResolvedValue(baseMilestone({ status: 'COMPLETED', actualDate: inProgress.actualDate }));

      await expect(service.transition('mile-1', 'COMPLETED', ACTOR)).resolves.toBeTruthy();
      expect(workflowService.executeTransition).toHaveBeenCalled();
    });

    it('success: delegates to WorkflowService.executeTransition with entityType/currentState/targetState and a persist closure that updates `status`', async () => {
      const plannedMilestone = baseMilestone({ status: 'PLANNED' });
      projectMilestoneRepository.findById.mockResolvedValue(plannedMilestone);
      workflowService.executeTransition.mockImplementation(async (params: { persist: (s: string) => Promise<unknown> }) =>
        params.persist('IN_PROGRESS'),
      );
      projectMilestoneRepository.update.mockResolvedValue(baseMilestone({ status: 'IN_PROGRESS' }));

      const result = await service.transition('mile-1', 'IN_PROGRESS', ACTOR);

      expect(workflowService.executeTransition).toHaveBeenCalledWith(
        expect.objectContaining({
          entityType: 'ProjectMilestone',
          currentState: 'PLANNED',
          targetState: 'IN_PROGRESS',
          persist: expect.any(Function),
        }),
      );
      expect(projectMilestoneRepository.update).toHaveBeenCalledWith('mile-1', { status: 'IN_PROGRESS' });
      expect(result.status).toBe('IN_PROGRESS');
    });

    it('success: records PROJECT_MILESTONE_STATUS_CHANGE via AuditService.record(...) directly, with { fromStatus, toStatus } metadata', async () => {
      const inProgress = baseMilestone({ status: 'IN_PROGRESS', actualDate: null });
      projectMilestoneRepository.findById.mockResolvedValue(inProgress);
      workflowService.executeTransition.mockImplementation(async (params: { persist: (s: string) => Promise<unknown> }) =>
        params.persist('DELAYED'),
      );
      projectMilestoneRepository.update.mockResolvedValue(baseMilestone({ status: 'DELAYED' }));

      await service.transition('mile-1', 'DELAYED', ACTOR);

      expect(auditService.record).toHaveBeenCalledWith({
        entityType: 'ProjectMilestone',
        entityId: 'mile-1',
        action: 'PROJECT_MILESTONE_STATUS_CHANGE',
        actor: ACTOR,
        metadata: { fromStatus: 'IN_PROGRESS', toStatus: 'DELAYED' },
      });
    });

    it('failure: propagates WorkflowService.executeTransition’s 409 ConflictException untouched, and never persists/audits', async () => {
      const completedMilestone = baseMilestone({ status: 'COMPLETED', actualDate: new Date('2026-03-01T00:00:00.000Z') });
      projectMilestoneRepository.findById.mockResolvedValue(completedMilestone);
      const conflict = new ConflictException({
        message: "Cannot transition ProjectMilestone from 'COMPLETED' to 'IN_PROGRESS'",
        currentState: 'COMPLETED',
        requestedState: 'IN_PROGRESS',
        allowedStates: [],
      });
      workflowService.executeTransition.mockRejectedValue(conflict);

      await expect(service.transition('mile-1', 'IN_PROGRESS', ACTOR)).rejects.toBe(conflict);

      expect(workflowService.executeTransition).toHaveBeenCalledWith(
        expect.objectContaining({ entityType: 'ProjectMilestone', currentState: 'COMPLETED', targetState: 'IN_PROGRESS' }),
      );
      expect(projectMilestoneRepository.update).not.toHaveBeenCalled();
      expect(auditService.record).not.toHaveBeenCalled();
    });
  });
});
