import { ConflictException, Injectable } from '@nestjs/common';

/**
 * The entity types this engine currently knows how to drive — the three the
 * Phase 2.3 brief named ("a reusable workflow/state-transition engine for
 * Projects, Financials, and Milestones"), plus `TransferRequest` — the Phase
 * 3.1 "Transfer Hub Foundation" addition (see `WORKFLOW_DEFINITIONS`'s
 * `--- TransferRequest ---` section below for its five-state machine). A
 * `Record<WorkflowEntityType, ...>` below is what makes `WORKFLOW_DEFINITIONS`
 * exhaustive at compile time: adding a new entity type here forces a compile
 * error everywhere a definition is missing — the same "the type system is the
 * checklist" posture `MILESTONE_STATUS_VOCABULARY`/`SUPPORTED_CURRENCIES`
 * already lean on for their own closed vocabularies, now extended a fourth
 * time with zero new architecture invented.
 */
export type WorkflowEntityType = 'Project' | 'ProjectFinancial' | 'ProjectMilestone' | 'TransferRequest';

/**
 * One workflow definition: every recognised state mapped to the list of
 * states a transition FROM it may legally land ON. An empty array is a
 * TERMINAL state — "no transitions" in the brief's language — modelled as
 * "a real, present entry whose allowed-list is empty," never as a missing
 * key. That distinction is exactly what lets `getAllowedTransitions` and
 * `validateTransition` tell "this is a terminal state" (recognised, empty
 * list) apart from "this entity is in a state outside the defined machine
 * altogether" (unrecognised key, see `ProjectMilestone.DELAYED` below) —
 * two genuinely different situations that deserve two different error
 * messages, not one undifferentiated "no".
 */
type WorkflowStateMap = Readonly<Record<string, readonly string[]>>;

