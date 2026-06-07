import { IsNumber, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

/**
 * CreateProjectFinancialDto / UpdateProjectFinancialDto
 * =============================================================================
 * Request payloads for `POST /organization/project-financials` and
 * `PATCH /organization/project-financials/:id`.
 *
 * `budgetedCost`/`actualCost`/`contractValue` carry `@Min(0)` — the DTO-layer
 * half of the three hand-authored `CHECK` constraints on `project_financials`
 * (see that migration's header); `ProjectFinancialService` re-asserts the
 * same bound server-side (the "three layers, three distinct failure-shape
 * guarantees" posture `ProjectService`'s header documents for `projectValue`).
 * All three are typed `number` here even though the columns are
 * `Decimal(18,2)` — `class-validator` works in plain JS numbers at the DTO
 * boundary; the service converts to `Prisma.Decimal` before persisting,
 * mirroring `CreateProjectDto.projectValue` exactly. Deliberately no `@Max`
 * — unlike `allocationPercent` (a true 0-100 percentage), a cost/value figure
 * has a non-negative floor but no schema- or DTO-level ceiling.
 *
 * `currency` carries `@MinLength(3) @MaxLength(8)` — a generous bound for
 * ISO-4217-shaped codes (`INR`, `USD`, ...) without hard-coding a closed set
 * at the DTO layer; `ProjectFinancialService.SUPPORTED_CURRENCIES` is where
 * the actual allow-list lives (the schema header's "currency-list validation
 * is a service-layer concern, not a schema-level one" design note).
 *
 * `projectId` is present on create only — re-parenting a 1:1 financial record
 * to a different project via update is intentionally NOT supported, mirroring
 * `UpdateAllocationDto`'s "changing the parent is a different fact, not an
 * edit of this one" posture exactly.
 * =============================================================================
 */
export class CreateProjectFinancialDto {
  @IsString()
  projectId!: string;

  @IsNumber()
  @Min(0)
  budgetedCost!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  actualCost?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  contractValue?: number;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(8)
  currency?: string;

  @IsOptional()
  @IsString()
  varianceNotes?: string;
}

export class UpdateProjectFinancialDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  budgetedCost?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  actualCost?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  contractValue?: number;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(8)
  currency?: string;

  @IsOptional()
  @IsString()
  varianceNotes?: string;
}
