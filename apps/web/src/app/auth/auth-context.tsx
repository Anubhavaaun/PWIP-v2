import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

/**
 * AuthContext
 * =============================================================================
 * Frontend half of the Phase 0.2 Authentication Foundation. Provides every
 * future module a single, shared source of truth for "who is logged in" via
 * the capabilities named in the spec:
 *
 *   - Login                  → `login(username, password)`
 *   - Logout                 → `logout()`
 *   - Session Bootstrap      → automatic on mount (see `bootstrap` effect)
 *   - Current User Resolution → `user` + `GET /api/auth/me`
 *
 * Token storage: the JWT is kept in `localStorage` under `STORAGE_KEY`. This
 * is a deliberate, simple choice for the foundation phase — it survives page
 * reloads (enabling Session Bootstrap) without requiring any backend session
 * infrastructure. Hardening the storage strategy (httpOnly cookies, refresh
 * tokens, etc.) is explicitly out of scope here per the "Do not implement
 * RBAC / Audit / Feature Flags yet" instruction — this is the minimum shape
 * that makes Login + Protected Routes + Current User work end to end.
 * =============================================================================
 */

const STORAGE_KEY = 'pwip.auth.accessToken';

/** Mirrors the backend's `AuthenticatedUser` shape (see `apps/api/.../auth.service.ts`). */
export interface AuthenticatedUser {
  id: string;
  username: string;
  email: string;
  isActive: boolean;
  roles: string[];
  /**
   * The user's effective permission codes (flat `resource.action` form —
   * e.g. `"project.read"`), resolved server-side by
   * `PermissionResolutionService` and carried on `/api/auth/me`. This is
   * what `PermissionProvider` (see ./permission-context) derives its lookup
   * set from — added in Phase 0.3 — Authorization & RBAC Foundation.
   */
  permissions: string[];
}

interface LoginResponse {
  accessToken: string;
  user: AuthenticatedUser;
}

export type AuthStatus = 'bootstrapping' | 'authenticated' | 'unauthenticated';

export interface AuthContextValue {
  /** The current user, or `null` when unauthenticated. */
  user: AuthenticatedUser | null;
  /**
   * Lifecycle status of the auth session:
   *  - 'bootstrapping'   → resolving any persisted token on first load
   *  - 'authenticated'   → a valid session is active
   *  - 'unauthenticated' → no session (or it was rejected/expired)
   */
  status: AuthStatus;
  /** True only while `status === 'bootstrapping'` — convenience for route guards / splash screens. */
  isLoading: boolean;
  /** True only while `status === 'authenticated'`. */
  isAuthenticated: boolean;
  /** Submits credentials to `POST /api/auth/login`; throws on failure (e.g. 401). */
  login: (username: string, password: string) => Promise<AuthenticatedUser>;
  /** Clears the persisted token and resets the session to unauthenticated. */
  logout: () => void;
  /** Re-resolves the current user from `GET /api/auth/me` (e.g. after external profile changes). */
  refreshCurrentUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function getStoredToken(): string | null {
  return localStorage.getItem(STORAGE_KEY);
}

function storeToken(token: string): void {
  localStorage.setItem(STORAGE_KEY, token);
}

function clearStoredToken(): void {
  localStorage.removeItem(STORAGE_KEY);
}

/** Thin fetch wrapper that attaches the bearer token (when present) and parses JSON. */
async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('bootstrapping');

  /** Current User Resolution — re-fetches `/auth/me` and syncs `user`/`status`. */
  const refreshCurrentUser = useCallback(async (): Promise<void> => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setStatus('unauthenticated');
      return;
    }

    try {
      const currentUser = await apiFetch<AuthenticatedUser>('/auth/me');
      setUser(currentUser);
      setStatus('authenticated');
    } catch {
      // Token missing/expired/rejected — drop it and fall back to unauthenticated.
      clearStoredToken();
      setUser(null);
      setStatus('unauthenticated');
    }
  }, []);

  /**
   * Session Bootstrap — on first mount, resolve any persisted token into a
   * live session by calling `GET /api/auth/me`.
   *
   * This is the textbook "fetch on mount" Effect (see
   * https://react.dev/learn/synchronizing-with-effects#fetching-data):
   * the state updates happen asynchronously, after the network round trip,
   * not synchronously during the render this Effect was scheduled from — so
   * the cascading-render concern the `set-state-in-effect` rule guards
   * against does not apply here. Disabling it for this one, well-understood
   * case is preferable to inlining the whole bootstrap routine and losing
   * the reusable `refreshCurrentUser` it shares with the rest of the context.
   */
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async bootstrap fetch; state updates occur after `await`, not synchronously during render (see comment above)
    void refreshCurrentUser();
  }, [refreshCurrentUser]);

  /** Login — exchanges credentials for a token, persists it, and hydrates `user`. */
  const login = useCallback(
    async (username: string, password: string): Promise<AuthenticatedUser> => {
      const { accessToken, user: loggedInUser } = await apiFetch<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });

      storeToken(accessToken);
      setUser(loggedInUser);
      setStatus('authenticated');
      return loggedInUser;
    },
    [],
  );

  /** Logout — clears the persisted token and resets the session client-side. */
  const logout = useCallback((): void => {
    clearStoredToken();
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isLoading: status === 'bootstrapping',
      isAuthenticated: status === 'authenticated',
      login,
      logout,
      refreshCurrentUser,
    }),
    [user, status, login, logout, refreshCurrentUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Hook for consuming the auth session anywhere within `<AuthProvider>`. */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth() must be used within an <AuthProvider>');
  }
  return context;
}
