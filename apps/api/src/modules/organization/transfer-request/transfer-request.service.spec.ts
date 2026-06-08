import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Employee, EmployeePool, Prisma, TransferRequest, TransferStatusTransition } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { AuditService } from '../../audit/audit.service';
import { WorkflowService } from '../../workflow/workflow.service';
import { EmployeeRepository } from '../employee/employee.repository';
import { EmployeePoolRepository } from '../employee-pool/employee-pool.repository';
import { TransferRequestRepository } from './transfer-request.repository';
import { TransferRequestService } from './transfer-request.service';

/**
 * TransferRequestService — unit tests
 * =============================================================================
 * Mirrors `ProjectService.spec`'s `transition`/`getStatusTransitions` coverage
 * (manual-mocking `WorkflowService`/`AuditService` so these specs assert ONLY
 * what `TransferRequestService` itself is responsible for — never re-testing
 * `WorkflowService`'s own validation, which lives in `workflow.service.spec.ts`)
 * AND `AllocationService.spec`'s cross-entity FK/eligibility coverage shape
 * (`EmployeeRepository`/`EmployeePoolRepository` manually mocked exactly like
 * `employeeRepository`/`projectRepository` there).
 *
 * Each `describe` block is named after the validation rule it proves, mapped
 * 1:1 onto `TransferRequestService`'s own header ("VALIDATION OWNED HERE"):
 *   1. assertDistinctPools      — "prevent same-source/same-destination" (+ self-transfer)
 *   2. assertEmployeeEligible   — "prevent inactive employees"
 *   3. assertEmployeeNotInTransition — "prevent duplicate active / in-transition requests"
 * plus dedicated coverage for `requestNumber` generation, the `transition`
 * lifecycle API (including the `isDecision` → `decidedBy*` stamping the
 * user's mandatory Phase 3.1 rename introduced), and `getStatusTransitions`.
 * =============================================================================
 */
