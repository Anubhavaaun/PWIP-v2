import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TransferRequest, TransferStatusTransition } from '@prisma/client';
import { TransferRequestRepository } from '../organization/transfer-request/transfer-request.repository';
import { TransferIntelligenceQueryRepository } from './transfer-intelligence-query.repository';
import {
  TRANSFER_REQUEST_STATUSES,
  TransferIntelligenceQueryService,
  agingBucketFor,
  aggregatePoolActivity,
  buildAgingEntry,
  buildEmployeeTimeline,
  computeAging,
  computePipeline,
  computeSummary,
  daysBetween,
  indexSubmittedTransitions,
  ratePercent,
  round1,
} from './transfer-intelligence-query.service';

/**
 * TransferIntelligenceQueryService — unit tests
 * =============================================================================
 * Mirrors `OrganizationQueryService`'s spec shape — mock
 * `TransferIntelligenceQueryRepository` (and, where reused, `TransferRequest
 * Repository`) entirely and assert on PURE calculation logic
 * (`compute*`/`build*`/`aggregate*` and the shared helpers) against
 * hand-crafted fixtures, the same "decouple 'is the bulk fetch shaped right'
 * (a repository/integration concern) from 'does the service compute the
 * right numbers given what the repository returns' (a pure-function concern
 * this suite covers exhaustively)" split that spec's header documents
 * verbatim — NOT `ProjectIntelligenceQueryService`'s "mock services, assert
 * on pass-through wiring" shape (there is no façade here to wire — see this
 * service's own header for why).
 *
 * Covers every view the spec names: Transfer Pipeline, Transfer Aging
 * Analysis, Source vs Destination Analytics, Employee Transfer History,
 * Transfer Intelligence Summary — plus every shared helper each is built on.
 * =============================================================================
 */
