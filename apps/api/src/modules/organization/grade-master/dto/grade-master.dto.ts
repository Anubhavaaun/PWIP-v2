import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

/**
 * CreateGradeMasterDto / UpdateGradeMasterDto
 * =============================================================================
 * Request payloads for `POST /organization/grade-masters` and
 * `PATCH /organization/grade-masters/:id`.
 *
 * `sequence` operationalizes the grade catalogue's comparable order (see the
 * model's header comment — the one thing an "is this within the S3-E6 band"
 * check cannot exist without); `isPlanningFocus` is the boolean that
 * resolves Risk 6.2 by construction. Both are mutable on update — sequencing
 * and planning-focus designation are exactly the kind of "adjustable without
 * a code change" levers the schema was designed to expose.
 * =============================================================================
 */
export class CreateGradeMasterDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name!: string;

  @IsInt()
  @Min(0)
  sequence!: number;

  @IsOptional()
  @IsBoolean()
  isPlanningFocus?: boolean;
}

export class UpdateGradeMasterDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sequence?: number;

  @IsOptional()
  @IsBoolean()
  isPlanningFocus?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
