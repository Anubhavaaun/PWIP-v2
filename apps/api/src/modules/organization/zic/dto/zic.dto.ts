import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * CreateZicDto / UpdateZicDto
 * =============================================================================
 * Request payloads for `POST /organization/zics` and `PATCH /organization/zics/:id`.
 *
 * `sbgId` is the foreign key tying a ZIC to its parent SBG (`SBG ──< ZIC`).
 * It is required on create (a ZIC cannot exist without a parent) and present
 * — optionally — on update, since re-parenting a ZIC to a different SBG is a
 * legitimate organizational restructuring operation (unlike `code`, which is
 * the natural key and stays immutable per the `SbgDto` precedent this file
 * follows). `ZicService` validates the referenced SBG exists before either
 * write goes through.
 * =============================================================================
 */
export class CreateZicDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name!: string;

  @IsString()
  sbgId!: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateZicDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  sbgId?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
