import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, Project, ProjectFinancial } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { AuditService } from '../../audit/audit.service';
import { WorkflowService } from '../../workflow/workflow.service';
import { ProjectRepository } from '../project/project.repository';
import { ProjectFinancialRepository } from './project-financial.repository';
import { ProjectFinancialService, SUPPORTED_CURRENCIES } from './project-financial.service';

/**
 * ProjectFinancialService — unit tests
 * =============================================================================
 * Mirrors `ProjectService`/`AllocationService`'s manual-mock
 * `Test.createTestingModule` pattern. Covers every rule the Phase 2.2 brief
 * names for this service:
 *   - CRUD operations (create/findById/findByProjectId/findAll/update/
 *     deactivate/reactivate)
 *   - Budget validation (budgetedCost/actualCost/contractValue >= 0)
 *   - Currency handling (`SUPPORTED_CURRENCIES` allow-list)
 *   - Variance calculations (`withVariance` — exercised indirectly through
 *     every method that returns a `ProjectFinancialWithVariance`)
 *   - FK existence (`projectId`) and the 1:1 "at most one financial record
 *     per project" uniqueness rule
 * =============================================================================
 */
describe('ProjectFinancialService', () => {
  let service: ProjectFinancialService;
  let projectFinancialRepository: {
    create: jest.Mock;
    findById: jest.Mock;
    findByProjectId: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
    setActive: jest.Mock;
  };
  let projectRepository: { findById: jest.Mock };
  let workflowService: { executeTransition: jest.Mock };
  let auditService: { record: jest.Mock };

  const ACTOR = { id: 'user-1', username: 'priya.s' };

  const PROJECT_RECORD = { id: 'project-1' } as Project;

  const baseFinancial = (overrides: Partial<ProjectFinancial> = {}): ProjectFinancial => ({
    id: 'fin-1',
    budgetedCost: new Prisma.Decimal('1000.00'),
    actualCost: null,
    contractValue: null,
    currency: 'INR',
    varianceNotes: null,
    isActive: true,
    projectId: 'project-1',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  });

  const baseDto = (
    overrides: Partial<{ budgetedCost: number; actualCost: number; contractValue: number; currency: string }> = {},
  ) => ({
    projectId: 'project-1',
    budgetedCost: 1000,
    ...overrides,
  });

  beforeEach(async () => {
    projectFinancialRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByProjectId: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      setActive: jest.fn(),
    };
    projectRepository = { findById: jest.fn().mockResolvedValue(PROJECT_RECORD) };
    workflowService = { executeTransition: jest.fn() };
    auditService = { record: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProjectFinancialService,
        { provide: ProjectFinancialRepository, useValue: projectFinancialRepository },
        { provide: ProjectRepository, useValue: projectRepository },
        { provide: WorkflowService, useValue: workflowService },
        { provide: AuditService, useValue: auditService },
      ],
    }).compile();

    service = moduleRef.get(ProjectFinancialService);
    projectFinancialRepository.findByProjectId.mockResolvedValue(null);
  });

  describe('Budget validation — costs must be >= 0', () => {
    it('rejects a negative budgetedCost on create, before any I/O', async () => {
      await expect(service.create(baseDto({ budgetedCost: -1 }))).rejects.toThrow(BadRequestException);
      expect(projectRepository.findById).not.toHaveBeenCalled();
      expect(projectFinancialRepository.create).not.toHaveBeenCalled();
    });

    it('rejects a negative actualCost on create', async () => {
      await expect(service.create(baseDto({ actualCost: -5 }))).rejects.toThrow(BadRequestException);
      expect(projectFinancialRepository.create).not.toHaveBeenCalled();
    });

    it('rejects a negative contractValue on create', async () => {
      await expect(service.create(baseDto({ contractValue: -5 }))).rejects.toThrow(BadRequestException);
      expect(projectFinancialRepository.create).not.toHaveBeenCalled();
    });

    it('rejects a negative figure on update, before loading the existing record', async () => {
      await expect(service.update('fin-1', { actualCost: -1 })).rejects.toThrow(BadRequestException);
      expect(projectFinancialRepository.findById).not.toHaveBeenCalled();
      expect(projectFinancialRepository.update).not.toHaveBeenCalled();
    });

    it('accepts zero as a valid boundary for every cost field', async () => {
      projectFinancialRepository.create.mockResolvedValue(
        baseFinancial({ budgetedCost: new Prisma.Decimal(0), actualCost: new Prisma.Decimal(0), contractValue: new Prisma.Decimal(0) }),
      );
      await expect(
        service.create(baseDto({ budgetedCost: 0, actualCost: 0, contractValue: 0 })),
      ).resolves.toBeTruthy();
    });
  });

  describe('Currency handling — SUPPORTED_CURRENCIES allow-list', () => {
    it('rejects an unsupported currency on create', async () => {
      await expect(service.create(baseDto({ currency: 'XYZ' }))).rejects.toThrow(BadRequestException);
      expect(projectFinancialRepository.create).not.toHaveBeenCalled();
    });

    it('rejects an unsupported currency on update', async () => {
      await expect(service.update('fin-1', { currency: 'XYZ' })).rejects.toThrow(BadRequestException);
      expect(projectFinancialRepository.findById).not.toHaveBeenCalled();
    });

    it('accepts every currency in SUPPORTED_CURRENCIES', async () => {
      for (const currency of SUPPORTED_CURRENCIES) {
        projectFinancialRepository.create.mockResolvedValue(baseFinancial({ currency }));
        await expect(service.create(baseDto({ currency }))).resolves.toBeTruthy();
      }
    });
  });

  describe('FK existence (projectId) and 1:1 uniqueness', () => {
    it('rejects with 404 when the project does not exist', async () => {
      projectRepository.findById.mockResolvedValue(null);

      await expect(service.create(baseDto())).rejects.toThrow(NotFoundException);
      expect(projectFinancialRepository.create).not.toHaveBeenCalled();
    });

    it('rejects with 409 when the project already has a financial record', async () => {
      projectFinancialRepository.findByProjectId.mockResolvedValue(baseFinancial());

      await expect(service.create(baseDto())).rejects.toThrow(ConflictException);
      expect(projectFinancialRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('create — converts to Prisma.Decimal and connects the project', () => {
    it('persists Decimal-converted figures and a `connect` on the FK', async () => {
      projectFinancialRepository.create.mockResolvedValue(baseFinancial());

      await service.create(baseDto({ budgetedCost: 1000, actualCost: 900, contractValue: 1200, currency: 'USD' }));

      expect(projectFinancialRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          budgetedCost: expect.any(Prisma.Decimal),
          actualCost: expect.any(Prisma.Decimal),
          contractValue: expect.any(Prisma.Decimal),
          currency: 'USD',
          project: { connect: { id: 'project-1' } },
        }),
      );
    });
  });

  describe('Variance calculations', () => {
    it('returns null variance/variancePercent when actualCost is null', async () => {
      projectFinancialRepository.findById.mockResolvedValue(baseFinancial({ actualCost: null }));

      const result = await service.findById('fin-1');

      expect(result.variance).toBeNull();
      expect(result.variancePercent).toBeNull();
    });

    it('computes variance = actualCost - budgetedCost, signed (over budget ⇒ positive)', async () => {
      projectFinancialRepository.findById.mockResolvedValue(
        baseFinancial({ budgetedCost: new Prisma.Decimal('1000.00'), actualCost: new Prisma.Decimal('1200.00') }),
      );

      const result = await service.findById('fin-1');

      expect(result.variance).toBe('200');
      expect(result.variancePercent).toBe(20);
    });

    it('computes variance as negative when under budget', async () => {
      projectFinancialRepository.findById.mockResolvedValue(
        baseFinancial({ budgetedCost: new Prisma.Decimal('1000.00'), actualCost: new Prisma.Decimal('800.00') }),
      );

      const result = await service.findById('fin-1');

      expect(result.variance).toBe('-200');
      expect(result.variancePercent).toBe(-20);
    });

    it('returns a null variancePercent (not Infinity/NaN) when budgetedCost is zero', async () => {
      projectFinancialRepository.findById.mockResolvedValue(
        baseFinancial({ budgetedCost: new Prisma.Decimal('0.00'), actualCost: new Prisma.Decimal('100.00') }),
      );

      const result = await service.findById('fin-1');

      expect(result.variance).toBe('100');
      expect(result.variancePercent).toBeNull();
    });
  });

  describe('findById / findByProjectId — 404 shape', () => {
    it('404s when the record does not exist by id', async () => {
      projectFinancialRepository.findById.mockResolvedValue(null);
      await expect(service.findById('missing')).rejects.toThrow(NotFoundException);
    });

    it('404s when the project has no financial record', async () => {
      projectFinancialRepository.findByProjectId.mockResolvedValue(null);
      await expect(service.findByProjectId('project-1')).rejects.toThrow(NotFoundException);
    });

    it('returns the enriched record when found by projectId', async () => {
      projectFinancialRepository.findByProjectId.mockResolvedValue(baseFinancial());
      const result = await service.findByProjectId('project-1');
      expect(result.id).toBe('fin-1');
      expect(result).toHaveProperty('variance');
    });
  });

  describe('findAll — enriches every record with variance', () => {
    it('maps variance over the full result set', async () => {
      projectFinancialRepository.findMany.mockResolvedValue([
        baseFinancial({ id: 'a', actualCost: new Prisma.Decimal('1100.00') }),
        baseFinancial({ id: 'b', actualCost: null }),
      ]);

      const results = await service.findAll({ projectId: 'project-1' });

      expect(results).toHaveLength(2);
      expect(results[0].variance).toBe('100');
      expect(results[1].variance).toBeNull();
    });
  });

  describe('update — success / 404 / Decimal conversion', () => {
    it('404s before any write when the record does not exist', async () => {
      projectFinancialRepository.findById.mockResolvedValue(null);

      await expect(service.update('missing', { budgetedCost: 500 })).rejects.toThrow(NotFoundException);
      expect(projectFinancialRepository.update).not.toHaveBeenCalled();
    });

    it('builds a conditional-spread Prisma.ProjectFinancialUpdateInput with Decimal conversion', async () => {
      projectFinancialRepository.findById.mockResolvedValue(baseFinancial());
      projectFinancialRepository.update.mockResolvedValue(baseFinancial({ actualCost: new Prisma.Decimal('950.00') }));

      await service.update('fin-1', { actualCost: 950, varianceNotes: 'tracking ahead of plan' });

      expect(projectFinancialRepository.update).toHaveBeenCalledWith('fin-1', {
        actualCost: expect.any(Prisma.Decimal),
        varianceNotes: 'tracking ahead of plan',
      });
    });

    it('omits fields the patch does not mention (no spurious overwrites)', async () => {
      projectFinancialRepository.findById.mockResolvedValue(baseFinancial());
      projectFinancialRepository.update.mockResolvedValue(baseFinancial({ currency: 'USD' }));

      await service.update('fin-1', { currency: 'USD' });

      expect(projectFinancialRepository.update).toHaveBeenCalledWith('fin-1', { currency: 'USD' });
    });
  });

  describe('deactivate / reactivate', () => {
    it('deactivate: 404s before writing when the record does not exist', async () => {
      projectFinancialRepository.findById.mockResolvedValue(null);
      await expect(service.deactivate('missing')).rejects.toThrow(NotFoundException);
      expect(projectFinancialRepository.setActive).not.toHaveBeenCalled();
    });

    it('deactivate: flips isActive to false via setActive', async () => {
      projectFinancialRepository.findById.mockResolvedValue(baseFinancial({ isActive: true }));
      projectFinancialRepository.setActive.mockResolvedValue(baseFinancial({ isActive: false }));

      const result = await service.deactivate('fin-1');

      expect(projectFinancialRepository.setActive).toHaveBeenCalledWith('fin-1', false);
      expect(result.isActive).toBe(false);
    });

    it('reactivate: flips isActive to true via setActive', async () => {
      projectFinancialRepository.findById.mockResolvedValue(baseFinancial({ isActive: false }));
      projectFinancialRepository.setActive.mockResolvedValue(baseFinancial({ isActive: true }));

      const result = await service.reactivate('fin-1');

      expect(projectFinancialRepository.setActive).toHaveBeenCalledWith('fin-1', true);
      expect(result.isActive).toBe(true);
    });
  });

  describe('transition — Financial Lifecycle API (Phase 2.3 §6)', () => {
    it('404s before touching the workflow engine when the record does not exist', async () => {
      projectFinancialRepository.findById.mockResolvedValue(null);

      await expect(service.transition('missing', 'REVIEW', ACTOR)).rejects.toThrow(NotFoundException);
      expect(workflowService.executeTransition).not.toHaveBeenCalled();
      expect(auditService.record).not.toHaveBeenCalled();
    });

    it('success: delegates to WorkflowService.executeTransition with entityType/currentState/targetState and a persist closure that updates `status`', async () => {
      const draftFinancial = baseFinancial({ status: 'DRAFT' });
      projectFinancialRepository.findById.mockResolvedValue(draftFinancial);
      workflowService.executeTransition.mockImplementation(async (params: { persist: (s: string) => Promise<unknown> }) =>
        params.persist('REVIEW'),
      );
      projectFinancialRepository.update.mockResolvedValue(baseFinancial({ status: 'REVIEW' }));

      const result = await service.transition('fin-1', 'REVIEW', ACTOR);

      expect(workflowService.executeTransition).toHaveBeenCalledWith(
        expect.objectContaining({
          entityType: 'ProjectFinancial',
          currentState: 'DRAFT',
          targetState: 'REVIEW',
          persist: expect.any(Function),
        }),
      );
      expect(projectFinancialRepository.update).toHaveBeenCalledWith('fin-1', { status: 'REVIEW' });
      // returns the variance-enriched shape — `transition` wraps the persisted record in `withVariance`, like every other mutator here
      expect(result).toHaveProperty('variance');
      expect(result.status).toBe('REVIEW');
    });

    it('success: records PROJECT_FINANCIAL_STATUS_CHANGE via AuditService.record(...) directly, with { fromStatus, toStatus } metadata', async () => {
      const reviewFinancial = baseFinancial({ status: 'REVIEW' });
      projectFinancialRepository.findById.mockResolvedValue(reviewFinancial);
      workflowService.executeTransition.mockImplementation(async (params: { persist: (s: string) => Promise<unknown> }) =>
        params.persist('APPROVED'),
      );
      projectFinancialRepository.update.mockResolvedValue(baseFinancial({ status: 'APPROVED' }));

      await service.transition('fin-1', 'APPROVED', ACTOR);

      expect(auditService.record).toHaveBeenCalledWith({
        entityType: 'ProjectFinancial',
        entityId: 'fin-1',
        action: 'PROJECT_FINANCIAL_STATUS_CHANGE',
        actor: ACTOR,
        metadata: { fromStatus: 'REVIEW', toStatus: 'APPROVED' },
      });
    });

    it('failure: propagates WorkflowService.executeTransition’s 409 ConflictException untouched, and never persists/audits', async () => {
      const lockedFinancial = baseFinancial({ status: 'LOCKED' });
      projectFinancialRepository.findById.mockResolvedValue(lockedFinancial);
      const conflict = new ConflictException({
        message: "Cannot transition ProjectFinancial from 'LOCKED' to 'DRAFT'",
        currentState: 'LOCKED',
        requestedState: 'DRAFT',
        allowedStates: [],
      });
      workflowService.executeTransition.mockRejectedValue(conflict);

      await expect(service.transition('fin-1', 'DRAFT', ACTOR)).rejects.toBe(conflict);

      expect(workflowService.executeTransition).toHaveBeenCalledWith(
        expect.objectContaining({ entityType: 'ProjectFinancial', currentState: 'LOCKED', targetState: 'DRAFT' }),
      );
      expect(projectFinancialRepository.update).not.toHaveBeenCalled();
      expect(auditService.record).not.toHaveBeenCalled();
    });
  });
});