/**
 * WORKFLOW_DEFINITIONS
 * =============================================================================
 * The single authoritative source of truth for every state machine this
 * engine drives — exported alongside the service exactly as
 * `MILESTONE_STATUS_VOCABULARY`/`SUPPORTED_CURRENCIES`/
 * `TERMINAL_MILESTONE_STATUSES` are, so tests and any future consumer can
 * assert against the SAME list the engine itself enforces rather than a
 * re-derived shadow copy that could silently drift.
 *
 * Each machine below is `String`-keyed and `String`-valued — continuing the
 * EXACT SAME "service-owned vocabulary, no schema-level enum" posture
 * `project-financial-core.prisma`'s header established for every status-
 * shaped column this engine drives (`Project.status`/`ProjectMilestone.status`/
 * `ProjectFinancial.status`/`ProjectStatusTransition.fromStatus|toStatus`).
 * This map — not a database CHECK, not a TypeScript union on the column type
 * — is genuinely where the closed vocabulary now lives, mirroring exactly how
 * `MILESTONE_STATUS_VOCABULARY` already relates to `ProjectMilestone.status`.
 *
 * --- Project (six states, per the Phase 2.3 brief verbatim) ---
 *   DRAFT ──▶ PLANNED, CANCELLED
 *   PLANNED ──▶ ACTIVE, CANCELLED
 *   ACTIVE ──▶ ON_HOLD, COMPLETED, CANCELLED
 *   ON_HOLD ──▶ ACTIVE, CANCELLED
 *   COMPLETED ──▶ (terminal)
 *   CANCELLED ──▶ (terminal)
 *
 * NOTE on `PENDING_APPROVAL`/`APPROVED`/`REJECTED`: Phase 2.1's schema header
 * anticipated an eight-state vocabulary including these three, and one
 * SEEDED, HISTORICAL `ProjectStatusTransition` row records a real
 * `DRAFT → PENDING_APPROVAL` transition that happened under it. This six-
 * state machine — specified explicitly, verbatim, by the Phase 2.3 brief —
 * supersedes that anticipation as the live, enforced vocabulary going
 * forward. The historical row is untouched: `ProjectStatusTransition` is a
 * permanent, append-only governance trail (see its doc-comment — "an audit
 * trail that can be edited after the fact is not an audit trail"), and it
 * correctly preserves what the vocabulary allowed AT THE TIME it was written,
 * not a constraint on what THIS engine must allow today. No live
 * `Project.status` value is, or has ever been, `PENDING_APPROVAL`/`APPROVED`/
 * `REJECTED` (confirmed against the live database before writing this map —
 * all five seeded projects sit in `ACTIVE`/`PLANNED`/`DRAFT`/`COMPLETED`,
 * every one of them inside this six-state machine already), so adopting this
 * narrower, spec-given machine strands no live row.
 *
 * --- ProjectFinancial (four states, per the Phase 2.3 brief verbatim) ---
 *   DRAFT ──▶ REVIEW
 *   REVIEW ──▶ APPROVED, DRAFT
 *   APPROVED ──▶ LOCKED, REVIEW
 *   LOCKED ──▶ (terminal)
 *
 * Backed by the new `ProjectFinancial.status` column this phase's companion
 * migration added (see `project-financial-core.prisma`'s AMENDMENT 2 — there
 * was, before it, no column for this machine to drive at all).
 *
 * --- ProjectMilestone (five states — a SUPERSET of the brief's four) ---
 *   PLANNED ──▶ IN_PROGRESS, CANCELLED
 *   IN_PROGRESS ──▶ COMPLETED, CANCELLED, DELAYED
 *   DELAYED ──▶ IN_PROGRESS, COMPLETED, CANCELLED
 *   COMPLETED ──▶ (terminal)
 *   CANCELLED ──▶ (terminal)
 *
 * The brief specified four states (omitting `DELAYED`). Live data already
 * contains a seeded milestone with `status = 'DELAYED'`, and Phase 2.1's
 * schema header / Phase 2.2's `MILESTONE_STATUS_VOCABULARY` both document
 * `DELAYED` as part of this entity's real, five-state vocabulary. Per an
 * explicit decision made when this conflict was surfaced, `DELAYED` is
 * included here as a fifth state — reachable from `IN_PROGRESS` (a milestone
 * slips), and itself exiting to `IN_PROGRESS` (it gets back on track),
 * `COMPLETED` (it finishes anyway, late), or `CANCELLED` (it's abandoned) —
 * rather than leaving that one seeded row permanently un-transitionable
 * the moment this engine becomes its only path to a new state. This makes
 * the live machine a SUPERSET of the brief's four-state list, not a
 * contradiction of it: every transition the brief named is present, intact,
 * and unchanged; one additional state and its transitions were added to
 * cover what Phase 2.1/2.2 already established as real.
 *
 * --- TransferRequest (five states, Phase 3.1 "Transfer Hub Foundation") ---
 *   DRAFT ──▶ SUBMITTED, CANCELLED
 *   SUBMITTED ──▶ APPROVED, REJECTED, CANCELLED
 *   APPROVED ──▶ (terminal)
 *   REJECTED ──▶ (terminal)
 *   CANCELLED ──▶ (terminal)
 *
 * Structurally closest to `ProjectFinancial` — a single linear review gate
 * with terminal outcomes and no re-open paths — the right sibling to model
 * after per the approved Phase 3.1 design review. Two refinements beyond the
 * brief's three literal branches (`DRAFT→SUBMITTED→APPROVED`/`→REJECTED`,
 * `DRAFT→CANCELLED`), both ADDITIVE EDGES on the same five states, no new
 * states invented:
 *   - `SUBMITTED ──▶ CANCELLED` added: a requester must be able to withdraw a
 *     pending request before anyone decides on it ("I submitted this by
 *     mistake"), not only while it's still a private `DRAFT`.
 *   - `REJECTED ──▶ DRAFT` deliberately OMITTED (unlike `ProjectFinancial`'s
 *     `REVIEW → DRAFT` send-back): a transfer decision is a closed governance
 *     event, not an iterative review cycle — "try again" means filing a NEW
 *     `TransferRequest` (preserving the rejected one as an immutable
 *     historical record), not mutating a decided one back to life.
 * =============================================================================
 */
export const WORKFLOW_DEFINITIONS: Readonly<Record<WorkflowEntityType, WorkflowStateMap>> = Object.freeze({
  Project: Object.freeze({
    DRAFT: ['PLANNED', 'CANCELLED'],
    PLANNED: ['ACTIVE', 'CANCELLED'],
    ACTIVE: ['ON_HOLD', 'COMPLETED', 'CANCELLED'],
    ON_HOLD: ['ACTIVE', 'CANCELLED'],
    COMPLETED: [],
    CANCELLED: [],
  }),
  ProjectFinancial: Object.freeze({
    DRAFT: ['REVIEW'],
    REVIEW: ['APPROVED', 'DRAFT'],
    APPROVED: ['LOCKED', 'REVIEW'],
    LOCKED: [],
  }),
  ProjectMilestone: Object.freeze({
    PLANNED: ['IN_PROGRESS', 'CANCELLED'],
    IN_PROGRESS: ['COMPLETED', 'CANCELLED', 'DELAYED'],
    DELAYED: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
    COMPLETED: [],
    CANCELLED: [],
  }),
  TransferRequest: Object.freeze({
    DRAFT: ['SUBMITTED', 'CANCELLED'],
    SUBMITTED: ['APPROVED', 'REJECTED', 'CANCELLED'],
    APPROVED: [],
    REJECTED: [],
    CANCELLED: [],
  }),
});

