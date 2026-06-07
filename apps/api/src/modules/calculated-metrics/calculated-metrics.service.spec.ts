import { NotFoundException } from '@nestjs/common';
import { Prisma, Project, ProjectMilestone, ProjectScheduleMetric } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { AuditService } from '../audit/audit.service';
import { ProjectMilestoneRepository } from '../organization/project-milestone/project-milestone.repository';
import { ProjectRepository } from '../organization/project/project.repository';
import { CalculatedMetricsRepository } from './calculated-metrics.repository';
import {
  CalculatedMetricsService,
  SCHEDULE_STRESS_CLASSIFICATION_THRESHOLDS,
  classify,
  computeScheduleStress,
} from './calculated-metrics.service';

/**
 * CalculatedMetricsService — unit tests
 * =============================================================================
 * Two test surfaces, deliberately separated — mirroring how
 * `ProjectFinancialService.withVariance` is exercised both as a pure
 * function in isolation and indirectly through the service methods that
 * call it:
 *
 *   1. The PURE computation (`computeScheduleStress`/`classify`) — exercised
 *      directly, with no mocks, no DB, no NestJS test module. This is where
 *      the formula's edge cases live: CANCELLED exclusion, the
 *      early/on-time/late/overdue/future branches, `max(0, …)` clamping,
 *      rounding, the `null`-when-zero-eligible rule, and every
 *      classification-band boundary the user's exact thresholds define
 *      (`0`, `7`, `7.01`, `30`, `30.01`).
 *
 *   2. The SERVICE (`getScheduleMetric`/`recalculate`) — exercised through
 *      `Test.createTestingModule` with manually-mocked repositories/
 *      services, mirroring `ProjectFinancialService`'s spec shape exactly.
 *      This is where 404 semantics, upsert wiring, audit metadata, and actor
 *      attribution live — the orchestration `computeScheduleStress` itself
 *      knows nothing about.
 * =============================================================================
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const ASOF = new Date('2026-06-08T00:00:00.000Z');

const milestone = (overrides: Partial<Pick<ProjectMilestone, 'plannedDate' | 'actualDate' | 'status'>>) =>
  ({
    plannedDate: ASOF,
    actualDate: null,
    status: 'PLANNED',
    ...overrides,
  }) as Pick<ProjectMilestone, 'plannedDate' | 'actualDate' | 'status'>;

describe('computeScheduleStress (pure)', () => {
  it('returns nulls and all-zero counters when there are no milestones at all', () => {
    expect(computeScheduleStress([], ASOF)).toEqual({
      totalMilestones: 0,
      totalDelayedDays: 0,
      totalOverdueDays: 0,
      scheduleStressScore: null,
      classification: null,
    });
  });

  it('returns nulls when every milestone is CANCELLED — zero ELIGIBLE milestones, not zero milestones', () => {
    const milestones = [
      milestone({ status: 'CANCELLED', plannedDate: new Date(ASOF.getTime() - 30 * DAY_MS) }),
      milestone({ status: 'CANCELLED', actualDate: new Date(ASOF.getTime() + 5 * DAY_MS) }),
    ];

    expect(computeScheduleStress(milestones, ASOF)).toEqual({
      totalMilestones: 0,
      totalDelayedDays: 0,
      totalOverdueDays: 0,
      scheduleStressScore: null,
      classification: null,
    });
  });

  it('excludes CANCELLED milestones from the count entirely while still scoring the rest', () => {
    const milestones = [
      milestone({ status: 'CANCELLED', plannedDate: new Date(ASOF.getTime() - 100 * DAY_MS) }),
      milestone({
        status: 'COMPLETED',
        plannedDate: new Date(ASOF.getTime() - 10 * DAY_MS),
        actualDate: new Date(ASOF.getTime() - 10 * DAY_MS),
      }),
    ];

    const result = computeScheduleStress(milestones, ASOF);
    expect(result.totalMilestones).toBe(1);
    expect(result.totalDelayedDays).toBe(0);
    expect(result.scheduleStressScore).toBe(0);
  });

  it('contributes zero delayed days for a milestone completed exactly on its planned date', () => {
    const planned = new Date('2026-05-01T00:00:00.000Z');
    const milestones = [milestone({ status: 'COMPLETED', plannedDate: planned, actualDate: planned })];

    const result = computeScheduleStress(milestones, ASOF);
    expect(result.totalDelayedDays).toBe(0);
    expect(result.scheduleStressScore).toBe(0);
    expect(result.classification).toBe('ON_TRACK');
  });

  it('clamps an EARLY completion to zero delayed days — being early never offsets being late elsewhere', () => {
    const planned = new Date('2026-05-10T00:00:00.000Z');
    const actual = new Date(planned.getTime() - 5 * DAY_MS);
    const milestones = [
      milestone({ status: 'COMPLETED', plannedDate: planned, actualDate: actual }),
      milestone({
        status: 'COMPLETED',
        plannedDate: new Date('2026-05-01T00:00:00.000Z'),
        actualDate: new Date(new Date('2026-05-01T00:00:00.000Z').getTime() + 10 * DAY_MS),
      }),
    ];

    const result = computeScheduleStress(milestones, ASOF);
    // Only the second (late) milestone contributes — the early one clamps to 0,
    // so total delayed days = 10, spread across 2 milestones = 5.00.
    expect(result.totalDelayedDays).toBe(10);
    expect(result.scheduleStressScore).toBe(5);
  });

  it('counts a LATE completion as the full actualDate − plannedDate gap, in whole days', () => {
    const planned = new Date('2026-05-01T00:00:00.000Z');
    const actual = new Date(planned.getTime() + 12 * DAY_MS + 6 * 60 * 60 * 1000); // 12.25 days late
    const milestones = [milestone({ status: 'COMPLETED', plannedDate: planned, actualDate: actual })];

    const result = computeScheduleStress(milestones, ASOF);
    expect(result.totalDelayedDays).toBe(12); // truncated, not rounded
    expect(result.totalOverdueDays).toBe(0);
  });

  it('counts an OPEN milestone whose plannedDate has passed as overdue (asOf − plannedDate)', () => {
    const planned = new Date(ASOF.getTime() - 9 * DAY_MS);
    const milestones = [milestone({ status: 'IN_PROGRESS', plannedDate: planned, actualDate: null })];

    const result = computeScheduleStress(milestones, ASOF);
    expect(result.totalDelayedDays).toBe(0);
    expect(result.totalOverdueDays).toBe(9);
    expect(result.totalMilestones).toBe(1);
    expect(result.scheduleStressScore).toBe(9);
  });

  it('treats a milestone planned for exactly "now" as overdue (boundary is inclusive of asOf)', () => {
    const milestones = [milestone({ status: 'PLANNED', plannedDate: ASOF, actualDate: null })];

    const result = computeScheduleStress(milestones, ASOF);
    expect(result.totalOverdueDays).toBe(0);
    expect(result.scheduleStressScore).toBe(0);
  });

  it('is silent for an OPEN milestone whose plannedDate is still in the future — counted, but contributes no days', () => {
    const planned = new Date(ASOF.getTime() + 30 * DAY_MS);
    const milestones = [
      milestone({ status: 'PLANNED', plannedDate: planned, actualDate: null }),
      milestone({
        status: 'COMPLETED',
        plannedDate: new Date(ASOF.getTime() - 5 * DAY_MS),
        actualDate: new Date(ASOF.getTime() - 5 * DAY_MS),
      }),
    ];

    const result = computeScheduleStress(milestones, ASOF);
    expect(result.totalMilestones).toBe(2);
    expect(result.totalDelayedDays).toBe(0);
    expect(result.totalOverdueDays).toBe(0);
    expect(result.scheduleStressScore).toBe(0);
  });

  it('mixes delayed and overdue contributions across multiple milestones and averages over ALL eligible ones', () => {
    const milestones = [
      // Completed 8 days late
      milestone({
        status: 'COMPLETED',
        plannedDate: new Date('2026-04-01T00:00:00.000Z'),
        actualDate: new Date(new Date('2026-04-01T00:00:00.000Z').getTime() + 8 * DAY_MS),
      }),
      // Open, 4 days overdue as of ASOF
      milestone({ status: 'IN_PROGRESS', plannedDate: new Date(ASOF.getTime() - 4 * DAY_MS), actualDate: null }),
      // Open, future — silent
      milestone({ status: 'PLANNED', plannedDate: new Date(ASOF.getTime() + 20 * DAY_MS), actualDate: null }),
      // Cancelled — excluded entirely
      milestone({ status: 'CANCELLED', plannedDate: new Date('2026-01-01T00:00:00.000Z') }),
    ];

    const result = computeScheduleStress(milestones, ASOF);
    expect(result.totalMilestones).toBe(3);
    expect(result.totalDelayedDays).toBe(8);
    expect(result.totalOverdueDays).toBe(4);
    // (8 + 4) / 3 = 4.00
    expect(result.scheduleStressScore).toBe(4);
    expect(result.classification).toBe('LOW_RISK');
  });

  it('rounds the score to exactly two decimal places', () => {
    const milestones = [
      milestone({
        status: 'COMPLETED',
        plannedDate: new Date('2026-04-01T00:00:00.000Z'),
        actualDate: new Date(new Date('2026-04-01T00:00:00.000Z').getTime() + 10 * DAY_MS),
      }),
      milestone({ status: 'COMPLETED', plannedDate: ASOF, actualDate: ASOF }),
      milestone({ status: 'COMPLETED', plannedDate: ASOF, actualDate: ASOF }),
    ];

    // (10 + 0 + 0) / 3 = 3.3333... -> 3.33
    const result = computeScheduleStress(milestones, ASOF);
    expect(result.scheduleStressScore).toBe(3.33);
  });
});

describe('classify (pure) — classification banding at the user-specified thresholds', () => {
  it('classifies exactly 0 as ON_TRACK', () => {
    expect(classify(0)).toBe('ON_TRACK');
  });

  it('classifies the LOW_RISK band (0, 7] inclusively at its upper bound', () => {
    expect(classify(0.01)).toBe('LOW_RISK');
    expect(classify(1)).toBe('LOW_RISK');
    expect(classify(SCHEDULE_STRESS_CLASSIFICATION_THRESHOLDS.LOW_RISK_MAX)).toBe('LOW_RISK');
  });

  it('classifies just past the LOW_RISK boundary as MEDIUM_RISK', () => {
    expect(classify(SCHEDULE_STRESS_CLASSIFICATION_THRESHOLDS.LOW_RISK_MAX + 0.01)).toBe('MEDIUM_RISK');
  });

  it('classifies the MEDIUM_RISK band (7, 30] inclusively at its upper bound', () => {
    expect(classify(8)).toBe('MEDIUM_RISK');
    expect(classify(SCHEDULE_STRESS_CLASSIFICATION_THRESHOLDS.MEDIUM_RISK_MAX)).toBe('MEDIUM_RISK');
  });

  it('classifies anything past the MEDIUM_RISK boundary as HIGH_RISK', () => {
    expect(classify(SCHEDULE_STRESS_CLASSIFICATION_THRESHOLDS.MEDIUM_RISK_MAX + 0.01)).toBe('HIGH_RISK');
    expect(classify(1000)).toBe('HIGH_RISK');
  });
});

describe('CalculatedMetricsService', () => {
  let service: CalculatedMetricsService;
  let calculatedMetricsRepository: { findByProjectId: jest.Mock; upsert: jest.Mock };
  let projectRepository: { findById: jest.Mock };
  let projectMilestoneRepository: { findMany: jest.Mock };
  let auditService: { record: jest.Mock };

  const ACTOR = { id: 'user-1', username: 'priya.s' };
  const PROJECT_RECORD = { id: 'project-1' } as Project;

  const baseMetric = (overrides: Partial<ProjectScheduleMetric> = {}): ProjectScheduleMetric =>
    ({
      id: 'metric-1',
      totalMilestones: 3,
      totalDelayedDays: 8,
      totalOverdueDays: 4,
      scheduleStressScore: new Prisma.Decimal('4.00'),
      classification: 'LOW_RISK',
      calculatedAt: new Date('2026-06-08T00:00:00.000Z'),
      calculatedByUserId: 'user-1',
      createdAt: new Date('2026-06-08T00:00:00.000Z'),
      updatedAt: new Date('2026-06-08T00:00:00.000Z'),
      projectId: 'project-1',
      ...overrides,
    }) as ProjectScheduleMetric;

  beforeEach(async () => {
    calculatedMetricsRepository = { findByProjectId: jest.fn(), upsert: jest.fn() };
    projectRepository = { findById: jest.fn().mockResolvedValue(PROJECT_RECORD) };
    projectMilestoneRepository = { findMany: jest.fn().mockResolvedValue([]) };
    auditService = { record: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        CalculatedMetricsService,
        { provide: CalculatedMetricsRepository, useValue: calculatedMetricsRepository },
        { provide: ProjectRepository, useValue: projectRepository },
        { provide: ProjectMilestoneRepository, useValue: projectMilestoneRepository },
        { provide: AuditService, useValue: auditService },
      ],
    }).compile();

    service = moduleRef.get(CalculatedMetricsService);
  });

  describe('getScheduleMetric', () => {
    it('404s when the project does not exist — before ever touching the metric table', async () => {
      projectRepository.findById.mockResolvedValueOnce(null);

      await expect(service.getScheduleMetric('missing-project')).rejects.toThrow(NotFoundException);
      expect(calculatedMetricsRepository.findByProjectId).not.toHaveBeenCalled();
    });

    it('404s — distinctly — when the project exists but has never been recalculated', async () => {
      calculatedMetricsRepository.findByProjectId.mockResolvedValue(null);

      await expect(service.getScheduleMetric('project-1')).rejects.toThrow(NotFoundException);
      await expect(service.getScheduleMetric('project-1')).rejects.toThrow(/has not had its schedule stress calculated/);
    });

    it('returns the persisted record when one exists', async () => {
      const metric = baseMetric();
      calculatedMetricsRepository.findByProjectId.mockResolvedValue(metric);

      await expect(service.getScheduleMetric('project-1')).resolves.toBe(metric);
    });
  });

  describe('recalculate', () => {
    it('404s when the project does not exist — before loading any milestones', async () => {
      projectRepository.findById.mockResolvedValueOnce(null);

      await expect(service.recalculate('missing-project', ACTOR)).rejects.toThrow(NotFoundException);
      expect(projectMilestoneRepository.findMany).not.toHaveBeenCalled();
      expect(calculatedMetricsRepository.upsert).not.toHaveBeenCalled();
    });

    it('loads only this project\'s milestones, computes the figure, and upserts it keyed on projectId', async () => {
      const milestones = [
        milestone({
          status: 'COMPLETED',
          plannedDate: new Date('2026-04-01T00:00:00.000Z'),
          actualDate: new Date(new Date('2026-04-01T00:00:00.000Z').getTime() + 10 * DAY_MS),
        }),
      ];
      projectMilestoneRepository.findMany.mockResolvedValue(milestones);
      const persisted = baseMetric({ totalMilestones: 1, totalDelayedDays: 10, totalOverdueDays: 0 });
      calculatedMetricsRepository.upsert.mockResolvedValue(persisted);

      const result = await service.recalculate('project-1', ACTOR);

      expect(projectMilestoneRepository.findMany).toHaveBeenCalledWith({ projectId: 'project-1' });
      expect(calculatedMetricsRepository.upsert).toHaveBeenCalledTimes(1);
      const [projectIdArg, dataArg] = calculatedMetricsRepository.upsert.mock.calls[0];
      expect(projectIdArg).toBe('project-1');
      expect(dataArg.totalMilestones).toBe(1);
      expect(dataArg.totalDelayedDays).toBe(10);
      expect(dataArg.totalOverdueDays).toBe(0);
      expect(dataArg.scheduleStressScore).toBeInstanceOf(Prisma.Decimal);
      expect((dataArg.scheduleStressScore as Prisma.Decimal).toString()).toBe('10');
      expect(dataArg.classification).toBe('MEDIUM_RISK');
      expect(dataArg.calculatedByUserId).toBe('user-1');
      expect(dataArg.calculatedAt).toBeInstanceOf(Date);
      expect(result).toBe(persisted);
    });

    it('persists a null scheduleStressScore/classification when there are zero eligible milestones', async () => {
      projectMilestoneRepository.findMany.mockResolvedValue([milestone({ status: 'CANCELLED' })]);
      calculatedMetricsRepository.upsert.mockResolvedValue(baseMetric({ scheduleStressScore: null, classification: null }));

      await service.recalculate('project-1', ACTOR);

      const [, dataArg] = calculatedMetricsRepository.upsert.mock.calls[0];
      expect(dataArg.scheduleStressScore).toBeNull();
      expect(dataArg.classification).toBeNull();
    });

    it('records a PROJECT_SCHEDULE_METRIC_RECALCULATED audit entry carrying the computed figures and the actor', async () => {
      const persisted = baseMetric();
      calculatedMetricsRepository.upsert.mockResolvedValue(persisted);
      projectMilestoneRepository.findMany.mockResolvedValue([
        milestone({ status: 'IN_PROGRESS', plannedDate: new Date(ASOF.getTime() - 4 * DAY_MS), actualDate: null }),
      ]);

      await service.recalculate('project-1', ACTOR);

      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          entityType: 'ProjectScheduleMetric',
          entityId: persisted.id,
          action: 'PROJECT_SCHEDULE_METRIC_RECALCULATED',
          actor: ACTOR,
          metadata: expect.objectContaining({
            projectId: 'project-1',
            totalMilestones: expect.any(Number),
            totalDelayedDays: expect.any(Number),
            totalOverdueDays: expect.any(Number),
          }),
        }),
      );
    });

    it('overwrites the existing record on a second recalculation — upsert, not create-then-fail', async () => {
      projectMilestoneRepository.findMany.mockResolvedValue([]);
      calculatedMetricsRepository.upsert.mockResolvedValue(baseMetric({ totalMilestones: 0 }));

      await service.recalculate('project-1', ACTOR);
      await service.recalculate('project-1', ACTOR);

      expect(calculatedMetricsRepository.upsert).toHaveBeenCalledTimes(2);
      expect(calculatedMetricsRepository.findByProjectId).not.toHaveBeenCalled();
    });
  });
});
