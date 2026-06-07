import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthenticatedUser, AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

/**
 * AuthController
 * =============================================================================
 * Exposes the two endpoints required by the Phase 0.2 spec, mounted under
 * the global `api` prefix (configured in `main.ts`):
 *
 *   POST /api/auth/login   — Login Endpoint   (public)
 *   GET  /api/auth/me      — Current User Endpoint (JWT-protected)
 * =============================================================================
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Login Endpoint.
   * Validates the username/password credential pair and, on success, issues
   * a signed JWT alongside the public user shape. Responds with a generic
   * 401 on any failure — unknown username, wrong password, or inactive
   * account are deliberately indistinguishable to the caller.
   */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() loginDto: LoginDto,
  ): Promise<{ accessToken: string; user: AuthenticatedUser }> {
    const user = await this.authService.validateUser(
      loginDto.username,
      loginDto.password,
    );

    if (!user) {
      throw new UnauthorizedException('Invalid username or password');
    }

    return this.authService.login(user);
  }

  /**
   * Current User Endpoint.
   * Returns the authenticated caller's public profile, resolved fresh from
   * the database on every call (see `JwtStrategy.validate` /
   * `AuthService.findById`) — never served from stale token-payload data.
   */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }
}
