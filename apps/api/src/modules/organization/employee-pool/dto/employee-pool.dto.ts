import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * CreateEmployeePoolDto / UpdateEmployeePoolDto
 * =============================================================================
 * Request payloads for `POST /organization/employee-pools` and
 * `PATCH /organization/employee-pools/:id`.
 *
 * `zicId` is deliberately OPTIONAL and NULLABLE on both create and update —
 * mirroring the schema's `zicId String?` design (see `EmployeePool`'s header
 * comment in `organizational-backbone.prisma`): omitted/`null` means "shared,
 * organization-wide pool"; a string means "owned by, and locally scoped to,
 * one ZIC." `@IsOptional()` makes both `undefined` (omitted) and `null`
 * (explicitly cleared) pass validation — exactly the two states the schema
 * itself distinguishes from "has an owning ZIC".
 * =============================================================================
 */
export class CreateEmployeePoolDto {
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
  zicId?: string | null;

  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateEmployeePoolDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  zicId?: string | null;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
