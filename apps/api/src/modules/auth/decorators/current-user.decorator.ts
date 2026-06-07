import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthenticatedUser } from '../auth.service';

/**
 * @CurrentUser()
 * =============================================================================
 * Param decorator that pulls the authenticated user off `request.user`
 * (placed there by `JwtStrategy.validate` via Passport) and injects it
 * directly into a controller method parameter — e.g.:
 *
 *   @Get('me')
 *   @UseGuards(JwtAuthGuard)
 *   me(@CurrentUser() user: AuthenticatedUser) { return user; }
 *
 * Only meaningful behind `JwtAuthGuard` (or another guard that populates
 * `request.user`); outside of one, `request.user` is `undefined`.
 * =============================================================================
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user as AuthenticatedUser;
  },
);
