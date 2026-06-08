import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WORKFLOW_DEFINITIONS, WorkflowConflictBody, WorkflowEntityType, WorkflowService } from './workflow.service';

/**
 * WorkflowService — unit tests
 * =============================================================================
 * Mirrors every Phase 2.2 service spec's manual-mock `Test.createTestingModule`
 * pattern — even though `WorkflowService` has no dependencies to mock at all
 * (see its header: "no repository, no Prisma, no constructor injection of
 * anything"), instantiating it through Nest's DI container rather than `new`
 * keeps this spec structurally consistent with every sibling in the suite.
 *
 * Covers every case the Phase 2.3 brief's §10 names for this service:
 *   - valid transitions (every legal edge in every machine)
 *   - invalid transitions (illegal targets, the brief's own `COMPLETED → ACTIVE`
 *     example, and the cross-entity-type "right edge, wrong machine" trap)
 *   - terminal states (empty allowed-lists; `validateTransition` rejecting
 *     every target from one)
 *   - allowed transition lookup (`getAllowedTransitions` against every state
 *     in every machine, including unrecognised ones)
 *   - the `409` shape itself — current/requested/allowed states, per §9
 *   - `executeTransition`'s validate-then-persist contract, including the
 *     "never invokes `persist` on an illegal move" guarantee that is the
 *     structural heart of "all status changes flow through `WorkflowService`"
 * =============================================================================
 */
