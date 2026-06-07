import { applyDecorators, SetMetadata } from '@nestjs/common';

/**
 * Reflector metadata keys used by `PermissionsGuard`. Exported so the guard
 * and decorator stay in lockstep without magic strings duplicated between them.
 */
export const PERMISSIONS_METADATA_KEY = 'pwip:required-permissions';
export const PERMISSIONS_MODE_METADATA_KEY = 'pwip:required-permissions-mode';

export type PermissionRequirementMode = 'all' | 'any';

/**
 * @RequirePermissions(...codes)
 * =============================================================================
 * The **Permission Decorator** named in the Phase 0.3 spec. Declares the
 * flat permission code(s) (the hybrid model's runtime-enforcement
 * representation — see `PermissionService.buildPermissionCode`) a route
 * requires, for `PermissionsGuard` to enforce:
 *
 *   @Get()
 *   @UseGuards(JwtAuthGuard, PermissionsGuard)
 *   @RequirePermissions('project.read')
 *   findAll() { ... }
 *
 * Multiple codes default to **all-of** semantics — the caller must hold
 * every listed permission. Pass `{ mode: 'any' }` for **any-of** semantics
 * (at least one of the listed permissions suffices):
 *
 *   @RequirePermissions(['project.read', 'project.export'], { mode: 'any' })
 *
 * Routes with no `@RequirePermissions(...)` are left untouched by
 * `PermissionsGuard` — it only activates where this decorator is present,
 * so `JwtAuthGuard` alone continues to be sufficient for routes that only
 * need "is logged in," not "is allowed to."
 * =============================================================================
 */
export function RequirePermissions(
  codes: string | string[],
  options?: { mode?: PermissionRequirementMode },
) {
  const codeList = Array.isArray(codes) ? codes : [codes];
  const mode: PermissionRequirementMode = options?.mode ?? 'all';

  return applyDecorators(
    SetMetadata(PERMISSIONS_METADATA_KEY, codeList),
    SetMetadata(PERMISSIONS_MODE_METADATA_KEY, mode),
  );
}
