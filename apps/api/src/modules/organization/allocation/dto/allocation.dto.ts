import { IsDateString, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

/**
 * CreateAllocationDto / UpdateAllocationDto
 * =============================================================================
 * Request payloads for `POST /organization/allocations` and
 * `PATCH /organization/allocations/:id`.
 *
 * `allocationPercent` carries `@Min(0) @Max(100)` — the DTO-layer half of the
 * spec's "allocationPercent must be between 0 and 100" rule (the migration's
 * hand-authored `allocations_allocationPercent_validRange` CHECK constraint
 * is the database-layer backstop; `AllocationService` re-asserts the bound —
 * AND the two cross-row rules no single-table constraint can express — at
 * the service layer; see its header for the full three-rule design).
 *
 * `effectiveFrom` is required (an allocation's window must have a start);
 * `effectiveTo` is optional — `null`/omitted means "open-ended, still active".
 * `allocationType`/`status` are free-form strings, exactly as the schema
 * models them (see `Allocation`'s header comment for the illustrative
 * vocabularies — `status` is what the overlap query keys off of).
 *
 * Re-parenting an allocation to a different employee/project via update is
 * intentionally NOT supported — `employeeId`/`projectId` are absent from
 * `UpdateAllocationDto`. An allocation is a record of "this employee, on
 * this project, for this window"; changing either side is a different fact,
 * not an edit of this one (consistent with the model's "ending an allocation
 * is a status transition, never an in-place identity change" posture).
 * =============================================================================
 */
export class CreateAllocationDto {
  @IsString()
  employeeId!: string;

  @IsString()
  projectId!: string;

  @IsNumber()
  @Min(0)
  @Max(100)
  allocationPercent!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  allocationType!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  status!: string;

  @IsDateString()
  effectiveFrom!: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;

  @IsOptional()
  @IsString()
  note?: string;
}

export class UpdateAllocationDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  allocationPercent?: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  allocationType?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
