import { useEffect, useState } from 'react';

export interface QueryResourceState<T> {
  data: T | null;
  isLoading: boolean;
  error: string | null;
}

/**
 * useQueryResource
 * =============================================================================
 * The shared **fetch-on-mount, own-your-own-lifecycle** hook behind every one
 * of the five Organization Query pages — `OrganizationTreePage`,
 * `PoolCapacityPage`, `ProjectStaffingPage`, `EmployeeUtilizationPage`, and
 * `UtilizationSummaryPage`.
 *
 * It is a direct extraction of the `(loading, error, data)` triplet +
 * cancellation-flag Effect that `AuditTimeline` establishes as this
 * codebase's convention for "a component owns its own async lifecycle"
 * (see its header comment) — *not* a departure from it. The five pages this
 * backs are, structurally, the exact same component five times over ("call
 * one Organization Query endpoint, render loading/empty/error/data"); lifting
 * *only* the truly-identical wiring into one nine-line hook is the same
 * "shape the generic, vary the specific" instinct the Phase 1.3 service layer
 * and `<DataTable>` both apply — while every page still independently decides
 * what loading/empty/error/success actually *render* as, which is where their
 * real differences live.
 *
 * `DashboardHome`, by contrast, keeps its three fetches inline: it renders
 * three differently-shaped sections side by side from one component, where
 * extracting "just the fetch" would separate the loading state from the
 * section it belongs to. Different shape, different call — same underlying
 * convention either way.
 *
 * Re-runs whenever `load` changes — pass a `useCallback`'d function (every
 * `fetchX` exposed by `useOrganizationQuery()` already is one) so this only
 * fires on genuine identity changes, not every render.
 * =============================================================================
 */
export function useQueryResource<T>(load: () => Promise<T>, errorMessage: string): QueryResourceState<T> {
  const [data, setData] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function run(): Promise<void> {
      setIsLoading(true);
      setError(null);

      try {
        const result = await load();
        if (!cancelled) {
          setData(result);
        }
      } catch {
        if (!cancelled) {
          setError(errorMessage);
          setData(null);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch-on-mount; state updates occur after `await`, mirroring AuditTimeline's documented Effect shape
    void run();

    return () => {
      cancelled = true;
    };
  }, [load, errorMessage]);

  return { data, isLoading, error };
}
