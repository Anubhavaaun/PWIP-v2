import { ChangeEvent, ReactNode, useMemo, useState } from 'react';
import { EmptyState } from '../empty-state/empty-state';
import './data-table.css';

export type SortDirection = 'asc' | 'desc';

export interface DataTableColumn<TRow> {
  /** Stable identity for the column — used as the React key and as the sort-state identifier. Need not match any field name on `TRow` (a column can render a computed value spanning several fields). */
  key: string;
  /** Column header text. */
  header: string;
  /** Renders one row's cell content for this column — receives the whole row, so a column can combine/format/compose multiple fields freely (e.g. a `StatusBadge` derived from a boolean flag). */
  render: (row: TRow) => ReactNode;
  /**
   * Returns a directly-comparable value (`string | number`) for sort purposes.
   * Omit for columns that shouldn't be sortable (e.g. an "Actions" column, or
   * one whose rendered content isn't a meaningful sort key on its own).
   * Kept deliberately separate from `render` — the sort key for "Overallocated"
   * is the boolean/number behind the badge, not the badge's rendered markup.
   */
  sortAccessor?: (row: TRow) => string | number;
  /** Text alignment for both header and cells — numeric/percentage columns read better right-aligned. Defaults to `'left'`. */
  align?: 'left' | 'right' | 'center';
}

export interface DataTableProps<TRow> {
  /** Column definitions, left to right. */
  columns: DataTableColumn<TRow>[];
  /** The full (unsorted, unfiltered) row set — sorting/filtering happen entirely client-side over this array. */
  rows: TRow[];
  /** Stable per-row identity for React's reconciliation — e.g. `(row) => row.poolId`. */
  getRowKey: (row: TRow) => string;
  /**
   * Enables the built-in free-text filter when provided — returns the
   * searchable text for one row (e.g. `(row) => \`${row.poolCode} ${row.poolName}\``,
   * letting one filter box match on either field). Omit to render the table
   * without a filter input at all (some datasets are small enough that
   * filtering adds more chrome than value).
   */
  filterAccessor?: (row: TRow) => string;
  /** Placeholder for the filter input — only rendered when `filterAccessor` is provided. */
  filterPlaceholder?: string;
  /** `key` of the column to sort by initially. Omit to render rows in their given order until the user picks a column. */
  initialSortKey?: string;
  initialSortDirection?: SortDirection;
  /** Rendered (via `<EmptyState>`) when the row set — after filtering — is empty. Distinguishes "nothing matches your filter" from "this dataset is genuinely empty" by checking whether a filter is active. */
  emptyTitle?: string;
  emptyDescription?: string;
  /** Accessible label for the table — e.g. "Pool capacity by employee pool". */
  caption: string;
}

/**
 * <DataTable>
 * =============================================================================
 * The shared **sortable, filterable table** primitive — the one explicitly
 * named in the Phase 1.4 spec for the Pool Capacity page ("Table with sorting
 * and filtering") and reused, in the same generic form, for Project Staffing
 * and Employee Utilization (whose specs list the same metric-table shape
 * without repeating the word, but obviously want the same UX).
 *
 * Deliberately generic over `TRow` rather than five near-identical bespoke
 * tables: every one of these pages is "an array of records from one
 * Organization Query endpoint, rendered as columns with sort/filter" — the
 * *only* thing that differs is which fields and how they're formatted, which
 * is exactly what `columns`/`getRowKey`/`filterAccessor` parameterize. This
 * is the same "shape the generic, vary the specific" instinct the Phase 1.3
 * service layer applied to its `compute*` methods.
 *
 * Sorting and filtering are entirely client-side, over the full row array the
 * caller passes in — appropriate for read-optimized aggregation endpoints
 * that already return their full (small, pre-aggregated) result set in one
 * response (see `OrganizationQueryService`'s header: these are *shaping*
 * queries, not paginated raw-row dumps). No server round trip needed for
 * either operation.
 * =============================================================================
 */
