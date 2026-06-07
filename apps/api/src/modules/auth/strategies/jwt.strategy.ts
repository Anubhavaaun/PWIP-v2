import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthenticatedUser, AuthService, JwtPayload } from '../auth.service';

/**
 * JwtStrategy
 * =============================================================================
 * Passport strategy responsible for **JWT Validation**.
 *
 * On every request to a route guarded by `JwtAuthGuard`:
 *  1. Passport extracts the bearer token from the `Authorization` header,
 *  2. verifies its signature and expiry against `JWT_SECRET`, and
 *  3. hands the decoded payload to `validate()` below.
 *
 * `validate()` re-resolves the user from the database (rather than trusting
 * the payload blindly) so that a deactivated/deleted account immediately
 * loses access, even with a still-unexpired token. Whatever it returns is
 * attached to `request.user` — consumed by `@CurrentUser()`.
 * =============================================================================
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly authService: AuthService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || 'pwip-dev-secret-change-me',
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    return this.authService.findById(payload.sub);
  }
}
