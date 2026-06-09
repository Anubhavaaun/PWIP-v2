import { useMemo } from 'react';
import { DataTable, DataTableColumn, ErrorState, LoadingState, StatusBadge, toneForOverallocated } from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { EmployeeAllocationSummary, useOrganizationQuery } from '../organization-query/organization-query-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './organization-page.css';

/**
 * EmployeeUtilizationPage — `/organization/employee-utilization`
 * =============================================================================
 * Renders `GET /organization-query/employee-allocation` (Phase 1.3 Query 4)
 * as the table the spec names: "Employee, Pool, Utilization %, Project
 * Count, Overallocation Flag".
 *
 * The "Overallocation Flag" is the one column in this whole phase that
 * exists *purely* to be a `<StatusBadge>` — `toneForOverallocated` was built
 * (see `status-badge.tsx`'s header) specifically so this exact cell could
 * read `tone={toneForOverallocated(row.overallocated)}` and never need to
 * know what colour "danger" resolves to. Sorting on it uses the underlying
 * boolean (coerced to 0/1) rather than the rendered badge text — see
 * `DataTableColumn.sortAccessor`'s doc comment for why those two are
 * deliberately kept independent.
 * =============================================================================
 */
export function EmployeeUtilizationPage() {
  const { fetchEmployeeAllocation } = useOrganizationQuery();
  const { data, isLoading, error } = useQueryResource(
    fetchEmployeeAllocation,
    'Unable to load employee utilization right now.',
  );

  const columns = useMemo<DataTableColumn<EmployeeAllocationSummary>[]>(
    () => [
      {
        key: 'employee',
        header: 'Employee',
        render: (row) => (
          <div>
            <div>{row.employeeName}</div>
            <div className="organization-page__cell-meta">{row.employeeCode}</div>
          </div>
        ),
        sortAccessor: (row) => row.employeeName,
      },
      {
        key: 'pool',
        header: 'Pool',
        render: (row) => row.pool?.name ?? '—',
        sortAccessor: (row) => row.pool?.name ?? '',
      },
      {
        key: 'projects',
        header: 'Project Count',
        render: (row) => row.activeProjects,
        sortAccessor: (row) => row.activeProjects,
        align: 'right',
      },
      {
        key: 'allocation',
        header: 'Total Allocation %',
        render: (row) => `${row.totalAllocationPercent.toFixed(2)}%`,
        sortAccessor: (row) => row.totalAllocationPercent,
        align: 'right',
      },
      {
        key: 'utilization',
        header: 'Utilization %',
        render: (row) => `${row.utilizationPercent.toFixed(2)}%`,
        sortAccessor: (row) => row.utilizationPercent,
        align: 'right',
      },
      {
        key: 'overallocated',
        header: 'Overallocation Flag',
        render: (row) => (
          <StatusBadge
            label={row.overallocated ? 'Overallocated' : 'Within capacity'}
            tone={toneForOverallocated(row.overallocated)}
          />
        ),
        sortAccessor: (row) => (row.overallocated ? 1 : 0),
        align: 'center',
      },
    ],
    [],
  );

  return (
    <div className="organization-page">
      <header className="organization-page__header">
        <div className="organization-page__header-row">
          <div>
            <h1 className="organization-page__title">Employee Utilization</h1>
            <p className="organization-page__subtitle">
              Per-employee allocation, utilization, and overallocation status across all active assignments.
            </p>
          </div>
          <ExportActions label="Employee Utilization" onExportCsv={data ? () => downloadCsv('employee-utilization.csv', data.map((r) => ({ Employee: r.employeeName, Code: r.employeeCode, Pool: r.pool?.name ?? '', 'Utilization %': r.utilizationPercent, 'Active Projects': r.activeProjects, Overallocated: r.overallocated ? 'Yes' : 'No' }))) : undefined} />
        </div>
      </header>

      <div className="organization-page__body">
        {isLoading && <LoadingState label="Loading employee utilization…" />}
        {!isLoading && error && <ErrorState message={error} />}
        {!isLoading && !error && data && (
          <DataTable<EmployeeAllocationSummary>
            caption="Employee utilization summary"
            columns={columns}
            rows={data}
            getRowKey={(row) => row.employeeId}
            filterAccessor={(row) => `${row.employeeCode} ${row.employeeName} ${row.pool?.name ?? ''}`}
            filterPlaceholder="Filter by employee code, name, or pool…"
            initialSortKey="utilization"
            initialSortDirection="desc"
            emptyTitle="No employees found"
            emptyDescription="There is no employee allocation data to display yet."
          />
        )}
      </div>
    </div>
  );
}

export default EmployeeUtilizationPage;