/**
 * The exact shape `validateTransition`/`executeTransition` throw as a
 * `ConflictException`'s response body on an invalid transition — satisfying
 * the brief's §9 requirement verbatim: "Error response must clearly indicate:
 * current state, requested state, allowed states." `statusCode`/`error` are
 * appended by Nest's base `HttpException` machinery from the exception class;
 * everything below is what THIS engine controls and guarantees present.
 */
export interface WorkflowConflictBody {
  message: string;
  currentState: string;
  requestedState: string;
  allowedStates: readonly string[];
}

/**
 * Parameters for `executeTransition` — the validate-THEN-persist contract
 * that makes "all status changes flow through `WorkflowService`" true by
 * construction rather than by convention.
 *
 * `persist` is the one deliberate seam: a callback the calling service
 * supplies, encapsulating exactly how ITS entity is written back (which
 * repository, which Prisma shape, `connect`s, `Decimal`s, whatever that
 * entity's persistence needs). This is what keeps the engine GENERIC — it
 * never imports `ProjectRepository`/`ProjectFinancialRepository`/
 * `ProjectMilestoneRepository`, never learns their Prisma update-input
 * shapes, and stays exactly as reusable for a fourth, fifth, sixth entity
 * type as it is for these three. `WorkflowService` owns the ONE thing every
 * lifecycle transition genuinely shares — "is this move legal, given where
 * the entity is now?" — and refuses to own the one thing that genuinely
 * varies per entity — "how does this kind of row get written?" Exactly the
 * same separation `AuditService.record(...)` draws between "record
 * faithfully" (its job) and "decide what's worth recording" (each call
 * site's job) — see its header.
 *
 * Because `persist` is invoked from INSIDE `executeTransition`, strictly
 * after `validateTransition` returns without throwing, no caller can reach
 * a successful persist through this engine without first clearing
 * validation — the "no hard-coded controller logic, all status changes flow
 * through `WorkflowService`" requirement holds structurally, not by
 * discipline.
 */
export interface ExecuteTransitionParams<TEntity> {
  entityType: WorkflowEntityType;
  currentState: string;
  targetState: string;
  persist: (targetState: string) => Promise<TEntity>;
}

/**
 * WorkflowService
 * =============================================================================
 * The **Lifecycle Workflow Engine** named in the Phase 2.3 brief — a single,
 * generic, reusable state-machine validator/executor spanning every entity
 * `WORKFLOW_DEFINITIONS` names. Exposes exactly the three capabilities the
 * brief names, no more:
 *
 *   - `getAllowedTransitions(entityType, currentState)`
 *       → **Allowed transition lookup** — "what CAN this become, from here?"
 *         Pure, side-effect-free, never throws — an unrecognised
 *         `entityType`/`currentState` simply has no allowed transitions
 *         (`[]`), the same "absence is the honest answer" posture
 *         `varianceNotes`/`actualCost` nullability already model elsewhere
 *         in this domain. The natural backing for a future "show me the
 *         legal next states" UI affordance — exactly the kind of read-only,
 *         side-effect-free query `getEntityTimeline` is for `AuditService`.
 *
 *   - `validateTransition(entityType, fromState, toState)`
 *       → **Transition validation** — "IS this move legal?" Throws a
 *         `ConflictException` (HTTP `409`, per the brief's §9) carrying a
 *         `WorkflowConflictBody` whenever it is not; returns `void`
 *         (silently) whenever it is. Two distinct invalid shapes get two
 *         distinct, equally-explicit messages — "this entity sits in a state
 *         outside the defined machine altogether" (unrecognised `fromState`
 *         — e.g. a hypothetical `ProjectMilestone` row somehow holding a
 *         status this map has never heard of) versus "this entity's current
 *         state IS recognised, but this particular destination is not a
 *         legal move from it" (the brief's `COMPLETED → ACTIVE` example) —
 *         because conflating them would blur exactly the diagnostic clarity
 *         §9 asks for.
 *
 *   - `executeTransition({ entityType, currentState, targetState, persist })`
 *       → **Transition execution** — validates, THEN (and only then) invokes
 *         the caller-supplied `persist` callback and returns its result.
 *         This is the mandatory choke point every entity service's
 *         `transition(...)` method calls — see `ExecuteTransitionParams`'s
 *         doc-comment for exactly how that makes "all status changes flow
 *         through `WorkflowService`" a structural guarantee, not a
 *         convention every future change has to remember to honour.
 *
 * Deliberately stateless and dependency-free — no repository, no Prisma, no
 * constructor injection of anything at all. `WORKFLOW_DEFINITIONS` is a
 * frozen, in-memory map; every method is a pure function over it (plus, for
 * `executeTransition`, one caller-supplied side effect it does not interpret).
 * That is what "generic and reusable" cashes out to in code: this service
 * could be lifted into a standalone library tomorrow with zero changes.
 * =============================================================================
 */
