import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * CreateSbgDto / UpdateSbgDto
 * =============================================================================
 * Request payloads for `POST /organization/sbgs` and `PATCH /organization/sbgs/:id`.
 *
 * `code` is the natural key (`@unique` in the schema) and is therefore present
 * on create but deliberately ABSENT from the update shape — natural keys are
 * not edited in place; if a code genuinely needs to change, that is a new
 * record plus a migration of references, not a `PATCH`. `isActive` is the
 * soft-delete flag (see `SbgService.deactivate`) and is likewise excluded from
 * the general update shape — it has its own dedicated lifecycle endpoint so
 * "rename this SBG" and "deactivate this SBG" remain two distinct, auditable
 * operations rather than one undifferentiated PATCH that could do either.
 * =============================================================================
 */
export class CreateSbgDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateSbgDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
