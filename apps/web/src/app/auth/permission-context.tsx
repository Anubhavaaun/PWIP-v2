import { createContext, ReactNode, useContext, useMemo } from 'react';
import { useAuth } from './auth-context';

/**
 * PermissionContext
 * =============================================================================
 * The **Permission Context** named in the Phase 0.3 spec. Exposes the
 * current user's effective permission set (the same flat `resource.action`
 * codes the backend's `PermissionsGuard` enforces — both resolve through
 * `PermissionResolutionService`, so this context can never "see" something
 * the API would reject, or vice versa) for permission-based rendering.
 *
 * Deliberately derives from `AuthContext` rather than fetching independently:
 * `/api/auth/me` already returns `permissions` alongside `user` (see
 * `AuthenticatedUser` in `auth-context.tsx`), so a session bootstrap or login
 * hydrates both in one round trip. `PermissionProvider` simply re-shapes that
 * data into a fast lookup `Set` and a small query API — it must therefore be
 * mounted *inside* `<AuthProvider>`.
 * =============================================================================
 */

export interface PermissionContextValue {
  /** The raw set of effective permission codes — e.g. for debugging or admin UIs that list everything a role can do. */
  permissions: Set<string>;
  /** True if the current user holds every one of the given codes (vacuously true for an empty list). */
  hasAllPermissions: (codes: string[]) => boolean;
  /** True if the current user holds at least one of the given codes (false for an empty list — there is nothing to satisfy). */
  hasAnyPermission: (codes: string[]) => boolean;
  /** Convenience single-code check — equivalent to `hasAllPermissions([code])`. */
  hasPermission: (code: string) => boolean;
}

const PermissionContext = createContext<PermissionContextValue | undefined>(undefined);

export function PermissionProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();

  const value = useMemo<PermissionContextValue>(() => {
    const permissions = new Set(user?.permissions ?? []);

    return {
      permissions,
      hasAllPermissions: (codes) => codes.every((code) => permissions.has(code)),
      hasAnyPermission: (codes) => codes.length > 0 && codes.some((code) => permissions.has(code)),
      hasPermission: (code) => permissions.has(code),
    };
  }, [user]);

  return <PermissionContext.Provider value={value}>{children}</PermissionContext.Provider>;
}

/** Hook for consuming the permission set anywhere within `<PermissionProvider>`. Most call sites should prefer `usePermission`/`usePermissions` below for a more readable call shape. */
export function usePermissionContext(): PermissionContextValue {
  const context = useContext(PermissionContext);
  if (!context) {
    throw new Error('usePermissionContext() must be used within a <PermissionProvider>');
  }
  return context;
}

/**
 * usePermission(code)
 * =============================================================================
 * The **usePermission Hook** named in the Phase 0.3 spec — the primary,
 * single-permission entry point for components:
 *
 *   const canEditProject = usePermission('project.update');
 *   if (!canEditProject) return null;
 *
 * For multi-permission checks, use `usePermissions` (note the plural) below
 * — it shares the same underlying context and supports both 'all' and 'any'
 * semantics, mirroring `PermissionResolutionService.userHasPermissions` and
 * `@RequirePermissions(...)` on the backend so the two layers can never
 * disagree about how a multi-code requirement is evaluated.
 * =============================================================================
 */
export function usePermission(code: string): boolean {
  return usePermissionContext().hasPermission(code);
}

/**
 * usePermissions(codes, mode)
 * =============================================================================
 * Multi-permission counterpart to `usePermission` — mirrors
 * `PermissionResolutionService.userHasPermissions` / `@RequirePermissions`'s
 * `'all' | 'any'` semantics so frontend gating and backend enforcement stay
 * conceptually identical:
 *
 *   const canManageTransfers = usePermissions(['transfer.approve', 'transfer.reject']);       // all (default)
 *   const canSeeProjectsTab   = usePermissions(['project.read', 'project.update'], 'any');     // any
 * =============================================================================
 */
export function usePermissions(codes: string[], mode: 'all' | 'any' = 'all'): boolean {
  const { hasAllPermissions, hasAnyPermission } = usePermissionContext();
  return mode === 'any' ? hasAnyPermission(codes) : hasAllPermissions(codes);
}