@Injectable()
export class WorkflowService {
  /**
   * Allowed transition lookup — returns the live, authoritative list of
   * states `currentState` may legally move to, or `[]` if `currentState`
   * is either a recognised TERMINAL state or not part of `entityType`'s
   * defined machine at all. Callers that need to tell those two `[]` cases
   * apart should consult `WORKFLOW_DEFINITIONS[entityType]` directly (or
   * rely on `validateTransition`'s differentiated error messages) — this
   * method answers exactly one question, "what can I move TO," and answers
   * it the same honest way regardless of why the answer is empty.
   */
  getAllowedTransitions(entityType: WorkflowEntityType, currentState: string): readonly string[] {
    return WORKFLOW_DEFINITIONS[entityType][currentState] ?? [];
  }

  /**
   * Transition validation — throws `ConflictException` (`409`, satisfying
   * the brief's §9 verbatim: "Invalid transitions must return: 409 Conflict")
   * with a `WorkflowConflictBody` whenever `fromState → toState` is not a
   * legal move; returns `void` otherwise. Two distinguishable failure shapes:
   *
   *   1. `fromState` itself is not a key in `entityType`'s machine — the
   *      entity sits in a state this engine was never told how to drive.
   *      `allowedStates` is `[]` (there genuinely are none defined), and the
   *      message says so explicitly rather than implying "no legal moves
   *      from a recognised dead-end."
   *
   *   2. `fromState` IS recognised (its allowed-list — possibly empty, for a
   *      terminal state — is the authoritative answer), but `toState` is not
   *      in it. `allowedStates` carries that real list — empty for a
   *      terminal state (e.g. `COMPLETED → ACTIVE`, the brief's own example,
   *      surfaces `allowedStates: []`, unambiguously "nothing is legal from
   *      here"), non-empty otherwise — and the message names both the
   *      illegal destination and (implicitly, via the body) what WOULD have
   *      been legal.
   */
  validateTransition(entityType: WorkflowEntityType, fromState: string, toState: string): void {
    const machine = WORKFLOW_DEFINITIONS[entityType];
    const allowedStates = machine[fromState];

    if (allowedStates === undefined) {
      throw new ConflictException({
        message: `${entityType} is in state '${fromState}', which is not part of its defined workflow — no transitions are available from it`,
        currentState: fromState,
        requestedState: toState,
        allowedStates: [],
      } satisfies WorkflowConflictBody);
    }

    if (!allowedStates.includes(toState)) {
      throw new ConflictException({
        message: `Cannot transition ${entityType} from '${fromState}' to '${toState}' — allowed target state(s) from '${fromState}': ${
          allowedStates.length > 0 ? allowedStates.join(', ') : '(none — this is a terminal state)'
        }`,
        currentState: fromState,
        requestedState: toState,
        allowedStates,
      } satisfies WorkflowConflictBody);
    }
  }

  /**
   * Transition execution — validates `currentState → targetState` for
   * `entityType` (throwing exactly as `validateTransition` would on an
   * illegal move, and therefore never invoking `persist` in that case), then
   * invokes `persist(targetState)` and returns whatever it resolves to.
   *
   * The return type is generic (`TEntity`) and otherwise uninterpreted —
   * this engine has no opinion on what a "Project" or a "ProjectFinancial"
   * looks like once persisted; that is `persist`'s caller's concern, exactly
   * as `AuditService.record(...)` has no opinion on what `metadata` means.
   */
  async executeTransition<TEntity>(params: ExecuteTransitionParams<TEntity>): Promise<TEntity> {
    this.validateTransition(params.entityType, params.currentState, params.targetState);
    return params.persist(params.targetState);
  }
}
