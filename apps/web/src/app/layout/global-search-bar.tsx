import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { EmptyState, LoadingState } from '@pwip/command-components';
import './global-search-bar.css';

/**
 * GlobalSearchBar
 * =============================================================================
 * Phase 6.1 — platform-wide search in the header.
 *
 * Self-contained: owns its own `(open, loading, results, error)` state, its
 * own `apiFetch` call (deliberately duplicated per the codebase's
 * "duplication-over-shared-helper-module" convention — see
 * `organization-query-context.tsx`'s header), and its own Cmd/Ctrl+K focus
 * shortcut listener.
 *
 * Navigation targets (determined by what detail routes actually exist):
 *   Employee         → /organization/employee-utilization (no detail route)
 *   Project          → /organization/projects/:id/intelligence (detail route)
 *   Transfer Request → /transfer-intelligence/pipeline (no detail route)
 *   Employee Pool    → /organization/pool-capacity (no detail route)
 *   Milestone        → /organization/projects/:projectId/intelligence
 *                      (milestones are project-scoped; uses item.projectId)
 * =============================================================================
 */

const STORAGE_KEY = 'pwip.auth.accessToken';
const DEBOUNCE_MS = 300;

export type SearchEntityType = 'employee' | 'project' | 'transferRequest' | 'employeePool' | 'milestone';

export interface SearchResultItem {
  id: string;
  type: SearchEntityType;
  title: string;
  subtitle?: string;
  projectId?: string;
}

export interface GroupedSearchResults {
  employees: SearchResultItem[];
  projects: SearchResultItem[];
  transferRequests: SearchResultItem[];
  employeePools: SearchResultItem[];
  milestones: SearchResultItem[];
}

async function apiFetch<T>(path: string): Promise<T> {
  const token = localStorage.getItem(STORAGE_KEY);
  const headers = new Headers();
  headers.set('Content-Type', 'application/json');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(`/api${path}`, { headers });
  if (!response.ok) {
    throw new Error(`Search request failed with status ${response.status}`);
  }
  return (await response.json()) as T;
}

function hasResults(results: GroupedSearchResults): boolean {
  return (
    results.employees.length > 0 ||
    results.projects.length > 0 ||
    results.transferRequests.length > 0 ||
    results.employeePools.length > 0 ||
    results.milestones.length > 0
  );
}

function navigationPathFor(item: SearchResultItem): string {
  switch (item.type) {
    case 'employee':
      return '/organization/employee-utilization';
    case 'project':
      return `/organization/projects/${item.id}/intelligence`;
    case 'transferRequest':
      return '/transfer-intelligence/pipeline';
    case 'employeePool':
      return '/organization/pool-capacity';
    case 'milestone':
      return `/organization/projects/${item.projectId ?? ''}/intelligence`;
  }
}

const GROUP_LABELS: Record<keyof GroupedSearchResults, string> = {
  employees: 'Employees',
  projects: 'Projects',
  transferRequests: 'Transfers',
  employeePools: 'Pools',
  milestones: 'Milestones',
};

const GROUP_ORDER: (keyof GroupedSearchResults)[] = [
  'employees',
  'projects',
  'transferRequests',
  'employeePools',
  'milestones',
];

export function GlobalSearchBar() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<GroupedSearchResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cmd/Ctrl + K: focus the search input
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Click-outside + Escape: close the panel
  useEffect(() => {
    if (!isOpen) return undefined;

    function handlePointerDown(event: MouseEvent): void {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const doSearch = useCallback(async (term: string) => {
    if (term.trim() === '') {
      setResults(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const data = await apiFetch<GroupedSearchResults>(`/search?q=${encodeURIComponent(term)}`);
      setResults(data);
    } catch {
      setError('Search failed. Please try again.');
      setResults(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  function handleInputChange(event: React.ChangeEvent<HTMLInputElement>): void {
    const value = event.target.value;
    setQuery(value);
    setIsOpen(true);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void doSearch(value);
    }, DEBOUNCE_MS);
  }

  function handleInputFocus(): void {
    if (query.trim() !== '' || results !== null) {
      setIsOpen(true);
    }
  }

  function handleResultClick(item: SearchResultItem): void {
    setIsOpen(false);
    setQuery('');
    setResults(null);
    navigate(navigationPathFor(item));
  }

  const showPanel = isOpen && query.trim() !== '';
  const showEmpty = !isLoading && !error && results !== null && !hasResults(results);

  return (
    <div className="global-search" ref={panelRef} role="search">
      <div className="global-search__input-wrap">
        <span className="global-search__icon" aria-hidden="true">⌕</span>
        <input
          ref={inputRef}
          type="search"
          className="global-search__input"
          placeholder="Search…"
          aria-label="Global search"
          autoComplete="off"
          value={query}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
        />
        <kbd className="global-search__shortcut" aria-hidden="true">⌘K</kbd>
      </div>

      {showPanel && (
        <div className="global-search__panel" role="listbox" aria-label="Search results">
          {isLoading && <LoadingState label="Searching…" />}

          {error && (
            <p className="global-search__error" role="alert">{error}</p>
          )}

          {showEmpty && (
            <EmptyState
              title="No results"
              description={`Nothing matched "${query}". Try a different term.`}
            />
          )}

          {!isLoading && !error && results !== null && hasResults(results) &&
            GROUP_ORDER.map((groupKey) => {
              const items = results[groupKey];
              if (items.length === 0) return null;
              return (
                <div key={groupKey} className="global-search__group">
                  <p className="global-search__group-label">{GROUP_LABELS[groupKey]}</p>
                  <ul className="global-search__group-list" role="group" aria-label={GROUP_LABELS[groupKey]}>
                    {items.map((item) => (
                      <li key={`${item.type}-${item.id}`} role="option" aria-selected="false">
                        <button
                          type="button"
                          className="global-search__result"
                          onClick={() => handleResultClick(item)}
                        >
                          <span className="global-search__result-title">{item.title}</span>
                          {item.subtitle && (
                            <span className="global-search__result-subtitle">{item.subtitle}</span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          }
        </div>
      )}
    </div>
  );
}

export default GlobalSearchBar;
