import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * JwtAuthGuard
 * =============================================================================
 * The **Auth Guard** required by the Phase 0.2 spec.
 *
 * A thin wrapper around Passport's generic `AuthGuard('jwt')` that wires it
 * to `JwtStrategy` (registered under the `'jwt'` key by `PassportStrategy`'s
 * default behaviour). Apply with `@UseGuards(JwtAuthGuard)` to protect any
 * controller or route handler — e.g. `GET /api/auth/me`.
 *
 * Kept as its own class (rather than using `AuthGuard('jwt')` inline at every
 * call site) so that cross-cutting behaviour — custom error messages, public-
 * route bypass via a `@Public()` decorator, etc. — can be added in one place
 * in a later phase without touching every guarded route.
 * =============================================================================
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
