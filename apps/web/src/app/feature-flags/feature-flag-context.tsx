import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useAuth } from '../auth/auth-context';

/**
 * FeatureFlagContext
 * =============================================================================
 * Frontend half of the Phase 0.4 Feature Flag Foundation. Provides every
 * future module a single, shared source of truth for "is this capability
 * released to me right now" via the capabilities named in the spec:
 *
 *   - FeatureFlagProvider → fetches the resolved `code → enabled` map from
 *                           `GET /api/feature-flags/me` and keeps it in sync
 *                           with the authenticated session
 *   - useFeatureFlag      → single-flag lookup hook (see below)
 *   - FeatureGate         → declarative conditional rendering (see ./feature-gate)
 *
 * Deliberately fetches *independently* of `AuthContext` — unlike
 * `PermissionContext` (Phase 0.3), which derives its data from the
 * `/auth/me` payload `AuthContext` already resolves. Feature-flag evaluation
 * is a release-management concern, not an identity concern (see the matching
 * note on `FeatureFlagsModule`/`FeatureFlagsController` on the backend), so
 * coupling it to `AuthContext`'s payload would blur that boundary on both
 * sides of the wire. Instead, this provider watches `useAuth()` for
 * authentication-state *transitions* (so it knows *when* to (re)fetch — on
 * login, on logout, on session bootstrap) without depending on what
 * `AuthContext` carries.
 *
 * Resolution happens entirely server-side, via the same
 * `FeatureFlagResolutionService` the backend's `FeatureFlagGuard` enforces
 * through — guaranteeing `<FeatureGate>` can never show something the API
 * would reject, or hide something the API would allow (the same guarantee
 * `<Can>`/`PermissionResolutionService` give the permission model).
 *
 * Scoping note: flag resolution requires a known caller (`resolveForUser`
 * needs a `userId` — see the backend service), so unauthenticated sessions
 * simply resolve to "nothing enabled" (`flags = {}`). Anonymous/global-only
 * evaluation for logged-out routes is a real future need (e.g. gating a
 * public sign-up flow) but is explicitly out of scope for this foundation —
 * it could be added later by extending `/feature-flags/me` to tolerate an
 * absent token without any breaking change here.
 * =============================================================================
 */

export interface FeatureFlagContextValue {
  /** The resolved `code → enabled` map for the current session — empty (nothing enabled) while unauthenticated or loading. */
  flags: Record<string, boolean>;
  /** True while the initial resolution for the current session is in flight. */
  isLoading: boolean;
  /** True if the named flag is resolved as enabled for the current user — false for unknown codes (fail-safe default, mirrors the backend's 'unknown' resolution reason). */
  isEnabled: (code: string) => boolean;
  /** Re-fetches the resolved flag map — e.g. after an Administration change you want to see reflected without a full reload. */
  refresh: () => Promise<void>;
}

const FeatureFlagContext = createContext<FeatureFlagContextValue | undefined>(undefined);

interface ResolvedFlagsResponse {
  flags: Record<string, boolean>;
}

const STORAGE_KEY = 'pwip.auth.accessToken';

/**
 * Thin fetch wrapper attaching the bearer token and parsing JSON —
 * deliberately duplicated from `auth-context.tsx`'s `apiFetch` rather than
 * imported. This mirrors the same small, intentional duplication convention
 * established for `buildPermissionCode`/`hashPassword` in `prisma/seed.ts`
 * (see its header comment): a couple of lines kept independent here are
 * cheaper to maintain than a shared cross-context helper module would be to
 * design well, and the two contexts are allowed to evolve their fetch
 * behaviour independently (e.g. if `FeatureFlagProvider` ever needs
 * different retry/caching semantics than `AuthProvider`).
 */
async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem(STORAGE_KEY);
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`/api${path}`, { ...init, headers });

  if (!response.ok) {
    throw new Error(`Request to ${path} failed with status ${response.status}`);
  }

  return (await response.json()) as T;
}

export function FeatureFlagProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, status } = useAuth();
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);

  /** Resolves the current session's flag map from `/feature-flags/me`, or clears it for an unauthenticated session. */
  const refresh = useCallback(async (): Promise<void> => {
    if (!isAuthenticated) {
      setFlags({});
      setIsLoading(false);
      return;
    }

    try {
      const { flags: resolved } = await apiFetch<ResolvedFlagsResponse>('/feature-flags/me');
      setFlags(resolved);
    } catch {
      // Resolution failed (token rejected mid-flight, network error, ...) —
      // fail safe to "nothing enabled" rather than surfacing a half-resolved
      // or stale map. `AuthProvider` is the authority on session validity;
      // this provider simply mirrors whatever it decides next.
      setFlags({});
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  /**
   * Re-resolve whenever the auth *status* changes — covers session
   * bootstrap, login, and logout in one effect, exactly the transitions that
   * can change "who the resolved flags belong to." This is the same
   * "fetch on mount / on dependency change" Effect shape `AuthProvider`
   * documents at length (see its header comment) — the state updates here
   * likewise happen asynchronously, after the network round trip, so the
   * `set-state-in-effect` cascading-render concern does not apply.
   */
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async resolution fetch; state updates occur after `await`, not synchronously during render (see comment above and AuthProvider's matching note)
    void refresh();
  }, [status, refresh]);

  const value = useMemo<FeatureFlagContextValue>(
    () => ({
      flags,
      isLoading,
      isEnabled: (code: string) => flags[code] === true,
      refresh,
    }),
    [flags, isLoading, refresh],
  );

  return <FeatureFlagContext.Provider value={value}>{children}</FeatureFlagContext.Provider>;
}

/** Hook for consuming the resolved flag map anywhere within `<FeatureFlagProvider>`. Most call sites should prefer `useFeatureFlag` below for a more readable call shape. */
export function useFeatureFlagContext(): FeatureFlagContextValue {
  const context = useContext(FeatureFlagContext);
  if (!context) {
    throw new Error('useFeatureFlagContext() must be used within a <FeatureFlagProvider>');
  }
  return context;
}

/**
 * useFeatureFlag(code)
 * =============================================================================
 * The **useFeatureFlag Hook** named in the Phase 0.4 spec — the primary entry
 * point for components that need to branch on a feature's release state:
 *
 *   const employeeIntelligenceReleased = useFeatureFlag('employee-intelligence');
 *   if (!employeeIntelligenceReleased) return null;
 *
 * For declarative conditional rendering, prefer `<FeatureGate>`
 * (see ./feature-gate) — it wraps this same lookup in a component shape that
 * mirrors `<Can>` (Phase 0.3), so the two gating primitives read the same way
 * at every call site across the app.
 * =============================================================================
 */
export function useFeatureFlag(code: string): boolean {
  return useFeatureFlagContext().isEnabled(code);
}