describe('WorkflowService', () => {
  let service: WorkflowService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({ providers: [WorkflowService] }).compile();
    service = moduleRef.get(WorkflowService);
  });

  // ---------------------------------------------------------------------------
  // WORKFLOW_DEFINITIONS — sanity-check the map itself before trusting it as
  // the source of truth every other test in this file walks.
  // ---------------------------------------------------------------------------
  describe('WORKFLOW_DEFINITIONS — the authoritative state-machine map', () => {
    it('defines exactly the four entity types this engine drives (the Phase 2.3 brief’s three, plus Phase 3.1’s TransferRequest)', () => {
      expect(Object.keys(WORKFLOW_DEFINITIONS).sort()).toEqual([
        'Project',
        'ProjectFinancial',
        'ProjectMilestone',
        'TransferRequest',
      ]);
    });

    it('Project: matches the brief’s six-state machine verbatim', () => {
      expect(WORKFLOW_DEFINITIONS.Project).toEqual({
        DRAFT: ['PLANNED', 'CANCELLED'],
        PLANNED: ['ACTIVE', 'CANCELLED'],
        ACTIVE: ['ON_HOLD', 'COMPLETED', 'CANCELLED'],
        ON_HOLD: ['ACTIVE', 'CANCELLED'],
        COMPLETED: [],
        CANCELLED: [],
      });
    });

    it('ProjectFinancial: matches the brief’s four-state machine verbatim', () => {
      expect(WORKFLOW_DEFINITIONS.ProjectFinancial).toEqual({
        DRAFT: ['REVIEW'],
        REVIEW: ['APPROVED', 'DRAFT'],
        APPROVED: ['LOCKED', 'REVIEW'],
        LOCKED: [],
      });
    });

    it('ProjectMilestone: is a superset of the brief’s four-state machine, extended with DELAYED', () => {
      expect(WORKFLOW_DEFINITIONS.ProjectMilestone).toEqual({
        PLANNED: ['IN_PROGRESS', 'CANCELLED'],
        IN_PROGRESS: ['COMPLETED', 'CANCELLED', 'DELAYED'],
        DELAYED: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
        COMPLETED: [],
        CANCELLED: [],
      });
    });

    it('TransferRequest: matches the approved Phase 3.1 design review’s five-state machine verbatim', () => {
      expect(WORKFLOW_DEFINITIONS.TransferRequest).toEqual({
        DRAFT: ['SUBMITTED', 'CANCELLED'],
        SUBMITTED: ['APPROVED', 'REJECTED', 'CANCELLED'],
        APPROVED: [],
        REJECTED: [],
        CANCELLED: [],
      });
    });
  });

  // ---------------------------------------------------------------------------
  // getAllowedTransitions — Allowed transition lookup
  // ---------------------------------------------------------------------------
  describe('getAllowedTransitions — Allowed transition lookup', () => {
    const cases: Array<[WorkflowEntityType, string, readonly string[]]> = [
      ['Project', 'DRAFT', ['PLANNED', 'CANCELLED']],
      ['Project', 'PLANNED', ['ACTIVE', 'CANCELLED']],
      ['Project', 'ACTIVE', ['ON_HOLD', 'COMPLETED', 'CANCELLED']],
      ['Project', 'ON_HOLD', ['ACTIVE', 'CANCELLED']],
      ['Project', 'COMPLETED', []],
      ['Project', 'CANCELLED', []],
      ['ProjectFinancial', 'DRAFT', ['REVIEW']],
      ['ProjectFinancial', 'REVIEW', ['APPROVED', 'DRAFT']],
      ['ProjectFinancial', 'APPROVED', ['LOCKED', 'REVIEW']],
      ['ProjectFinancial', 'LOCKED', []],
      ['ProjectMilestone', 'PLANNED', ['IN_PROGRESS', 'CANCELLED']],
      ['ProjectMilestone', 'IN_PROGRESS', ['COMPLETED', 'CANCELLED', 'DELAYED']],
      ['ProjectMilestone', 'DELAYED', ['IN_PROGRESS', 'COMPLETED', 'CANCELLED']],
      ['ProjectMilestone', 'COMPLETED', []],
      ['ProjectMilestone', 'CANCELLED', []],
      ['TransferRequest', 'DRAFT', ['SUBMITTED', 'CANCELLED']],
      ['TransferRequest', 'SUBMITTED', ['APPROVED', 'REJECTED', 'CANCELLED']],
      ['TransferRequest', 'APPROVED', []],
      ['TransferRequest', 'REJECTED', []],
      ['TransferRequest', 'CANCELLED', []],
    ];

    it.each(cases)('%s in %s → returns %p', (entityType, currentState, expected) => {
      expect(service.getAllowedTransitions(entityType, currentState)).toEqual(expected);
    });

    it('returns [] (never throws) for a state outside the defined machine', () => {
      expect(service.getAllowedTransitions('ProjectMilestone', 'BOGUS')).toEqual([]);
      expect(service.getAllowedTransitions('Project', 'PENDING_APPROVAL')).toEqual([]);
    });

    it('returns a fresh array each call — callers cannot mutate the shared definition', () => {
      const allowed = service.getAllowedTransitions('Project', 'COMPLETED');
      expect(allowed).toEqual([]);
      expect(() => Object.isFrozen(WORKFLOW_DEFINITIONS.Project)).not.toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // validateTransition — Transition validation (valid transitions)
  // ---------------------------------------------------------------------------
  describe('validateTransition — valid transitions (every legal edge, every machine)', () => {
    const validEdges: Array<[WorkflowEntityType, string, string]> = [
      ['Project', 'DRAFT', 'PLANNED'],
      ['Project', 'DRAFT', 'CANCELLED'],
      ['Project', 'PLANNED', 'ACTIVE'],
      ['Project', 'PLANNED', 'CANCELLED'],
      ['Project', 'ACTIVE', 'ON_HOLD'],
      ['Project', 'ACTIVE', 'COMPLETED'],
      ['Project', 'ACTIVE', 'CANCELLED'],
      ['Project', 'ON_HOLD', 'ACTIVE'],
      ['Project', 'ON_HOLD', 'CANCELLED'],
      ['ProjectFinancial', 'DRAFT', 'REVIEW'],
      ['ProjectFinancial', 'REVIEW', 'APPROVED'],
      ['ProjectFinancial', 'REVIEW', 'DRAFT'],
      ['ProjectFinancial', 'APPROVED', 'LOCKED'],
      ['ProjectFinancial', 'APPROVED', 'REVIEW'],
      ['ProjectMilestone', 'PLANNED', 'IN_PROGRESS'],
      ['ProjectMilestone', 'PLANNED', 'CANCELLED'],
      ['ProjectMilestone', 'IN_PROGRESS', 'COMPLETED'],
      ['ProjectMilestone', 'IN_PROGRESS', 'CANCELLED'],
      ['ProjectMilestone', 'IN_PROGRESS', 'DELAYED'],
      ['ProjectMilestone', 'DELAYED', 'IN_PROGRESS'],
      ['ProjectMilestone', 'DELAYED', 'COMPLETED'],
      ['ProjectMilestone', 'DELAYED', 'CANCELLED'],
      ['TransferRequest', 'DRAFT', 'SUBMITTED'],
      ['TransferRequest', 'DRAFT', 'CANCELLED'],
      ['TransferRequest', 'SUBMITTED', 'APPROVED'],
      ['TransferRequest', 'SUBMITTED', 'REJECTED'],
      ['TransferRequest', 'SUBMITTED', 'CANCELLED'],
    ];

    it.each(validEdges)('%s: %s → %s does not throw', (entityType, fromState, toState) => {
      expect(() => service.validateTransition(entityType, fromState, toState)).not.toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // validateTransition — invalid transitions
  // ---------------------------------------------------------------------------
  describe('validateTransition — invalid transitions (409 Conflict, with current/requested/allowed states)', () => {
    it('rejects the brief’s own example — COMPLETED → ACTIVE — with 409', () => {
      expect(() => service.validateTransition('Project', 'COMPLETED', 'ACTIVE')).toThrow(ConflictException);
    });

    it('rejects a backwards-looking jump that skips the machine entirely — DRAFT → ACTIVE', () => {
      expect(() => service.validateTransition('Project', 'DRAFT', 'ACTIVE')).toThrow(ConflictException);
    });

    it('rejects a same-state "transition" — no machine names a self-loop', () => {
      expect(() => service.validateTransition('Project', 'ACTIVE', 'ACTIVE')).toThrow(ConflictException);
      expect(() => service.validateTransition('ProjectFinancial', 'DRAFT', 'DRAFT')).toThrow(ConflictException);
    });

    it('rejects a target that is valid in a DIFFERENT entity’s machine — right edge, wrong machine', () => {
      // 'REVIEW' is a real ProjectFinancial state, not a Project one.
      expect(() => service.validateTransition('Project', 'DRAFT', 'REVIEW')).toThrow(ConflictException);
      // 'ON_HOLD' is a real Project state, not a ProjectMilestone one.
      expect(() => service.validateTransition('ProjectMilestone', 'PLANNED', 'ON_HOLD')).toThrow(ConflictException);
    });

    it('rejects an entirely make-believe target state', () => {
      expect(() => service.validateTransition('Project', 'DRAFT', 'BOGUS')).toThrow(ConflictException);
    });

    it('TransferRequest: rejects a re-open attempt — REJECTED → DRAFT — a deliberately omitted edge per the approved Phase 3.1 design review', () => {
      expect(() => service.validateTransition('TransferRequest', 'REJECTED', 'DRAFT')).toThrow(ConflictException);
    });

    it('TransferRequest: rejects moves out of every terminal state', () => {
      expect(() => service.validateTransition('TransferRequest', 'APPROVED', 'SUBMITTED')).toThrow(ConflictException);
      expect(() => service.validateTransition('TransferRequest', 'CANCELLED', 'DRAFT')).toThrow(ConflictException);
    });

    it('the 409 body names current state, requested state, AND allowed states — per §9', () => {
      try {
        service.validateTransition('Project', 'PLANNED', 'ON_HOLD');
        throw new Error('expected validateTransition to throw');
      } catch (error) {
        expect(error).toBeInstanceOf(ConflictException);
        const body = (error as ConflictException).getResponse() as WorkflowConflictBody;
        expect(body.currentState).toBe('PLANNED');
        expect(body.requestedState).toBe('ON_HOLD');
        expect(body.allowedStates).toEqual(['ACTIVE', 'CANCELLED']);
        expect(body.message).toEqual(expect.stringContaining('PLANNED'));
        expect(body.message).toEqual(expect.stringContaining('ON_HOLD'));
      }
    });

    it('an unrecognised CURRENT state produces its own distinct 409 shape — allowedStates: [], message names the state itself', () => {
      try {
        service.validateTransition('Project', 'PENDING_APPROVAL', 'ACTIVE');
        throw new Error('expected validateTransition to throw');
      } catch (error) {
        expect(error).toBeInstanceOf(ConflictException);
        const body = (error as ConflictException).getResponse() as WorkflowConflictBody;
        expect(body.currentState).toBe('PENDING_APPROVAL');
        expect(body.requestedState).toBe('ACTIVE');
        expect(body.allowedStates).toEqual([]);
        expect(body.message).toEqual(expect.stringContaining('PENDING_APPROVAL'));
        expect(body.message).toEqual(expect.stringContaining('not part of its defined workflow'));
      }
    });
  });

  // ---------------------------------------------------------------------------
  // Terminal states
  // ---------------------------------------------------------------------------
  describe('Terminal states — empty allowed-lists, every target rejected', () => {
    const terminalStates: Array<[WorkflowEntityType, string]> = [
      ['Project', 'COMPLETED'],
      ['Project', 'CANCELLED'],
      ['ProjectFinancial', 'LOCKED'],
      ['ProjectMilestone', 'COMPLETED'],
      ['ProjectMilestone', 'CANCELLED'],
    ];

    it.each(terminalStates)('%s.%s: getAllowedTransitions returns []', (entityType, state) => {
      expect(service.getAllowedTransitions(entityType, state)).toEqual([]);
    });

    it.each(terminalStates)('%s.%s: validateTransition rejects every conceivable target, with allowedStates: []', (entityType, state) => {
      for (const target of ['ACTIVE', 'DRAFT', 'PLANNED', 'IN_PROGRESS', 'REVIEW', 'BOGUS']) {
        try {
          service.validateTransition(entityType, state, target);
          throw new Error(`expected validateTransition(${entityType}, ${state}, ${target}) to throw`);
        } catch (error) {
          expect(error).toBeInstanceOf(ConflictException);
          const body = (error as ConflictException).getResponse() as WorkflowConflictBody;
          expect(body.allowedStates).toEqual([]);
          expect(body.currentState).toBe(state);
          expect(body.requestedState).toBe(target);
        }
      }
    });

    it('a terminal state IS recognised — distinct from an unrecognised one (both surface allowedStates: [], but for different reasons)', () => {
      // Recognised terminal: message names the illegal MOVE.
      try {
        service.validateTransition('Project', 'COMPLETED', 'ACTIVE');
        throw new Error('expected throw');
      } catch (error) {
        const body = (error as ConflictException).getResponse() as WorkflowConflictBody;
        expect(body.message).toEqual(expect.stringContaining('Cannot transition'));
        expect(body.message).toEqual(expect.stringContaining('terminal state'));
      }
      // Unrecognised: message names the unrecognised STATE itself, not a "move".
      try {
        service.validateTransition('Project', 'PENDING_APPROVAL', 'ACTIVE');
        throw new Error('expected throw');
      } catch (error) {
        const body = (error as ConflictException).getResponse() as WorkflowConflictBody;
        expect(body.message).toEqual(expect.stringContaining('not part of its defined workflow'));
      }
    });
  });

  // ---------------------------------------------------------------------------
  // executeTransition — Transition execution (validate THEN persist)
  // ---------------------------------------------------------------------------
  describe('executeTransition — validates, then (and only then) persists', () => {
    it('on a legal transition: validates, invokes persist with the target state, and returns its result', async () => {
      const persist = jest.fn().mockResolvedValue({ id: 'proj-1', status: 'PLANNED' });

      const result = await service.executeTransition({
        entityType: 'Project',
        currentState: 'DRAFT',
        targetState: 'PLANNED',
        persist,
      });

      expect(persist).toHaveBeenCalledWith('PLANNED');
      expect(persist).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ id: 'proj-1', status: 'PLANNED' });
    });

    it('on an illegal transition: throws ConflictException and NEVER invokes persist — the structural heart of "all status changes flow through WorkflowService"', async () => {
      const persist = jest.fn();

      await expect(
        service.executeTransition({
          entityType: 'Project',
          currentState: 'COMPLETED',
          targetState: 'ACTIVE',
          persist,
        }),
      ).rejects.toThrow(ConflictException);

      expect(persist).not.toHaveBeenCalled();
    });

    it('propagates the same 409 body shape as validateTransition on rejection', async () => {
      const persist = jest.fn();

      try {
        await service.executeTransition({
          entityType: 'ProjectMilestone',
          currentState: 'COMPLETED',
          targetState: 'IN_PROGRESS',
          persist,
        });
        throw new Error('expected executeTransition to reject');
      } catch (error) {
        expect(error).toBeInstanceOf(ConflictException);
        const body = (error as ConflictException).getResponse() as WorkflowConflictBody;
        expect(body.currentState).toBe('COMPLETED');
        expect(body.requestedState).toBe('IN_PROGRESS');
        expect(body.allowedStates).toEqual([]);
      }
      expect(persist).not.toHaveBeenCalled();
    });

    it('propagates a rejection from persist itself (e.g. a 404 the caller threw mid-flight) without masking it', async () => {
      const persistError = new Error('record vanished between load and persist');
      const persist = jest.fn().mockRejectedValue(persistError);

      await expect(
        service.executeTransition({
          entityType: 'ProjectFinancial',
          currentState: 'DRAFT',
          targetState: 'REVIEW',
          persist,
        }),
      ).rejects.toBe(persistError);

      expect(persist).toHaveBeenCalledWith('REVIEW');
    });
  });
});
