import { useMemo } from 'react';
import { DataTable, DataTableColumn, EmptyState, ErrorState, LoadingState, StatusBadge, toneForResourceGapStatus } from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { PoolResourceGap, useResourceGap } from './resource-gap-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-gap-page.css';

/**
 * SurplusPoolsPage — `/resource-gap/surplus-pools`
 * =============================================================================
 * Shows all pools whose resource-gap status is SURPLUS — pools where available
 * employee supply exceeds current project demand. Data comes from
 * `fetchResourceGapPools` and is filtered client-side to `status === 'SURPLUS'`.
 * =============================================================================
 */
export function SurplusPoolsPage() {
  const { fetchResourceGapPools } = useResourceGap();
  const { data, isLoading, error } = useQueryResource(
    fetchResourceGapPools,
    'Unable to load pool data right now.',
  );

  const surplusPools = useMemo(
    () => (data?.pools ?? []).filter((p) => p.status === 'SURPLUS'),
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
            <span className={g > 0 ? 'rg-num--positive' : g < 0 ? 'rg-num--negative' : ''}>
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
          <StatusBadge label="Surplus" tone={toneForResourceGapStatus(row.status)} />
        ),
        sortAccessor: (row) => row.status,
      },
    ],
    [],
  );

  function handleExportCsv(): void {
    downloadCsv(
      'surplus-pools.csv',
      surplusPools.map((p) => ({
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
            <h1 className="rg-page__title">Surplus Pools</h1>
            <p className="rg-page__subtitle">
              Pools where available employee supply exceeds current project demand — potential sources for rebalancing or
              cross-pool transfers.
            </p>
          </div>
          <ExportActions label="Surplus Pools" onExportCsv={handleExportCsv} />
        </div>
      </header>

      {isLoading && <LoadingState label="Loading pool data…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && (
        surplusPools.length === 0 ? (
          <EmptyState
            title="No surplus pools"
            description="No pools currently have more available employees than required. Check back as project allocations change."
          />
        ) : (
          <DataTable
            columns={columns}
            rows={surplusPools}
            getRowKey={(row) => row.poolId}
            initialSortKey="gap"
            initialSortDirection="desc"
            filterPlaceholder="Filter by pool name or code…"
            filterAccessor={(row) => `${row.poolName} ${row.poolCode}`}
            emptyTitle="No surplus pools"
            emptyDescription="No pools currently have more available employees than required."
          />
        )
      )}
    </div>
  );
}

export default SurplusPoolsPage;