export function DataTable<TRow>({
  columns,
  rows,
  getRowKey,
  filterAccessor,
  filterPlaceholder = 'Filter…',
  initialSortKey,
  initialSortDirection = 'asc',
  emptyTitle = 'No results',
  emptyDescription,
  caption,
}: DataTableProps<TRow>) {
  const [filterText, setFilterText] = useState('');
  const [sortKey, setSortKey] = useState<string | undefined>(initialSortKey);
  const [sortDirection, setSortDirection] = useState<SortDirection>(initialSortDirection);

  const filteredRows = useMemo(() => {
    if (!filterAccessor || filterText.trim() === '') {
      return rows;
    }
    const needle = filterText.trim().toLowerCase();
    return rows.filter((row) => filterAccessor(row).toLowerCase().includes(needle));
  }, [rows, filterAccessor, filterText]);

  const sortedRows = useMemo(() => {
    const column = columns.find((candidate) => candidate.key === sortKey);
    if (!column?.sortAccessor) {
      return filteredRows;
    }
    const accessor = column.sortAccessor;
    const direction = sortDirection === 'asc' ? 1 : -1;

    return [...filteredRows].sort((a, b) => {
      const left = accessor(a);
      const right = accessor(b);
      if (left === right) return 0;
      return left < right ? -direction : direction;
    });
  }, [filteredRows, columns, sortKey, sortDirection]);

  function toggleSort(column: DataTableColumn<TRow>): void {
    if (!column.sortAccessor) return;

    if (sortKey !== column.key) {
      setSortKey(column.key);
      setSortDirection('asc');
    } else {
      setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'));
    }
  }

  const isFiltered = Boolean(filterAccessor) && filterText.trim() !== '';

  return (
    <div className="command-data-table">
      {filterAccessor && (
        <div className="command-data-table__toolbar">
          <input
            type="search"
            className="command-data-table__filter"
            placeholder={filterPlaceholder}
            value={filterText}
            // Typed against a minimal `{ value: string }` structural target — not `HTMLInputElement` —
            // because this lib's `tsconfig` (`lib: ["es2022"]`, no `"dom"`) makes the declaration-emit
            // pass resolve `HTMLInputElement` to a shape lacking `value`, even though the runtime type
            // is correct (`EventTarget & HTMLInputElement` is what React actually hands us). The
            // structural type sidesteps that lib gap entirely while staying perfectly assignable from
            // the real `ChangeEvent<HTMLInputElement>` the `<input>` produces.
            onChange={(event: ChangeEvent<{ value: string }>) => setFilterText(event.target.value)}
            aria-label={`${filterPlaceholder} ${caption}`}
          />
          {isFiltered && (
            <span className="command-data-table__count">
              {sortedRows.length} of {rows.length}
            </span>
          )}
        </div>
      )}

      {sortedRows.length === 0 ? (
        <EmptyState
          title={isFiltered ? 'No results match your filter' : emptyTitle}
          description={isFiltered ? `No rows match "${filterText.trim()}".` : emptyDescription}
        />
      ) : (
        <div className="command-data-table__scroll">
          <table className="command-data-table__table">
            <caption className="command-data-table__caption">{caption}</caption>
            <thead>
              <tr>
                {columns.map((column) => {
                  const sortable = Boolean(column.sortAccessor);
                  const active = sortKey === column.key;
                  const ariaSort = active ? (sortDirection === 'asc' ? 'ascending' : 'descending') : sortable ? 'none' : undefined;

                  return (
                    <th
                      key={column.key}
                      scope="col"
                      className={`command-data-table__header command-data-table__header--${column.align ?? 'left'}`}
                      aria-sort={ariaSort}
                    >
                      {sortable ? (
                        <button
                          type="button"
                          className="command-data-table__sort-button"
                          onClick={() => toggleSort(column)}
                        >
                          {column.header}
                          <span className="command-data-table__sort-indicator" aria-hidden="true">
                            {active ? (sortDirection === 'asc' ? '▲' : '▼') : '↕'}
                          </span>
                        </button>
                      ) : (
                        column.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row) => (
                <tr key={getRowKey(row)}>
                  {columns.map((column) => (
                    <td key={column.key} className={`command-data-table__cell command-data-table__cell--${column.align ?? 'left'}`}>
                      {column.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default DataTable;
