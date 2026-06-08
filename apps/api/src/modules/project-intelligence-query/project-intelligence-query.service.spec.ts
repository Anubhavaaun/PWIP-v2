import { NotFoundException } from '@nestjs/common';
import { Prisma, Project, ProjectFinancial, ProjectMilestone, ProjectScheduleMetric, ProjectStatusTransition } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { CalculatedMetricsService } from '../calculated-metrics/calculated-metrics.service';
import { ProjectFinancialService } from '../organization/project-financial/project-financial.service';
import { ProjectMilestoneService } from '../organization/project-milestone/project-milestone.service';
import { ProjectService } from '../organization/project/project.service';
import { ProjectIntelligenceQueryService } from './project-intelligence-query.service';

/**
 * ProjectIntelligenceQueryService — unit tests
 * =============================================================================
 * Exercises this service as the pure COMPOSING FAÇADE its header documents —
 * every dependency is a manually-mocked SERVICE (never a repository), mirroring
 * the shape of the service under test itself, not `OrganizationQueryService`'s
 * raw-Prisma-projection spec shape (there is no Prisma to mock here at all).
 *
 * Three concerns, deliberately separated:
 *   1. The project itself: 404s loudly, before composing anything.
 *   2. The two strictly-1:1 OPTIONAL sub-resources (`financial`/
 *      `scheduleMetric`): `loadOptional`'s `404 → null` translation, proven
 *      both ways (present AND absent) for each.
 *   3. The two always-array sub-resources (`milestones`/`lifecycleHistory`):
 *      passed through verbatim, including the empty-array case.
 *
 * Every assertion checks WHICH SERVICE METHOD was called and WITH WHAT — never
 * re-computing a variance/schedule-stress/classification figure to compare
 * against, which would silently re-introduce the exact duplication this
 * service (and these tests) exist to rule out. "Was the right reuse-target
 * called, and is its output passed through untouched?" is the entire
 * question this spec asks.
 * =============================================================================
 */
