import { createContext, ReactNode, useCallback, useContext, useMemo } from 'react';

/**
 * AuditContext
 * =============================================================================
 * Frontend half of the Phase 0.5 Audit Foundation. Provides the **Audit
 * Context** named in the spec — a thin, shared *API-access* layer over the
 * two read endpoints `AuditController` exposes:
 *
 *   GET /api/audit/entity/:entityType/:entityId  — Entity timeline retrieval
 *   GET /api/audit/recent                        — Recent activity feed
 *
 * --- Why this context looks different from `AuthContext`/`PermissionContext`/
 *     `FeatureFlagContext` ---
 * Those three contexts all hold *session-derived state*: they resolve a
 * value once per session lifecycle (on bootstrap/login/logout) and cache it
 * for every consumer to read. `AuditContext` deliberately does **not** follow
 * that shape, because audit data is not a property of "who is logged in" —
 * it is a property of "which entity am I looking at right now," and that
 * varies per component, often several times per page (a project screen might
 * show the project's timeline *and* its current transfer's timeline side by
 * side). Caching one global "the audit data" would be incoherent — there is
 * no single answer to "the" timeline.
 *
 * So `AuditContext` instead exposes two plain `(args) => Promise<...>`
 * functions — `fetchEntityTimeline` and `fetchRecent` — and leaves *when* to
 * call them and *how* to hold the result entirely to the consumer. This is
 * exactly what `AuditTimeline` (see ./audit-timeline) does: it owns its own
 * `useState`/`useEffect` loading/error/data lifecycle, scoped to the specific
 * `(entityType, entityId)` pair its caller passes in.
 *
 * Why a context at all, then, rather than a bare exported function? Three
 * reasons, all consistent with the rest of this codebase's conventions:
 *   1. It gives every future consumer a single, mockable seam for tests
 *      (`<AuditContext.Provider value={...}>` in a test harness, exactly as
 *      `PermissionContext`/`FeatureFlagContext` are mocked today).
 *   2. It keeps the bearer-token attachment / base-URL / error-shape concerns
 *      in one place rather than scattered across every component that ever
 *      needs audit data — the same "thin fetch wrapper" convention
 *      `apiFetch` embodies in the sibling contexts.
 *   3. It leaves room to grow — e.g. an in-memory response cache keyed by
 *      `(entityType, entityId)` — without changing `AuditTimeline`'s call
 *      shape at all, exactly the kind of evolution `useFeatureFlag`/`useCan`
 *      were designed to absorb invisibly.
 * =============================================================================
 */

/** Mirrors the `AuditLog` Prisma model's shape as serialized over the wire (timestamps arrive as ISO strings, not `Date` instances). */
export interface AuditLogEntry {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorUserId: string | null;
  actorUsername: string | null;
  timestamp: string;
  metadataJson: unknown;
}

export interface AuditContextValue {
  /** Entity timeline retrieval — every recorded event for one specific entity, oldest first (mirrors `AuditService.getEntityTimeline`'s ordering). */
  fetchEntityTimeline: (entityType: string, entityId: string) => Promise<AuditLogEntry[]>;
  /** Recent activity — the platform-wide feed, newest first, optionally bounded (mirrors `AuditService.getRecentActivity`'s default-50/cap-200 contract). */
  fetchRecent: (limit?: number) => Promise<AuditLogEntry[]>;
}

const AuditContext = createContext<AuditContextValue | undefined>(undefined);

interface TimelineResponse {
  entries: AuditLogEntry[];
}

const STORAGE_KEY = 'pwip.auth.accessToken';

/**
 * Thin fetch wrapper attaching the bearer token and parsing JSON —
 * deliberately duplicated from `auth-context.tsx`/`feature-flag-context.tsx`'s
 * `apiFetch` rather than imported or extracted to a shared module. See
 * `FeatureFlagContext`'s header comment for the full rationale behind this
 * small, intentional duplication convention — it applies identically here.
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

export function AuditProvider({ children }: { children: ReactNode }) {
  const fetchEntityTimeline = useCallback(
    async (entityType: string, entityId: string): Promise<AuditLogEntry[]> => {
      const { entries } = await apiFetch<TimelineResponse>(
        `/audit/entity/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`,
      );
      return entries;
    },
    [],
  );

  const fetchRecent = useCallback(async (limit?: number): Promise<AuditLogEntry[]> => {
    const query = limit !== undefined ? `?limit=${encodeURIComponent(String(limit))}` : '';
    const { entries } = await apiFetch<TimelineResponse>(`/audit/recent${query}`);
    return entries;
  }, []);

  const value = useMemo<AuditContextValue>(
    () => ({ fetchEntityTimeline, fetchRecent }),
    [fetchEntityTimeline, fetchRecent],
  );

  return <AuditContext.Provider value={value}>{children}</AuditContext.Provider>;
}

/**
 * useAudit()
 * =============================================================================
 * The **Audit Context** consumption hook — returns the two API-access
 * functions described above. `AuditTimeline` (see ./audit-timeline) is the
 * reference consumer; any future component that needs on-demand audit data
 * (a "recent activity" widget on a dashboard, an admin "who changed this"
 * panel, etc.) should reach for this hook the same way.
 * =============================================================================
 */
export function useAudit(): AuditContextValue {
  const context = useContext(AuditContext);
  if (!context) {
    throw new Error('useAudit() must be used within an <AuditProvider>');
  }
  return context;
}
