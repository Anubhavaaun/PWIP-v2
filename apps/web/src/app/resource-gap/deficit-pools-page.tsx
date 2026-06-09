import { useMemo } from 'react';
import { DataTable, DataTableColumn, EmptyState, ErrorState, LoadingState, StatusBadge, toneForResourceGapStatus } from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { PoolResourceGap, useResourceGap } from './resource-gap-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-gap-page.css';

/**
 * DeficitPoolsPage — `/resource-gap/deficit-pools`
 * =============================================================================
 * Shows all pools with unmet demand: status SHORTAGE or CRITICAL_SHORTAGE.
 * Sorted by headcount gap (most negative first) so the worst shortfalls appear
 * at the top. Data comes from `fetchResourceGapPools`, filtered client-side.
 * =============================================================================
 */
export function DeficitPoolsPage() {
  const { fetchResourceGapPools } = useResourceGap();
  const { data, isLoading, error } = useQueryResource(
    fetchResourceGapPools,
    'Unable to load pool data right now.',
  );

  const deficitPools = useMemo(
    () =>
      (data?.pools ?? []).filter(
        (p) => p.status === 'SHORTAGE' || p.status === 'CRITICAL_SHORTAGE',
      ),
    [data],
  );

  const columns = useMemo<DataTableColumn<PoolResourceGap>[]>(
    () => [
      {
        key: 'pool',
        header: 'Pool',
        render: (row) => (
          <div>
            <div>{row.poolName}</div>
            <div className="rg-cell-meta">{row.poolCode}</div>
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
        key: 'available',
        header: 'Available',
        render: (row) => row.supply.availableEmployees.toLocaleString(),
        sortAccessor: (row) => row.supply.availableEmployees,
        align: 'right',
      },
      {
        key: 'required',
        header: 'Required',
        render: (row) => row.demand.requiredEmployees.toLocaleString(),
        sortAccessor: (row) => row.demand.requiredEmployees,
        align: 'right',
      },
      {
        key: 'gap',
        header: 'Headcount Gap',
        render: (row) => {
          const g = row.gap.headcountGap;
          return (
            <span className={g < 0 ? 'rg-num--negative' : ''}>
              {g > 0 ? `+${g.toLocaleString()}` : g.toLocaleString()}
            </span>
          );
        },
        sortAccessor: (row) => row.gap.headcountGap,
        align: 'right',
      },
      {
        key: 'status',
        header: 'Status',
        render: (row) => (
          <StatusBadge label={row.status === 'CRITICAL_SHORTAGE' ? 'Critical Shortage' : 'Shortage'} tone={toneForResourceGapStatus(row.status)} />
        ),
        sortAccessor: (row) => row.status,
      },
    ],
    [],
  );

  function handleExportCsv(): void {
    downloadCsv(
      'deficit-pools.csv',
      deficitPools.map((p) => ({
        Pool: p.poolName,
        Code: p.poolCode,
        ZIC: p.isSharedPool ? 'Shared' : p.zic?.name ?? '',
        Available: p.supply.availableEmployees,
        Required: p.demand.requiredEmployees,
        'Headcount Gap': p.gap.headcountGap,
        Status: p.status,
      })),
    );
  }

  return (
    <div className="rg-page">
      <header className="rg-page__header">
        <div className="rg-page__header-row">
          <div>
            <h1 className="rg-page__title">Deficit Pools</h1>
            <p className="rg-page__subtitle">
              Pools where project demand exceeds available supply — shortage or critical shortage. Sorted by headcount
              shortfall, most severe first.
            </p>
          </div>
          <ExportActions label="Deficit Pools" onExportCsv={handleExportCsv} />
        </div>
      </header>

      {isLoading && <LoadingState label="Loading pool data…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && (
        deficitPools.length === 0 ? (
          <EmptyState
            title="No deficit pools"
            description="No pools currently have more required employees than available. All pools are balanced or in surplus."
          />
        ) : (
          <DataTable
            columns={columns}
            rows={deficitPools}
            getRowKey={(row) => row.poolId}
            initialSortKey="gap"
            initialSortDirection="asc"
            filterPlaceholder="Filter by pool name or code…"
            filterAccessor={(row) => `${row.poolName} ${row.poolCode}`}
            emptyTitle="No deficit pools"
            emptyDescription="No pools currently have more required employees than available."
          />
        )
      )}
    </div>
  );
}

export default DeficitPoolsPage;
