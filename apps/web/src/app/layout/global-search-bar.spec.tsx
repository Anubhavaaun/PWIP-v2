import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlobalSearchBar } from './global-search-bar';
import type { GroupedSearchResults } from './global-search-bar';

/**
 * GlobalSearchBar — rendering and behaviour tests
 * =============================================================================
 * Fake timers + `vi.runAllTimersAsync()` inside `act` is the vitest-standard
 * pattern for debounced async operations: it advances the fake clock AND
 * drains all resulting promise microtasks in one call, keeping the test
 * synchronous and free of real-time delays. (`waitFor` + `advanceTimersByTime`
 * does NOT work here because `waitFor` uses `setTimeout` internally for
 * retries — those retries get stuck behind fake timers.)
 * =============================================================================
 */

const EMPTY_RESULTS: GroupedSearchResults = {
  employees: [],
  projects: [],
  transferRequests: [],
  employeePools: [],
  milestones: [],
};

const MOCK_RESULTS: GroupedSearchResults = {
  employees: [{ id: 'emp-1', type: 'employee', title: 'Asha Verma', subtitle: 'EMP-1001' }],
  projects: [{ id: 'proj-1', type: 'project', title: 'Atlas', subtitle: 'PROJ-001' }],
  transferRequests: [],
  employeePools: [],
  milestones: [],
};

function mockFetch(data: unknown, ok = true) {
  return vi.fn().mockResolvedValue({
    ok,
    status: ok ? 200 : 500,
    json: () => Promise.resolve(data),
  });
}

function renderBar() {
  return render(
    <MemoryRouter>
      <GlobalSearchBar />
    </MemoryRouter>,
  );
}

describe('GlobalSearchBar', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('renders the search input', () => {
    vi.stubGlobal('fetch', mockFetch(EMPTY_RESULTS));
    renderBar();
    expect(screen.getByRole('searchbox', { name: /global search/i })).toBeTruthy();
  });

  it('shows the keyboard shortcut hint', () => {
    vi.stubGlobal('fetch', mockFetch(EMPTY_RESULTS));
    renderBar();
    expect(screen.getByText('⌘K')).toBeTruthy();
  });

  it('does not show the results panel when input is empty', () => {
    vi.stubGlobal('fetch', mockFetch(EMPTY_RESULTS));
    renderBar();
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('shows grouped results after typing and debounce fires', async () => {
    vi.stubGlobal('fetch', mockFetch(MOCK_RESULTS));
    renderBar();

    const input = screen.getByRole('searchbox', { name: /global search/i });
    fireEvent.change(input, { target: { value: 'asha' } });

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(screen.getByText('Asha Verma')).toBeTruthy();
    expect(screen.getByText('Atlas')).toBeTruthy();
  });

  it('shows group labels for populated groups', async () => {
    vi.stubGlobal('fetch', mockFetch(MOCK_RESULTS));
    renderBar();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'a' } });

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(screen.getByText('Employees')).toBeTruthy();
    expect(screen.getByText('Projects')).toBeTruthy();
  });

  it('shows empty state when search returns no results', async () => {
    vi.stubGlobal('fetch', mockFetch(EMPTY_RESULTS));
    renderBar();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'xyznoexist' } });

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(screen.getByText('No results')).toBeTruthy();
  });

  it('shows error message when fetch fails', async () => {
    vi.stubGlobal('fetch', mockFetch({}, false));
    renderBar();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'atlas' } });

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(screen.getByRole('alert')).toBeTruthy();
  });
});
