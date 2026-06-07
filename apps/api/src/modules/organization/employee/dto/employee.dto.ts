import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * CreateEmployeeDto / UpdateEmployeeDto
 * =============================================================================
 * Request payloads for `POST /organization/employees` and
 * `PATCH /organization/employees/:id`.
 *
 * `employeeCode` is the natural key (`@unique` in the schema, and explicitly
 * named in the Phase 1.2 spec's VALIDATION RULES — "employeeCode unique") and
 * is therefore present on create but absent from update, exactly mirroring
 * `code` on `CreateSbgDto`/`UpdateSbgDto`.
 *
 * `poolId`/`gradeId` are required FKs on create; both are optionally
 * re-assignable on update (an employee can move pools or be re-graded —
 * ordinary HR operations), and `EmployeeService` validates each target
 * exists before the write, the same "friendly pre-check" pattern `ZicService`
 * established for `sbgId`.
 * =============================================================================
 */
export class CreateEmployeeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  employeeCode!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name!: string;

  @IsString()
  poolId!: string;

  @IsString()
  gradeId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  designation?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsDateString()
  dateOfJoining?: string;

  @IsOptional()
  @IsDateString()
  dateOfExit?: string;
}

export class UpdateEmployeeDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  poolId?: string;

  @IsOptional()
  @IsString()
  gradeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  designation?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsDateString()
  dateOfJoining?: string;

  @IsOptional()
  @IsDateString()
  dateOfExit?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
