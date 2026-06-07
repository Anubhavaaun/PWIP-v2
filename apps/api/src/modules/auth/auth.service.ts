import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { PermissionResolutionService } from './permissions/permission-resolution.service';

/**
 * The shape of the data embedded in every signed JWT issued by PWIP.
 * `sub` follows the JWT convention for "subject" (the user's id).
 */
export interface JwtPayload {
  sub: string;
  username: string;
}

/**
 * The authenticated user's public shape — returned by the login and
 * "current user" endpoints, and attached to `request.user` by the JWT
 * strategy. Never includes `passwordHash`.
 */
export interface AuthenticatedUser {
  id: string;
  username: string;
  email: string;
  isActive: boolean;
  roles: string[];
  /**
   * The user's effective permission codes (union across all held roles —
   * see `PermissionResolutionService`), in the hybrid model's flat
   * `resource.action` form. Carried on `/auth/me` (and therefore on
   * `request.user`) specifically so the frontend can drive permission-based
   * rendering from the same payload that bootstraps the session — no second
   * round trip, and no risk of drifting from what `PermissionsGuard` enforces
   * server-side, since both resolve through the same service.
   */
  permissions: string[];
}

/**
 * AuthService
 * =============================================================================
 * Capabilities (per Phase 0.2 spec, extended in Phase 0.3):
 *  - Password Hashing  → `hashPassword` (used by the seed script; bcrypt)
 *  - Login             → `validateUser` + `login`
 *  - JWT Generation    → `login` (signs a JwtPayload via @nestjs/jwt)
 *  - Current User      → `toAuthenticatedUser` / `findById`, now enriched
 *                        with the user's effective permission set via
 *                        `PermissionResolutionService` (Phase 0.3)
 *
 * JWT *validation* lives in `JwtStrategy` (Passport delegates verification
 * to it on every guarded request) — this service only ever *generates*
 * tokens, keeping a clean separation between issuing and verifying.
 * =============================================================================
 */
@Injectable()
export class AuthService {
  private static readonly SALT_ROUNDS = 10;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly permissionResolution: PermissionResolutionService,
  ) {}

  /** Hashes a plaintext password with bcrypt. Used by login-credential setup (e.g. the seed script). */
  async hashPassword(plainTextPassword: string): Promise<string> {
    return bcrypt.hash(plainTextPassword, AuthService.SALT_ROUNDS);
  }

  /** Compares a plaintext password against a stored bcrypt digest. */
  private async comparePasswords(
    plainTextPassword: string,
    passwordHash: string,
  ): Promise<boolean> {
    return bcrypt.compare(plainTextPassword, passwordHash);
  }

  /**
   * Verifies a username/password credential pair.
   * Returns the public user shape on success, or `null` on any failure
   * (unknown username, inactive account, or wrong password) — the caller
   * is responsible for turning that into a generic 401 so as not to leak
   * which part of the credential was wrong.
   */
  async validateUser(
    username: string,
    plainTextPassword: string,
  ): Promise<AuthenticatedUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { username },
      include: { roles: { include: { role: true } } },
    });

    if (!user || !user.isActive) {
      return null;
    }

    const passwordMatches = await this.comparePasswords(
      plainTextPassword,
      user.passwordHash,
    );

    if (!passwordMatches) {
      return null;
    }

    return await this.toAuthenticatedUser(user);
  }


  /**
   * Issues a signed JWT for an already-validated user.
   * Returns both the token and the public user shape, matching the
   * conventional `{ accessToken, user }` login response payload.
   */
  async login(
    user: AuthenticatedUser,
  ): Promise<{ accessToken: string; user: AuthenticatedUser }> {
    const payload: JwtPayload = { sub: user.id, username: user.username };

    return {
      accessToken: await this.jwtService.signAsync(payload),
      user,
    };
  }

  /**
   * Resolves the current user from a JWT payload's `sub` (user id).
   * Used by `JwtStrategy.validate` and the `/auth/me` endpoint. Throws
   * `UnauthorizedException` if the user no longer exists or has been
   * deactivated since the token was issued — a revoked/disabled account
   * cannot keep using a previously-issued token.
   */
  async findById(userId: string): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: { include: { role: true } } },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User account is inactive or no longer exists');
    }

    return await this.toAuthenticatedUser(user);
  }

  /**
   * Maps a Prisma `User` (with its role relations loaded) to the public,
   * password-free shape — and, per Phase 0.3, resolves and attaches the
   * user's effective permission set via `PermissionResolutionService` (the
   * single source of truth shared with `PermissionsGuard`, so the shape
   * returned here can never disagree with what the backend enforces).
   */
  private async toAuthenticatedUser(user: {
    id: string;
    username: string;
    email: string;
    isActive: boolean;
    roles: { role: { code: string } }[];
  }): Promise<AuthenticatedUser> {
    const permissions = await this.permissionResolution.resolvePermissionCodeListForUser(user.id);

    return {
      id: user.id,
      username: user.username,
      email: user.email,
      isActive: user.isActive,
      roles: user.roles.map((userRole) => userRole.role.code),
      permissions,
    };
  }
}