describe('TransferRequestService', () => {
  let service: TransferRequestService;
  let transferRequestRepository: {
    create: jest.Mock;
    findById: jest.Mock;
    findByRequestNumber: jest.Mock;
    findActiveByEmployeeId: jest.Mock;
    findMany: jest.Mock;
    update: jest.Mock;
    recordStatusTransition: jest.Mock;
    findStatusTransitions: jest.Mock;
  };
  let employeeRepository: { findById: jest.Mock };
  let employeePoolRepository: { findById: jest.Mock };
  let workflowService: { executeTransition: jest.Mock };
  let auditService: { record: jest.Mock };

  const ACTOR = { id: 'user-1', username: 'priya.s' };

  const ACTIVE_EMPLOYEE: Employee = {
    id: 'emp-1',
    employeeCode: 'EMP-1001',
    name: 'Asha Verma',
    designation: 'Project Engineer',
    dateOfJoining: new Date('2021-04-12T00:00:00.000Z'),
    isActive: true,
    poolId: 'pool-source-1',
    gradeId: 'grade-1',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const SOURCE_POOL: EmployeePool = {
    id: 'pool-source-1',
    code: 'POOL-NORTH-ENG',
    name: 'North Zone Engineering Pool',
    description: null,
    zicId: 'zic-1',
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const DESTINATION_POOL: EmployeePool = {
    ...SOURCE_POOL,
    id: 'pool-destination-1',
    code: 'POOL-SOUTH-ENG',
    name: 'South Zone Engineering Pool',
  };

  const TRANSFER_RECORD: TransferRequest = {
    id: 'transfer-1',
    requestNumber: 'TRF-2026-000001',
    status: 'DRAFT',
    businessReason: 'Site-execution staffing gap on the South Zone programme.',
    remarks: null,
    decisionRemarks: null,
    requestedAt: new Date('2026-06-01T00:00:00.000Z'),
    effectiveTransferDate: new Date('2026-08-01T00:00:00.000Z'),
    decidedAt: null,
    requestedByUserId: 'user-1',
    requestedByUsername: 'priya.s',
    decidedByUserId: null,
    decidedByUsername: null,
    employeeId: 'emp-1',
    sourcePoolId: 'pool-source-1',
    destinationPoolId: 'pool-destination-1',
    createdAt: new Date('2026-06-01T00:00:00.000Z'),
    updatedAt: new Date('2026-06-01T00:00:00.000Z'),
  };

  const baseDto = (overrides: Partial<{ sourcePoolId: string; destinationPoolId: string; employeeId: string; effectiveTransferDate?: string }> = {}) => ({
    employeeId: 'emp-1',
    sourcePoolId: 'pool-source-1',
    destinationPoolId: 'pool-destination-1',
    businessReason: 'Site-execution staffing gap on the South Zone programme.',
    requestedAt: '2026-06-01T00:00:00.000Z',
    ...overrides,
  });

  beforeEach(async () => {
    transferRequestRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByRequestNumber: jest.fn(),
      findActiveByEmployeeId: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      recordStatusTransition: jest.fn(),
      findStatusTransitions: jest.fn(),
    };
    employeeRepository = { findById: jest.fn().mockResolvedValue(ACTIVE_EMPLOYEE) };
    employeePoolRepository = {
      findById: jest.fn().mockImplementation(async (id: string) => {
        if (id === SOURCE_POOL.id) return SOURCE_POOL;
        if (id === DESTINATION_POOL.id) return DESTINATION_POOL;
        return null;
      }),
    };
    workflowService = { executeTransition: jest.fn() };
    auditService = { record: jest.fn() };

    transferRequestRepository.findActiveByEmployeeId.mockResolvedValue(null);
    transferRequestRepository.findMany.mockResolvedValue([]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        TransferRequestService,
        { provide: TransferRequestRepository, useValue: transferRequestRepository },
        { provide: EmployeeRepository, useValue: employeeRepository },
        { provide: EmployeePoolRepository, useValue: employeePoolRepository },
        { provide: WorkflowService, useValue: workflowService },
        { provide: AuditService, useValue: auditService },
      ],
    }).compile();

    service = moduleRef.get(TransferRequestService);
  });

  describe('Rule 1 — assertDistinctPools ("prevent same-source/same-destination", and self-transfer by extension)', () => {
    it('rejects with 400 Bad Request when sourcePoolId === destinationPoolId, before any I/O', async () => {
      await expect(
        service.create(baseDto({ sourcePoolId: 'pool-source-1', destinationPoolId: 'pool-source-1' }), ACTOR),
      ).rejects.toThrow(BadRequestException);

      expect(employeeRepository.findById).not.toHaveBeenCalled();
      expect(employeePoolRepository.findById).not.toHaveBeenCalled();
      expect(transferRequestRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('Rule 2 — assertEmployeeEligible ("prevent inactive employees")', () => {
    it('rejects with 404 Not Found when the employee does not exist', async () => {
      employeeRepository.findById.mockResolvedValue(null);

      await expect(service.create(baseDto(), ACTOR)).rejects.toThrow(NotFoundException);
      expect(transferRequestRepository.create).not.toHaveBeenCalled();
    });

    it('rejects with 400 Bad Request when the employee is inactive', async () => {
      employeeRepository.findById.mockResolvedValue({ ...ACTIVE_EMPLOYEE, isActive: false });

      await expect(service.create(baseDto(), ACTOR)).rejects.toThrow(BadRequestException);
      expect(transferRequestRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('Pool existence (sourcePoolId / destinationPoolId)', () => {
    it('rejects with 404 Not Found when the source pool does not exist', async () => {
      employeePoolRepository.findById.mockImplementation(async (id: string) => (id === SOURCE_POOL.id ? null : DESTINATION_POOL));

      await expect(service.create(baseDto(), ACTOR)).rejects.toThrow(NotFoundException);
      expect(transferRequestRepository.create).not.toHaveBeenCalled();
    });

    it('rejects with 404 Not Found when the destination pool does not exist', async () => {
      employeePoolRepository.findById.mockImplementation(async (id: string) => (id === SOURCE_POOL.id ? SOURCE_POOL : null));

      await expect(service.create(baseDto(), ACTOR)).rejects.toThrow(NotFoundException);
      expect(transferRequestRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('Rule 3 — assertEmployeeNotInTransition ("prevent duplicate active / in-transition requests")', () => {
    it('rejects with 409 Conflict when the employee already has a DRAFT/SUBMITTED request', async () => {
      transferRequestRepository.findActiveByEmployeeId.mockResolvedValue({ ...TRANSFER_RECORD, status: 'SUBMITTED' });

      await expect(service.create(baseDto(), ACTOR)).rejects.toThrow(ConflictException);
      expect(transferRequestRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('create — requestNumber generation and persistence', () => {
    it('creates a DRAFT request once every validation passes, generating a TRF-{year}-{sequence} number', async () => {
      transferRequestRepository.findMany.mockResolvedValue([]);
      transferRequestRepository.create.mockResolvedValue(TRANSFER_RECORD);

      const result = await service.create(baseDto(), ACTOR);

      expect(result).toEqual(TRANSFER_RECORD);
      expect(transferRequestRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          requestNumber: 'TRF-2026-000001',
          status: 'DRAFT',
          requestedByUserId: 'user-1',
          requestedByUsername: 'priya.s',
          employee: { connect: { id: 'emp-1' } },
          sourcePool: { connect: { id: 'pool-source-1' } },
          destinationPool: { connect: { id: 'pool-destination-1' } },
        }),
      );
    });

    it('increments the per-year sequence based on existing requests carrying that year’s prefix', async () => {
      transferRequestRepository.findMany.mockResolvedValue([
        { ...TRANSFER_RECORD, requestNumber: 'TRF-2026-000001' },
        { ...TRANSFER_RECORD, requestNumber: 'TRF-2026-000002' },
        { ...TRANSFER_RECORD, requestNumber: 'TRF-2025-000099' },
      ]);
      transferRequestRepository.create.mockResolvedValue({ ...TRANSFER_RECORD, requestNumber: 'TRF-2026-000003' });

      await service.create(baseDto(), ACTOR);

      expect(transferRequestRepository.create).toHaveBeenCalledWith(expect.objectContaining({ requestNumber: 'TRF-2026-000003' }));
    });

    it('never writes to Employee.poolId — Transfer Hub scope ends at approved intent, not executed movement', async () => {
      transferRequestRepository.create.mockResolvedValue(TRANSFER_RECORD);

      await service.create(baseDto(), ACTOR);

      const createArg = transferRequestRepository.create.mock.calls[0][0];
      expect(createArg).not.toHaveProperty('poolId');
      expect(employeeRepository).not.toHaveProperty('update');
    });
  });

  describe('findById / findAll', () => {
    it('404s when the request does not exist', async () => {
      transferRequestRepository.findById.mockResolvedValue(null);

      await expect(service.findById('missing')).rejects.toThrow(NotFoundException);
    });

    it('returns the raw record when found', async () => {
      transferRequestRepository.findById.mockResolvedValue(TRANSFER_RECORD);

      await expect(service.findById('transfer-1')).resolves.toEqual(TRANSFER_RECORD);
    });

    it('delegates findAll filtering verbatim to the repository', async () => {
      transferRequestRepository.findMany.mockResolvedValue([TRANSFER_RECORD]);

      const result = await service.findAll({ employeeId: 'emp-1', status: 'DRAFT' });

      expect(transferRequestRepository.findMany).toHaveBeenCalledWith({ employeeId: 'emp-1', status: 'DRAFT' });
      expect(result).toEqual([TRANSFER_RECORD]);
    });
  });

  describe('transition — Transfer Lifecycle API', () => {
    it('404s before touching the workflow engine when the request does not exist', async () => {
      transferRequestRepository.findById.mockResolvedValue(null);

      await expect(service.transition('missing', 'SUBMITTED', ACTOR)).rejects.toThrow(NotFoundException);
      expect(workflowService.executeTransition).not.toHaveBeenCalled();
      expect(transferRequestRepository.recordStatusTransition).not.toHaveBeenCalled();
      expect(auditService.record).not.toHaveBeenCalled();
    });

    it('success (non-decision, e.g. DRAFT → SUBMITTED): delegates to WorkflowService.executeTransition and persists ONLY status', async () => {
      const draftRequest = { ...TRANSFER_RECORD, status: 'DRAFT' };
      transferRequestRepository.findById.mockResolvedValue(draftRequest);
      workflowService.executeTransition.mockImplementation(async (params: { persist: () => Promise<unknown> }) => params.persist());
      transferRequestRepository.update.mockResolvedValue({ ...draftRequest, status: 'SUBMITTED' });

      const result = await service.transition('transfer-1', 'SUBMITTED', ACTOR, 'Submitting for review.');

      expect(workflowService.executeTransition).toHaveBeenCalledWith(
        expect.objectContaining({
          entityType: 'TransferRequest',
          currentState: 'DRAFT',
          targetState: 'SUBMITTED',
          persist: expect.any(Function),
        }),
      );
      expect(transferRequestRepository.update).toHaveBeenCalledWith('transfer-1', { status: 'SUBMITTED' });
      expect(transferRequestRepository.update).not.toHaveBeenCalledWith(
        'transfer-1',
        expect.objectContaining({ decidedByUserId: expect.anything() }),
      );
      expect(result).toEqual({ ...draftRequest, status: 'SUBMITTED' });
    });

    it('success (decision outcome, SUBMITTED → APPROVED): stamps decidedByUserId/decidedByUsername/decidedAt/decisionRemarks — the mandatory Phase 3.1 rename', async () => {
      const submittedRequest = { ...TRANSFER_RECORD, status: 'SUBMITTED' };
      transferRequestRepository.findById.mockResolvedValue(submittedRequest);
      workflowService.executeTransition.mockImplementation(async (params: { persist: () => Promise<unknown> }) => params.persist());
      transferRequestRepository.update.mockResolvedValue({ ...submittedRequest, status: 'APPROVED' });

      await service.transition('transfer-1', 'APPROVED', ACTOR, 'Staffing need confirmed — approved.');

      expect(transferRequestRepository.update).toHaveBeenCalledWith('transfer-1', {
        status: 'APPROVED',
        decidedByUserId: 'user-1',
        decidedByUsername: 'priya.s',
        decidedAt: expect.any(Date),
        decisionRemarks: 'Staffing need confirmed — approved.',
      });
    });

    it('success (decision outcome, SUBMITTED → REJECTED): stamps the SAME decision fields — both APPROVED and REJECTED are decisions', async () => {
      const submittedRequest = { ...TRANSFER_RECORD, status: 'SUBMITTED' };
      transferRequestRepository.findById.mockResolvedValue(submittedRequest);
      workflowService.executeTransition.mockImplementation(async (params: { persist: () => Promise<unknown> }) => params.persist());
      transferRequestRepository.update.mockResolvedValue({ ...submittedRequest, status: 'REJECTED' });

      await service.transition('transfer-1', 'REJECTED', ACTOR, 'Cannot release this role this cycle.');

      expect(transferRequestRepository.update).toHaveBeenCalledWith('transfer-1', {
        status: 'REJECTED',
        decidedByUserId: 'user-1',
        decidedByUsername: 'priya.s',
        decidedAt: expect.any(Date),
        decisionRemarks: 'Cannot release this role this cycle.',
      });
    });

    it('SUBMITTED → CANCELLED is NOT treated as a decision — no decidedBy* stamped (mirrors isDecision’s fromStatus===SUBMITTED && target in {APPROVED, REJECTED} guard)', async () => {
      const submittedRequest = { ...TRANSFER_RECORD, status: 'SUBMITTED' };
      transferRequestRepository.findById.mockResolvedValue(submittedRequest);
      workflowService.executeTransition.mockImplementation(async (params: { persist: () => Promise<unknown> }) => params.persist());
      transferRequestRepository.update.mockResolvedValue({ ...submittedRequest, status: 'CANCELLED' });

      await service.transition('transfer-1', 'CANCELLED', ACTOR, 'Withdrawn by requester.');

      expect(transferRequestRepository.update).toHaveBeenCalledWith('transfer-1', { status: 'CANCELLED' });
    });

    it('success: appends a permanent transfer_status_transitions row with the actor, from/to statuses, and reason', async () => {
      const draftRequest = { ...TRANSFER_RECORD, status: 'DRAFT' };
      transferRequestRepository.findById.mockResolvedValue(draftRequest);
      workflowService.executeTransition.mockImplementation(async (params: { persist: () => Promise<unknown> }) => params.persist());
      transferRequestRepository.update.mockResolvedValue({ ...draftRequest, status: 'SUBMITTED' });

      await service.transition('transfer-1', 'SUBMITTED', ACTOR, 'Submitting for review.');

      expect(transferRequestRepository.recordStatusTransition).toHaveBeenCalledWith({
        transferRequestId: 'transfer-1',
        fromStatus: 'DRAFT',
        toStatus: 'SUBMITTED',
        actorUserId: 'user-1',
        actorUsername: 'priya.s',
        reason: 'Submitting for review.',
      });
    });

    it('success: records TRANSFER_<TARGET> via AuditService.record(...) directly, with { fromStatus, toStatus, reason } metadata', async () => {
      const draftRequest = { ...TRANSFER_RECORD, status: 'DRAFT' };
      transferRequestRepository.findById.mockResolvedValue(draftRequest);
      workflowService.executeTransition.mockImplementation(async (params: { persist: () => Promise<unknown> }) => params.persist());
      transferRequestRepository.update.mockResolvedValue({ ...draftRequest, status: 'SUBMITTED' });

      await service.transition('transfer-1', 'SUBMITTED', ACTOR, 'Submitting for review.');

      expect(auditService.record).toHaveBeenCalledWith({
        entityType: 'Transfer',
        entityId: 'transfer-1',
        action: 'TRANSFER_SUBMITTED',
        actor: ACTOR,
        metadata: { fromStatus: 'DRAFT', toStatus: 'SUBMITTED', reason: 'Submitting for review.' },
      });
    });

    it('records a null reason in both the trail and the audit metadata when none is supplied', async () => {
      const draftRequest = { ...TRANSFER_RECORD, status: 'DRAFT' };
      transferRequestRepository.findById.mockResolvedValue(draftRequest);
      workflowService.executeTransition.mockImplementation(async (params: { persist: () => Promise<unknown> }) => params.persist());
      transferRequestRepository.update.mockResolvedValue({ ...draftRequest, status: 'SUBMITTED' });

      await service.transition('transfer-1', 'SUBMITTED', ACTOR);

      expect(transferRequestRepository.recordStatusTransition).toHaveBeenCalledWith(expect.objectContaining({ reason: null }));
      expect(auditService.record).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ reason: null }) }));
    });

    it('failure: propagates WorkflowService.executeTransition’s 409 ConflictException untouched, and never persists/records/audits (e.g. REJECTED → DRAFT, the design-review-approved omission)', async () => {
      const rejectedRequest = { ...TRANSFER_RECORD, status: 'REJECTED' };
      transferRequestRepository.findById.mockResolvedValue(rejectedRequest);
      const conflict = new ConflictException({
        message: "Cannot transition TransferRequest from 'REJECTED' to 'DRAFT'",
        currentState: 'REJECTED',
        requestedState: 'DRAFT',
        allowedStates: [],
      });
      workflowService.executeTransition.mockRejectedValue(conflict);

      await expect(service.transition('transfer-1', 'DRAFT', ACTOR)).rejects.toBe(conflict);

      expect(transferRequestRepository.update).not.toHaveBeenCalled();
      expect(transferRequestRepository.recordStatusTransition).not.toHaveBeenCalled();
      expect(auditService.record).not.toHaveBeenCalled();
    });

    it('never writes to Employee.poolId on an APPROVED decision — approved intent only, not executed movement (Architectural Rule "keep workforce movement out of scope")', async () => {
      const submittedRequest = { ...TRANSFER_RECORD, status: 'SUBMITTED' };
      transferRequestRepository.findById.mockResolvedValue(submittedRequest);
      workflowService.executeTransition.mockImplementation(async (params: { persist: () => Promise<unknown> }) => params.persist());
      transferRequestRepository.update.mockResolvedValue({ ...submittedRequest, status: 'APPROVED' });

      await service.transition('transfer-1', 'APPROVED', ACTOR, 'Approved.');

      const updateArg = transferRequestRepository.update.mock.calls[0][1] as Prisma.TransferRequestUpdateInput;
      expect(updateArg).not.toHaveProperty('employee');
      expect(updateArg).not.toHaveProperty('poolId');
      expect(employeeRepository).not.toHaveProperty('update');
    });
  });

  describe('getStatusTransitions — lifecycle-history read path', () => {
    const TRANSITION_RECORD: TransferStatusTransition = {
      id: 'transition-1',
      fromStatus: 'DRAFT',
      toStatus: 'SUBMITTED',
      actorUserId: 'user-1',
      actorUsername: 'priya.s',
      reason: null,
      transitionedAt: new Date('2026-06-02T00:00:00.000Z'),
      transferRequestId: 'transfer-1',
    };

    it('404s before querying the transition table when the request does not exist', async () => {
      transferRequestRepository.findById.mockResolvedValue(null);

      await expect(service.getStatusTransitions('missing')).rejects.toThrow(NotFoundException);
      expect(transferRequestRepository.findStatusTransitions).not.toHaveBeenCalled();
    });

    it('delegates to TransferRequestRepository.findStatusTransitions and returns its rows verbatim, oldest-first', async () => {
      transferRequestRepository.findById.mockResolvedValue(TRANSFER_RECORD);
      transferRequestRepository.findStatusTransitions.mockResolvedValue([TRANSITION_RECORD]);

      const result = await service.getStatusTransitions('transfer-1');

      expect(transferRequestRepository.findStatusTransitions).toHaveBeenCalledWith('transfer-1');
      expect(result).toEqual([TRANSITION_RECORD]);
    });

    it('returns an empty array — not a 404 — for a request that exists but has no recorded transitions yet', async () => {
      transferRequestRepository.findById.mockResolvedValue(TRANSFER_RECORD);
      transferRequestRepository.findStatusTransitions.mockResolvedValue([]);

      await expect(service.getStatusTransitions('transfer-1')).resolves.toEqual([]);
    });
  });
});