describe('TransferIntelligenceQueryService', () => {
  let service: TransferIntelligenceQueryService;
  let repository: {
    findAllForAnalytics: jest.Mock;
    findActiveWithEmployee: jest.Mock;
    findSubmittedTransitions: jest.Mock;
    findTransitionsByRequestIds: jest.Mock;
    findEmployeeRefById: jest.Mock;
    findAllPoolRefs: jest.Mock;
  };
  let transferRequestRepository: { findMany: jest.Mock };

  const ASOF = new Date('2026-06-08T12:00:00.000Z');

  const analyticsRecord = (overrides: Partial<{ id: string; status: string; createdAt: Date; decidedAt: Date | null; sourcePoolId: string; destinationPoolId: string }> = {}) => ({
    id: 'transfer-default',
    status: 'DRAFT',
    createdAt: new Date('2026-06-01T00:00:00.000Z'),
    decidedAt: null,
    sourcePoolId: 'pool-a',
    destinationPoolId: 'pool-b',
    ...overrides,
  });

  const EMPLOYEE_REF = { id: 'employee-1', employeeCode: 'EMP-001', name: 'Asha Rao' };

  const activeRecord = (overrides: Partial<{ id: string; requestNumber: string; status: string; createdAt: Date }> = {}) => ({
    id: 'transfer-default',
    requestNumber: 'TRF-2026-000001',
    status: 'DRAFT',
    createdAt: new Date('2026-06-01T00:00:00.000Z'),
    employee: EMPLOYEE_REF,
    ...overrides,
  });

  beforeEach(async () => {
    repository = {
      findAllForAnalytics: jest.fn(),
      findActiveWithEmployee: jest.fn(),
      findSubmittedTransitions: jest.fn(),
      findTransitionsByRequestIds: jest.fn(),
      findEmployeeRefById: jest.fn(),
      findAllPoolRefs: jest.fn(),
    };
    transferRequestRepository = { findMany: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        TransferIntelligenceQueryService,
        { provide: TransferIntelligenceQueryRepository, useValue: repository },
        { provide: TransferRequestRepository, useValue: transferRequestRepository },
      ],
    }).compile();

    service = moduleRef.get(TransferIntelligenceQueryService);
  });

  // ===========================================================================
  // Shared helpers
  // ===========================================================================

  describe('helpers', () => {
    it('daysBetween floors to whole elapsed days', () => {
      expect(daysBetween(new Date('2026-06-08T12:00:00.000Z'), new Date('2026-06-01T00:00:00.000Z'))).toBe(7);
      expect(daysBetween(new Date('2026-06-02T01:00:00.000Z'), new Date('2026-06-01T00:00:00.000Z'))).toBe(1);
      expect(daysBetween(new Date('2026-06-01T23:00:00.000Z'), new Date('2026-06-01T00:00:00.000Z'))).toBe(0);
    });

    it('round1 rounds to 1 decimal place', () => {
      expect(round1(2.34)).toBe(2.3);
      expect(round1(2.36)).toBe(2.4);
      expect(round1(5)).toBe(5);
    });

    it('agingBucketFor maps days-since-creation onto the spec’s four inclusive-upper-bound buckets', () => {
      expect(agingBucketFor(0)).toBe('0-7');
      expect(agingBucketFor(7)).toBe('0-7');
      expect(agingBucketFor(8)).toBe('8-15');
      expect(agingBucketFor(15)).toBe('8-15');
      expect(agingBucketFor(16)).toBe('16-30');
      expect(agingBucketFor(30)).toBe('16-30');
      expect(agingBucketFor(31)).toBe('30+');
      expect(agingBucketFor(365)).toBe('30+');
    });

    it('ratePercent returns null for a zero denominator — never a misleading 0%', () => {
      expect(ratePercent(0, 0)).toBeNull();
      expect(ratePercent(3, 4)).toBe(75);
      expect(ratePercent(1, 3)).toBe(33.3);
    });

    it('indexSubmittedTransitions builds a transferRequestId → transitionedAt map', () => {
      const at1 = new Date('2026-06-01T00:00:00.000Z');
      const at2 = new Date('2026-06-02T00:00:00.000Z');
      const index = indexSubmittedTransitions([
        { transferRequestId: 'transfer-1', transitionedAt: at1 },
        { transferRequestId: 'transfer-2', transitionedAt: at2 },
      ]);
      expect(index.get('transfer-1')).toBe(at1);
      expect(index.get('transfer-2')).toBe(at2);
      expect(index.get('transfer-3')).toBeUndefined();
    });
  });

  // ===========================================================================
  // Transfer Pipeline
  // ===========================================================================

  describe('computePipeline / getPipeline', () => {
    it('zero-fills every status in TRANSFER_REQUEST_STATUSES order, even when some have no requests', () => {
      const records = [analyticsRecord({ status: 'DRAFT' }), analyticsRecord({ status: 'DRAFT' }), analyticsRecord({ status: 'APPROVED' })];

      const result = computePipeline(records);

      expect(result.counts).toEqual([
        { status: 'DRAFT', count: 2 },
        { status: 'SUBMITTED', count: 0 },
        { status: 'APPROVED', count: 1 },
        { status: 'REJECTED', count: 0 },
        { status: 'CANCELLED', count: 0 },
      ]);
      expect(result.counts.map((c) => c.status)).toEqual(TRANSFER_REQUEST_STATUSES);
      expect(result.total).toBe(3);
    });

    it('reports an all-zero pipeline — not an error — over an empty table', () => {
      expect(computePipeline([]).counts.every((c) => c.count === 0)).toBe(true);
      expect(computePipeline([]).total).toBe(0);
    });

    it('getPipeline delegates to the repository’s single bulk-analytics fetch', async () => {
      repository.findAllForAnalytics.mockResolvedValue([analyticsRecord({ status: 'SUBMITTED' })]);

      const result = await service.getPipeline();

      expect(repository.findAllForAnalytics).toHaveBeenCalledTimes(1);
      expect(result.total).toBe(1);
      expect(result.counts.find((c) => c.status === 'SUBMITTED')?.count).toBe(1);
    });
  });

  // ===========================================================================
  // Transfer Aging Analysis
  // ===========================================================================

  describe('buildAgingEntry / computeAging / getAging', () => {
    it('computes daysSinceCreation/agingBucket from createdAt, and daysSinceSubmission from the indexed SUBMITTED transition', () => {
      const submittedAt = new Date('2026-06-03T00:00:00.000Z'); // 5 days before ASOF
      const record = activeRecord({ id: 'transfer-1', status: 'SUBMITTED', createdAt: new Date('2026-06-01T00:00:00.000Z') }); // 7 days before ASOF
      const index = indexSubmittedTransitions([{ transferRequestId: 'transfer-1', transitionedAt: submittedAt }]);

      const entry = buildAgingEntry(record, index, ASOF);

      expect(entry.daysSinceCreation).toBe(7);
      expect(entry.daysSinceSubmission).toBe(5);
      expect(entry.agingBucket).toBe('0-7');
      expect(entry.employee).toEqual(EMPLOYEE_REF);
    });

    it('reports daysSinceSubmission as null — not 0 — for a request that has never been SUBMITTED', () => {
      const record = activeRecord({ id: 'transfer-2', status: 'DRAFT' });
      const entry = buildAgingEntry(record, indexSubmittedTransitions([]), ASOF);

      expect(entry.daysSinceSubmission).toBeNull();
    });

    it('computeAging zero-fills bucketCounts over TRANSFER_AGING_BUCKETS, in order', () => {
      const records = [
        activeRecord({ id: 'transfer-1', createdAt: new Date('2026-06-07T00:00:00.000Z') }), // 1 day → 0-7
        activeRecord({ id: 'transfer-2', createdAt: new Date('2026-05-25T00:00:00.000Z') }), // 14 days → 8-15
        activeRecord({ id: 'transfer-3', createdAt: new Date('2026-04-01T00:00:00.000Z') }), // 68 days → 30+
      ];

      const result = computeAging(records, indexSubmittedTransitions([]), ASOF);

      expect(result.asOf).toBe(ASOF);
      expect(result.requests).toHaveLength(3);
      expect(result.bucketCounts).toEqual({ '0-7': 1, '8-15': 1, '16-30': 0, '30+': 1 });
      expect(Object.keys(result.bucketCounts)).toEqual(['0-7', '8-15', '16-30', '30+']);
    });

    it('getAging composes findActiveWithEmployee and findSubmittedTransitions concurrently', async () => {
      repository.findActiveWithEmployee.mockResolvedValue([activeRecord({ id: 'transfer-1' })]);
      repository.findSubmittedTransitions.mockResolvedValue([]);

      const result = await service.getAging();

      expect(repository.findActiveWithEmployee).toHaveBeenCalledTimes(1);
      expect(repository.findSubmittedTransitions).toHaveBeenCalledTimes(1);
      expect(result.requests).toHaveLength(1);
      expect(result.asOf).toBeInstanceOf(Date);
    });
  });

  // ===========================================================================
  // Source vs Destination Analytics
  // ===========================================================================

  describe('aggregatePoolActivity / getSourceDestinationAnalytics', () => {
    const POOLS = [
      { id: 'pool-a', code: 'POOL-A', name: 'Pool A' },
      { id: 'pool-b', code: 'POOL-B', name: 'Pool B' },
      { id: 'pool-c', code: 'POOL-C', name: 'Pool C' },
    ];

    it('tallies requests/approved/rejected/cancelled per pool, in the named role only', () => {
      const records = [
        analyticsRecord({ sourcePoolId: 'pool-a', status: 'APPROVED' }),
        analyticsRecord({ sourcePoolId: 'pool-a', status: 'REJECTED' }),
        analyticsRecord({ sourcePoolId: 'pool-a', status: 'CANCELLED' }),
        analyticsRecord({ sourcePoolId: 'pool-a', status: 'DRAFT' }),
        analyticsRecord({ sourcePoolId: 'pool-b', status: 'APPROVED' }),
      ];

      const result = aggregatePoolActivity(records, POOLS, (r) => r.sourcePoolId);

      expect(result).toEqual([
        { pool: POOLS[0], totalRequests: 4, approved: 1, rejected: 1, cancelled: 1 },
        { pool: POOLS[1], totalRequests: 1, approved: 1, rejected: 0, cancelled: 0 },
      ]);
    });

    it('omits pools with zero matching requests in this role — never zero-fills the open pool vocabulary', () => {
      const records = [analyticsRecord({ sourcePoolId: 'pool-a' })];

      const result = aggregatePoolActivity(records, POOLS, (r) => r.sourcePoolId);

      expect(result.map((agg) => agg.pool.id)).toEqual(['pool-a']);
      expect(result.find((agg) => agg.pool.id === 'pool-c')).toBeUndefined();
    });

    it('getSourceDestinationAnalytics scopes the SAME records by sourcePoolId vs destinationPoolId', async () => {
      repository.findAllForAnalytics.mockResolvedValue([
        analyticsRecord({ sourcePoolId: 'pool-a', destinationPoolId: 'pool-b', status: 'APPROVED' }),
      ]);
      repository.findAllPoolRefs.mockResolvedValue(POOLS);

      const result = await service.getSourceDestinationAnalytics();

      expect(result.bySourcePool).toEqual([{ pool: POOLS[0], totalRequests: 1, approved: 1, rejected: 0, cancelled: 0 }]);
      expect(result.byDestinationPool).toEqual([{ pool: POOLS[1], totalRequests: 1, approved: 1, rejected: 0, cancelled: 0 }]);
    });
  });

  // ===========================================================================
  // Employee Transfer History
  // ===========================================================================

  describe('buildEmployeeTimeline / getEmployeeHistory', () => {
    const REQUEST_1 = { id: 'transfer-1', requestNumber: 'TRF-2026-000001' } as TransferRequest;
    const REQUEST_2 = { id: 'transfer-2', requestNumber: 'TRF-2026-000002' } as TransferRequest;

    const transition = (overrides: Partial<TransferStatusTransition>): TransferStatusTransition => ({
      id: 'transition-default',
      transferRequestId: 'transfer-1',
      fromStatus: 'DRAFT',
      toStatus: 'SUBMITTED',
      actorUserId: 'user-1',
      actorUsername: 'priya.s',
      reason: null,
      transitionedAt: new Date('2026-06-01T00:00:00.000Z'),
      ...overrides,
    });

    it('flattens transitions across requests into one chronological timeline, each entry carrying its requestNumber', () => {
      const t1 = transition({ id: 't-1', transferRequestId: 'transfer-2', transitionedAt: new Date('2026-06-03T00:00:00.000Z') });
      const t2 = transition({ id: 't-2', transferRequestId: 'transfer-1', transitionedAt: new Date('2026-06-01T00:00:00.000Z') });
      const t3 = transition({ id: 't-3', transferRequestId: 'transfer-1', toStatus: 'APPROVED', transitionedAt: new Date('2026-06-05T00:00:00.000Z') });

      const timeline = buildEmployeeTimeline([REQUEST_1, REQUEST_2], [t1, t2, t3]);

      expect(timeline.map((entry) => entry.id)).toEqual(['t-2', 't-1', 't-3']);
      expect(timeline.map((entry) => entry.requestNumber)).toEqual(['TRF-2026-000001', 'TRF-2026-000002', 'TRF-2026-000001']);
    });

    it('falls back to the raw transferRequestId when no matching request is in scope (defensive — should not occur in practice)', () => {
      const orphan = transition({ id: 't-orphan', transferRequestId: 'transfer-unknown' });
      const timeline = buildEmployeeTimeline([REQUEST_1], [orphan]);
      expect(timeline[0].requestNumber).toBe('transfer-unknown');
    });

    it('getEmployeeHistory 404s before querying anything else when the employee does not exist', async () => {
      repository.findEmployeeRefById.mockResolvedValue(null);

      await expect(service.getEmployeeHistory('missing')).rejects.toThrow(NotFoundException);
      expect(transferRequestRepository.findMany).not.toHaveBeenCalled();
      expect(repository.findTransitionsByRequestIds).not.toHaveBeenCalled();
    });

    it('getEmployeeHistory reuses TransferRequestRepository.findMany verbatim, and bulk-fetches transitions by id', async () => {
      repository.findEmployeeRefById.mockResolvedValue(EMPLOYEE_REF);
      transferRequestRepository.findMany.mockResolvedValue([REQUEST_1, REQUEST_2]);
      repository.findTransitionsByRequestIds.mockResolvedValue([transition({ id: 't-1' })]);

      const result = await service.getEmployeeHistory('employee-1');

      expect(transferRequestRepository.findMany).toHaveBeenCalledWith({ employeeId: 'employee-1' });
      expect(repository.findTransitionsByRequestIds).toHaveBeenCalledWith(['transfer-1', 'transfer-2']);
      expect(result.employee).toEqual(EMPLOYEE_REF);
      expect(result.transferRequests).toEqual([REQUEST_1, REQUEST_2]);
      expect(result.timeline).toHaveLength(1);
    });

    it('returns empty arrays — not a 404 — for an existing employee who has never been the subject of a transfer', async () => {
      repository.findEmployeeRefById.mockResolvedValue(EMPLOYEE_REF);
      transferRequestRepository.findMany.mockResolvedValue([]);
      repository.findTransitionsByRequestIds.mockResolvedValue([]);

      const result = await service.getEmployeeHistory('employee-1');

      expect(repository.findTransitionsByRequestIds).toHaveBeenCalledWith([]);
      expect(result.transferRequests).toEqual([]);
      expect(result.timeline).toEqual([]);
    });
  });

  // ===========================================================================
  // Transfer Intelligence Summary
  // ===========================================================================

  describe('computeSummary / getSummary', () => {
    it('rolls up totals/active and computes a shared decided-denominator approval/rejection rate', () => {
      const records = [
        analyticsRecord({ id: 'transfer-1', status: 'DRAFT' }),
        analyticsRecord({ id: 'transfer-2', status: 'SUBMITTED' }),
        analyticsRecord({ id: 'transfer-3', status: 'APPROVED', decidedAt: new Date('2026-06-05T00:00:00.000Z') }),
        analyticsRecord({ id: 'transfer-4', status: 'APPROVED', decidedAt: new Date('2026-06-09T00:00:00.000Z') }),
        analyticsRecord({ id: 'transfer-5', status: 'REJECTED', decidedAt: new Date('2026-06-04T00:00:00.000Z') }),
        analyticsRecord({ id: 'transfer-6', status: 'CANCELLED' }),
      ];
      const submittedAtByRequestId = indexSubmittedTransitions([
        { transferRequestId: 'transfer-3', transitionedAt: new Date('2026-06-01T00:00:00.000Z') }, // 4 days to decision
        { transferRequestId: 'transfer-4', transitionedAt: new Date('2026-06-03T00:00:00.000Z') }, // 6 days to decision
        { transferRequestId: 'transfer-5', transitionedAt: new Date('2026-06-01T00:00:00.000Z') },
      ]);

      const result = computeSummary(records, submittedAtByRequestId);

      expect(result.totalRequests).toBe(6);
      expect(result.activeRequests).toBe(2);
      expect(result.approvedRequests).toBe(2);
      expect(result.rejectedRequests).toBe(1);
      expect(result.cancelledRequests).toBe(1);
      // decided = 2 approved + 1 rejected = 3
      expect(result.approvalRate).toBe(round(2 / 3));
      expect(result.rejectionRate).toBe(round(1 / 3));
      expect((result.approvalRate ?? 0) + (result.rejectionRate ?? 0)).toBeCloseTo(100, 5);
      // average over APPROVED only: (4 + 6) / 2 = 5 days — REJECTED's latency is excluded
      expect(result.averageApprovalTimeDays).toBe(5);

      function round(fraction: number): number {
        return Math.round(fraction * 1000) / 10;
      }
    });

    it('reports null rates and null average approval time — never 0 — when no decision has ever been made', () => {
      const records = [analyticsRecord({ id: 'transfer-1', status: 'DRAFT' }), analyticsRecord({ id: 'transfer-2', status: 'SUBMITTED' })];

      const result = computeSummary(records, indexSubmittedTransitions([]));

      expect(result.approvalRate).toBeNull();
      expect(result.rejectionRate).toBeNull();
      expect(result.averageApprovalTimeDays).toBeNull();
    });

    it('reports null average approval time when requests are approved but none have a recorded SUBMITTED transition (defensive)', () => {
      const records = [analyticsRecord({ id: 'transfer-1', status: 'APPROVED', decidedAt: new Date('2026-06-05T00:00:00.000Z') })];

      const result = computeSummary(records, indexSubmittedTransitions([]));

      expect(result.approvalRate).toBe(100);
      expect(result.averageApprovalTimeDays).toBeNull();
    });

    it('getSummary composes findAllForAnalytics and findSubmittedTransitions concurrently', async () => {
      repository.findAllForAnalytics.mockResolvedValue([analyticsRecord({ status: 'APPROVED', decidedAt: new Date() })]);
      repository.findSubmittedTransitions.mockResolvedValue([]);

      const result = await service.getSummary();

      expect(repository.findAllForAnalytics).toHaveBeenCalledTimes(1);
      expect(repository.findSubmittedTransitions).toHaveBeenCalledTimes(1);
      expect(result.totalRequests).toBe(1);
    });
  });
});
