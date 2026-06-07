import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/**
 * TransitionDto
 * =============================================================================
 * The single request payload shape for every `POST .../:id/transition` route
 * the Phase 2.3 brief names — Project, ProjectFinancial, ProjectMilestone —
 * verbatim per its §5: `{ "targetStatus": "ACTIVE" }`. One DTO, reused across
 * all three controllers, mirrors `WorkflowService` itself: the REQUEST shape
 * that drives a lifecycle transition is exactly as entity-agnostic as the
 * engine that validates it — there is no per-entity reason for it to vary.
 *
 * `targetStatus` is free-form `String` here, not a per-entity union — this
 * DTO sits at the HTTP boundary, before `WorkflowService` ever sees the
 * value; rejecting an unrecognised target is `validateTransition`'s job
 * (a `409` carrying current/requested/allowed state, per §9), not this
 * layer's `400`. Validating it here too would produce two competing error
 * shapes for the same "you named an illegal target" mistake — exactly the
 * kind of redundant, inconsistent-by-construction overlap `ProjectMilestone`
 * choosing "status field, no `isActive`" (rather than both) was designed to
 * avoid. `@MaxLength(64)` mirrors `UpdateProjectDto.status`'s bound — the
 * one DTO-layer guard that genuinely belongs here: "is this even a plausible
 * status string," not "is it THE right one."
 * =============================================================================
 */
export class TransitionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  targetStatus!: string;
}
