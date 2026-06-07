import { IsDateString, IsInt, IsOptional, IsString, Min, MaxLength, MinLength } from 'class-validator';

/**
 * CreateProjectMilestoneDto / UpdateProjectMilestoneDto
 * =============================================================================
 * Request payloads for `POST /organization/project-milestones` and
 * `PATCH /organization/project-milestones/:id`.
 *
 * `sequence` carries `@IsInt() @Min(1)` — the DTO-layer half of both the
 * hand-authored `project_milestones_sequence_positive` CHECK (`sequence > 0`)
 * and the `@@unique([projectId, sequence])` ordering guarantee (see that
 * migration's header); `ProjectMilestoneService` re-asserts the bound AND
 * owns the cross-row uniqueness-within-project check no single-column
 * constraint can express as a friendly `409` (mirrors `ProjectService`'s
 * `code`-uniqueness rationale).
 *
 * `status` is a free-form `String` here — see `project-financial-core.prisma`'s
 * header for why no `MilestoneStatus` enum was introduced; the illustrative
 * service-owned vocabulary (`PLANNED | IN_PROGRESS | COMPLETED | DELAYED |
 * CANCELLED`) is validated at the service layer
 * (`ProjectMilestoneService.MILESTONE_STATUS_VOCABULARY`), exactly the
 * division of labour `Allocation.status`/`.allocationType` already established.
 *
 * `plannedDate` is required (a milestone's whole purpose is to plan a date);
 * `actualDate` is optional — `null`/omitted means "not yet reached." The pair
 * is what the future "Schedule Stress" / delay-factor computations
 * (`calculated-metrics.prisma`'s placeholder names them) will compare.
 *
 * `projectId` is present on create only — re-parenting a milestone to a
 * different project via update is intentionally NOT supported, mirroring
 * `UpdateAllocationDto`'s "changing the parent is a different fact, not an
 * edit of this one" posture exactly (and `sequence` is project-scoped, so
 * re-parenting would silently invalidate the very ordering it guarantees).
 * =============================================================================
 */
export class CreateProjectMilestoneDto {
  @IsString()
  projectId!: string;

  @IsInt()
  @Min(1)
  sequence!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsDateString()
  plannedDate!: string;

  @IsOptional()
  @IsDateString()
  actualDate?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  status!: string;
}

export class UpdateProjectMilestoneDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  sequence?: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsDateString()
  plannedDate?: string;

  @IsOptional()
  @IsDateString()
  actualDate?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  status?: string;
}
