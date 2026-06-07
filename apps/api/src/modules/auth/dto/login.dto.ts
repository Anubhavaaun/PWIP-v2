import { IsString, MinLength } from 'class-validator';

/**
 * LoginDto
 * =============================================================================
 * Request payload for `POST /api/auth/login`.
 *
 * Authenticates by `username` (not email) — keeps the credential surface
 * small and predictable for the foundation phase. Email-based login can be
 * layered on later without a breaking change to this DTO's shape.
 * =============================================================================
 */
export class LoginDto {
  @IsString()
  @MinLength(1)
  username!: string;

  @IsString()
  @MinLength(1)
  password!: string;
}
