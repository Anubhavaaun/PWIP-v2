import {
  IsBoolean,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * CreateProjectDto / UpdateProjectDto
 * =============================================================================
 * Request payloads for `POST /organization/projects` and
 * `PATCH /organization/projects/:id`.
 *
 * `projectValue` carries `@Min(0)` — the DTO-layer half of the spec's
 * "projectValue must be >= 0" rule (the schema's hand-authored
 * `projects_projectValue_nonNegative` CHECK constraint is the database-layer
 * backstop; `ProjectService` re-asserts it server-side too, so the rule holds
 * regardless of which layer a caller manages to reach — see the service's
 * header for why that isn't redundant). It is intentionally typed `number`
 * here even though the column is `Decimal(18,2)`: `class-validator`/
 * `class-transformer` work in plain JS numbers at the DTO boundary, and
 * Prisma accepts a `number` for a `Decimal` input field — the same boundary
 * conversion every `Decimal`-backed DTO in this codebase will need.
 *
 * `code` is the natural key — present on create, immutable on update,
 * mirroring `CreateSbgDto`/`UpdateSbgDto`. `zicId` is required on create and
 * optionally re-assignable on update (a project can be reassigned to a
 * different ZIC); `ProjectService` validates the target exists.
 * =============================================================================
 */
export class CreateProjectDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name!: string;

  @IsNumber()
  @Min(0)
  projectValue!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  status!: string;

  @IsString()
  zicId!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsDateString()
  plannedStartDate?: string;

  @IsOptional()
  @IsDateString()
  plannedEndDate?: string;

  @IsOptional()
  @IsDateString()
  actualEndDate?: string;
}

export class UpdateProjectDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  projectValue?: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsString()
  zicId?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsDateString()
  plannedStartDate?: string;

  @IsOptional()
  @IsDateString()
  plannedEndDate?: string;

  @IsOptional()
  @IsDateString()
  actualEndDate?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
