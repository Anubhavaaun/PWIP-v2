import { useMemo } from 'react';
import { DataTable, DataTableColumn, ErrorState, LoadingState, StatusBadge, toneForActive } from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { PoolCapacitySummary, useOrganizationQuery } from '../organization-query/organization-query-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './organization-page.css';

/**
 * PoolCapacityPage — `/organization/pool-capacity`
 * =============================================================================
 * Renders `GET /organization-query/pool-capacity` (Phase 1.3 Query 2) as the
 * sortable, filterable table the spec explicitly calls for: "Total Employees,
 * Active Employees, Allocated Employees, Available Employees, Average
 * Utilization" — one `<DataTable>` column per named metric, plus the pool's
 * identity (code/name/ZIC) and a shared/owned indicator.
 *
 * `<DataTable>` does the sorting/filtering; this page's only job is to shape
 * `PoolCapacitySummary[]` into columns — exactly the division of labour its
 * header describes ("the *only* thing that differs is which fields and how
 * they're formatted").
 * =============================================================================
 */
export function PoolCapacityPage() {
  const { fetchPoolCapacity } = useOrganizationQuery();
  const { data, isLoading, error } = useQueryResource(
    fetchPoolCapacity,
    'Unable to load pool capacity right now.',
  );

  const columns = useMemo<DataTableColumn<PoolCapacitySummary>[]>(
    () => [
      {
        key: 'pool',
        header: 'Pool',
        render: (row) => (
          <div>
            <div>{row.poolName}</div>
            <div className="organization-page__cell-meta">{row.poolCode}</div>
          </div>
        ),
        sortAccessor: (row) => row.poolName,
      },
      {
        key: 'zic',
        header: 'ZIC',
        render: (row) => (row.isSharedPool ? 'Shared' : row.zic?.name ?? '—'),
        sortAccessor: (row) => (row.isSharedPool ? 'Shared' : row.zic?.name ?? ''),
      },
      {
        key: 'total',
        header: 'Total Employees',
        render: (row) => row.totalEmployees,
        sortAccessor: (row) => row.totalEmployees,
        align: 'right',
      },
      {
        key: 'active',
        header: 'Active Employees',
        render: (row) => row.activeEmployees,
        sortAccessor: (row) => row.activeEmployees,
        align: 'right',
      },
      {
        key: 'allocated',
        header: 'Allocated Employees',
        render: (row) => row.allocatedEmployees,
        sortAccessor: (row) => row.allocatedEmployees,
        align: 'right',
      },
      {
        key: 'available',
        header: 'Available Employees',
        render: (row) => row.availableEmployees,
        sortAccessor: (row) => row.availableEmployees,
        align: 'right',
      },
      {
        key: 'utilization',
        header: 'Average Utilization',
        render: (row) => `${row.averageUtilizationPercent.toFixed(2)}%`,
        sortAccessor: (row) => row.averageUtilizationPercent,
        align: 'right',
      },
      {
        key: 'kind',
        header: 'Kind',
        render: (row) => (
          <StatusBadge label={row.isSharedPool ? 'Shared' : 'Owned'} tone={toneForActive(!row.isSharedPool)} />
        ),
        align: 'center',
      },
    ],
    [],
  );

  function handleExportCsv(): void {
    if (!data) return;
    downloadCsv('pool-capacity.csv', data.map((row) => ({
      Pool: row.poolName,
      Code: row.poolCode,
      ZIC: row.isSharedPool ? 'Shared' : row.zic?.name ?? '',
      Kind: row.isSharedPool ? 'Shared' : 'Owned',
      'Total Employees': row.totalEmployees,
      'Active Employees': row.activeEmployees,
      'Allocated Employees': row.allocatedEmployees,
      'Available Employees': row.availableEmployees,
      'Avg Utilization %': row.averageUtilizationPercent.toFixed(2),
    })));
  }

  return (
    <div className="organization-page">
      <header className="organization-page__header">
        <div className="organization-page__header-row">
          <div>
            <h1 className="organization-page__title">Pool Capacity</h1>
            <p className="organization-page__subtitle">
              Headcount, allocation, and utilization for every employee pool. Sort or filter to find a specific pool.
            </p>
          </div>
          <ExportActions label="Pool Capacity" onExportCsv={handleExportCsv} />
        </div>
      </header>

      <div className="organization-page__body">
        {isLoading && <LoadingState label="Loading pool capacity…" />}
        {!isLoading && error && <ErrorState message={error} />}
        {!isLoading && !error && data && (
          <DataTable<PoolCapacitySummary>
            caption="Pool capacity summary"
            columns={columns}
            rows={data}
            getRowKey={(row) => row.poolId}
            filterAccessor={(row) => `${row.poolCode} ${row.poolName} ${row.zic?.name ?? ''}`}
            filterPlaceholder="Filter by pool code, name, or ZIC…"
            initialSortKey="utilization"
            initialSortDirection="desc"
            emptyTitle="No pools found"
            emptyDescription="There are no employee pools to display yet."
          />
        )}
      </div>
    </div>
  );
}

export default PoolCapacityPage;