describe('ProjectIntelligenceQueryService', () => {
  let service: ProjectIntelligenceQueryService;
  let projectService: { findById: jest.Mock; getStatusTransitions: jest.Mock };
  let projectFinancialService: { findByProjectId: jest.Mock };
  let projectMilestoneService: { findAll: jest.Mock };
  let calculatedMetricsService: { getScheduleMetric: jest.Mock };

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

  const FINANCIAL_RECORD: ProjectFinancial = {
    id: 'financial-1',
    projectId: 'project-1',
    budgetedCost: new Prisma.Decimal('500000.00'),
    actualCost: new Prisma.Decimal('525000.00'),
    contractValue: new Prisma.Decimal('600000.00'),
    currency: 'INR',
    status: 'APPROVED',
    varianceNotes: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const FINANCIAL_WITH_VARIANCE = { ...FINANCIAL_RECORD, variance: '25000', variancePercent: 5 };

  const MILESTONE_RECORD: ProjectMilestone = {
    id: 'milestone-1',
    projectId: 'project-1',
    sequence: 1,
    title: 'Foundation complete',
    description: null,
    plannedDate: new Date('2026-02-01T00:00:00.000Z'),
    actualDate: null,
    status: 'IN_PROGRESS',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const TRANSITION_RECORD: ProjectStatusTransition = {
    id: 'transition-1',
    projectId: 'project-1',
    fromStatus: 'DRAFT',
    toStatus: 'ACTIVE',
    actorUserId: 'user-1',
    actorUsername: 'priya.s',
    reason: null,
    transitionedAt: new Date('2026-01-02T00:00:00.000Z'),
  };

  const SCHEDULE_METRIC_RECORD: ProjectScheduleMetric = {
    id: 'metric-1',
    projectId: 'project-1',
    totalMilestones: 4,
    totalDelayedDays: 6,
    totalOverdueDays: 0,
    scheduleStressScore: new Prisma.Decimal('1.5'),
    classification: 'LOW_RISK',
    calculatedAt: new Date('2026-06-01T00:00:00.000Z'),
    calculatedByUserId: 'user-1',
  };

  beforeEach(async () => {
    projectService = { findById: jest.fn(), getStatusTransitions: jest.fn() };
    projectFinancialService = { findByProjectId: jest.fn() };
    projectMilestoneService = { findAll: jest.fn() };
    calculatedMetricsService = { getScheduleMetric: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProjectIntelligenceQueryService,
        { provide: ProjectService, useValue: projectService },
        { provide: ProjectFinancialService, useValue: projectFinancialService },
        { provide: ProjectMilestoneService, useValue: projectMilestoneService },
        { provide: CalculatedMetricsService, useValue: calculatedMetricsService },
      ],
    }).compile();

    service = moduleRef.get(ProjectIntelligenceQueryService);
  });

  describe('the project itself', () => {
    it('propagates ProjectService.findById’s 404 untouched, before composing any sub-resource', async () => {
      const notFound = new NotFoundException("Project 'missing' was not found");
      projectService.findById.mockRejectedValue(notFound);

      await expect(service.getProjectIntelligence('missing')).rejects.toBe(notFound);

      expect(projectFinancialService.findByProjectId).not.toHaveBeenCalled();
      expect(projectMilestoneService.findAll).not.toHaveBeenCalled();
      expect(projectService.getStatusTransitions).not.toHaveBeenCalled();
      expect(calculatedMetricsService.getScheduleMetric).not.toHaveBeenCalled();
    });

    it('includes the bare Project record verbatim — no shaping, no field selection', async () => {
      projectService.findById.mockResolvedValue(PROJECT_RECORD);
      projectFinancialService.findByProjectId.mockResolvedValue(FINANCIAL_WITH_VARIANCE);
      projectMilestoneService.findAll.mockResolvedValue([MILESTONE_RECORD]);
      projectService.getStatusTransitions.mockResolvedValue([TRANSITION_RECORD]);
      calculatedMetricsService.getScheduleMetric.mockResolvedValue(SCHEDULE_METRIC_RECORD);

      const result = await service.getProjectIntelligence('project-1');

      expect(result.project).toBe(PROJECT_RECORD);
    });
  });

  describe('financial — strictly-1:1, optional (loadOptional 404 → null)', () => {
    beforeEach(() => {
      projectService.findById.mockResolvedValue(PROJECT_RECORD);
      projectMilestoneService.findAll.mockResolvedValue([]);
      projectService.getStatusTransitions.mockResolvedValue([]);
      calculatedMetricsService.getScheduleMetric.mockRejectedValue(
        new NotFoundException("Project 'project-1' has not had its schedule stress calculated yet"),
      );
    });

    it('passes ProjectFinancialService.findByProjectId’s ProjectFinancialWithVariance through verbatim — variance is NOT recomputed here', async () => {
      projectFinancialService.findByProjectId.mockResolvedValue(FINANCIAL_WITH_VARIANCE);

      const result = await service.getProjectIntelligence('project-1');

      expect(projectFinancialService.findByProjectId).toHaveBeenCalledWith('project-1');
      expect(result.financial).toBe(FINANCIAL_WITH_VARIANCE);
    });

    it('translates ProjectFinancialService’s "no financial record" 404 into financial: null — not a thrown error', async () => {
      projectFinancialService.findByProjectId.mockRejectedValue(
        new NotFoundException("Project 'project-1' has no financial record"),
      );

      const result = await service.getProjectIntelligence('project-1');

      expect(result.financial).toBeNull();
    });

    it('lets a non-404 error from ProjectFinancialService propagate untouched (loadOptional only swallows NotFoundException)', async () => {
      const boom = new Error('database connection lost');
      projectFinancialService.findByProjectId.mockRejectedValue(boom);

      await expect(service.getProjectIntelligence('project-1')).rejects.toBe(boom);
    });
  });

  describe('scheduleMetric — strictly-1:1, optional (loadOptional 404 → null)', () => {
    beforeEach(() => {
      projectService.findById.mockResolvedValue(PROJECT_RECORD);
      projectFinancialService.findByProjectId.mockRejectedValue(
        new NotFoundException("Project 'project-1' has no financial record"),
      );
      projectMilestoneService.findAll.mockResolvedValue([]);
      projectService.getStatusTransitions.mockResolvedValue([]);
    });

    it('passes CalculatedMetricsService.getScheduleMetric’s persisted figure through verbatim — schedule stress is NOT recomputed here', async () => {
      calculatedMetricsService.getScheduleMetric.mockResolvedValue(SCHEDULE_METRIC_RECORD);

      const result = await service.getProjectIntelligence('project-1');

      expect(calculatedMetricsService.getScheduleMetric).toHaveBeenCalledWith('project-1');
      expect(result.scheduleMetric).toBe(SCHEDULE_METRIC_RECORD);
    });

    it('translates CalculatedMetricsService’s "not yet calculated" 404 into scheduleMetric: null — not a thrown error', async () => {
      calculatedMetricsService.getScheduleMetric.mockRejectedValue(
        new NotFoundException("Project 'project-1' has not had its schedule stress calculated yet"),
      );

      const result = await service.getProjectIntelligence('project-1');

      expect(result.scheduleMetric).toBeNull();
    });
  });

  describe('milestones / lifecycleHistory — always arrays, never null', () => {
    beforeEach(() => {
      projectService.findById.mockResolvedValue(PROJECT_RECORD);
      projectFinancialService.findByProjectId.mockRejectedValue(
        new NotFoundException("Project 'project-1' has no financial record"),
      );
      calculatedMetricsService.getScheduleMetric.mockRejectedValue(
        new NotFoundException("Project 'project-1' has not had its schedule stress calculated yet"),
      );
    });

    it('passes ProjectMilestoneService.findAll({ projectId }) through verbatim, including the empty-list case', async () => {
      projectMilestoneService.findAll.mockResolvedValue([]);
      projectService.getStatusTransitions.mockResolvedValue([]);

      const result = await service.getProjectIntelligence('project-1');

      expect(projectMilestoneService.findAll).toHaveBeenCalledWith({ projectId: 'project-1' });
      expect(result.milestones).toEqual([]);
    });

    it('passes ProjectMilestoneService.findAll’s populated list through verbatim — no re-derivation of any milestone figure', async () => {
      const milestones = [MILESTONE_RECORD];
      projectMilestoneService.findAll.mockResolvedValue(milestones);
      projectService.getStatusTransitions.mockResolvedValue([]);

      const result = await service.getProjectIntelligence('project-1');

      expect(result.milestones).toBe(milestones);
    });

    it('passes ProjectService.getStatusTransitions(projectId) through verbatim, oldest-first, exactly as that read path returns it', async () => {
      projectMilestoneService.findAll.mockResolvedValue([]);
      projectService.getStatusTransitions.mockResolvedValue([TRANSITION_RECORD]);

      const result = await service.getProjectIntelligence('project-1');

      expect(projectService.getStatusTransitions).toHaveBeenCalledWith('project-1');
      expect(result.lifecycleHistory).toEqual([TRANSITION_RECORD]);
    });

    it('renders an empty lifecycle history as [] — a project that has never transitioned, not an error', async () => {
      projectMilestoneService.findAll.mockResolvedValue([]);
      projectService.getStatusTransitions.mockResolvedValue([]);

      const result = await service.getProjectIntelligence('project-1');

      expect(result.lifecycleHistory).toEqual([]);
    });
  });
});
