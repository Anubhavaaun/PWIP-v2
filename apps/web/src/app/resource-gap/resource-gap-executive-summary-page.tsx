import { useMemo } from 'react';
import {
  DataTable,
  DataTableColumn,
  DonutChart,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
  SummaryCard,
  toneForResourceGapStatus,
} from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { RESOURCE_GAP_STATUSES, ResourceGapStatus, PoolResourceGap, useResourceGap } from './resource-gap-context';
import { useOrganizationQuery } from '../organization-query/organization-query-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import { aggregateToSbgRows, aggregateToZicRows, HierarchyRow } from './resource-gap-hierarchy';
import './resource-gap-page.css';

const STATUS_LABELS: Record<ResourceGapStatus, string> = {
  CRITICAL_SHORTAGE: 'Critical Shortage',
  SHORTAGE: 'Shortage',
  BALANCED: 'Balanced',
  SURPLUS: 'Surplus',
};

const STATUS_COLORS: Record<ResourceGapStatus, string> = {
  CRITICAL_SHORTAGE: '#ef4444',
  SHORTAGE: '#f97316',
  BALANCED: '#22c55e',
  SURPLUS: '#3b82f6',
};

function fmtGap(value: number): string {
  if (value > 0) return `+${value.toLocaleString()}`;
  if (value < 0) return value.toLocaleString();
  return '0';
}

function fmtPct(value: number): string {
  return `${Math.round(value)}%`;
}

const HIERARCHY_COLUMNS: DataTableColumn<HierarchyRow>[] = [
  {
    key: 'name',
    header: 'Name',
    render: (row) => (
      <div>
        <div>{row.name}</div>
        <div className="rg-cell-meta">{row.code}</div>
      </div>
    ),
    sortAccessor: (row) => row.name,
  },
  {
    key: 'pools',
    header: 'Pools',
    render: (row) => row.poolCount.toLocaleString(),
    sortAccessor: (row) => row.poolCount,
    align: 'right',
  },
  {
    key: 'available',
    header: 'Available',
    render: (row) => row.availableEmployees.toLocaleString(),
    sortAccessor: (row) => row.availableEmployees,
    align: 'right',
  },
  {
    key: 'required',
    header: 'Required',
    render: (row) => row.requiredEmployees.toLocaleString(),
    sortAccessor: (row) => row.requiredEmployees,
    align: 'right',
  },
  {
    key: 'gap',
    header: 'Headcount Gap',
    render: (row) => (
      <span className={row.headcountGap > 0 ? 'rg-num--positive' : row.headcountGap < 0 ? 'rg-num--negative' : ''}>
        {fmtGap(row.headcountGap)}
      </span>
    ),
    sortAccessor: (row) => row.headcountGap,
    align: 'right',
  },
  {
    key: 'utilization',
    header: 'Utilization %',
    render: (row) => fmtPct(row.utilizationPercent),
    sortAccessor: (row) => row.utilizationPercent,
    align: 'right',
  },
  {
    key: 'status',
    header: 'Status',
    render: (row) => (
      <StatusBadge label={STATUS_LABELS[row.status]} tone={toneForResourceGapStatus(row.status)} />
    ),
    sortAccessor: (row) => row.status,
  },
];

const POOL_COLUMNS: DataTableColumn<PoolResourceGap>[] = [
  {
    key: 'name',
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
    render: (row) => (
      <span className={row.gap.headcountGap > 0 ? 'rg-num--positive' : row.gap.headcountGap < 0 ? 'rg-num--negative' : ''}>
        {fmtGap(row.gap.headcountGap)}
      </span>
    ),
    sortAccessor: (row) => row.gap.headcountGap,
    align: 'right',
  },
  {
    key: 'status',
    header: 'Status',
    render: (row) => (
      <StatusBadge label={STATUS_LABELS[row.status]} tone={toneForResourceGapStatus(row.status)} />
    ),
    sortAccessor: (row) => row.status,
  },
];

export function ResourceGapExecutiveSummaryPage() {
  const { fetchResourceGapSummary, fetchResourceGapPools } = useResourceGap();
  const { fetchOrganizationTree } = useOrganizationQuery();

  const summaryResult = useQueryResource(fetchResourceGapSummary, 'Unable to load the resource gap summary right now.');
  const poolsResult = useQueryResource(fetchResourceGapPools, 'Unable to load pool data right now.');
  const treeResult = useQueryResource(fetchOrganizationTree, 'Unable to load organization structure right now.');

  const summary = summaryResult.data;
  const pools = useMemo(() => poolsResult.data?.pools ?? [], [poolsResult.data]);
  const orgTree = treeResult.data;

  const isLoading = summaryResult.isLoading || poolsResult.isLoading || treeResult.isLoading;
  const error = summaryResult.error ?? poolsResult.error ?? treeResult.error;

  /* ---- Derived KPI values ---- */
  const availableEngineers = useMemo(() => summary?.organization.supply.availableEmployees ?? 0, [summary]);
  const requiredEngineers = useMemo(() => summary?.organization.demand.requiredEmployees ?? 0, [summary]);
  const totalSurplus = useMemo(
    () => pools.filter((p) => p.status === 'SURPLUS').reduce((s, p) => s + p.gap.headcountGap, 0),
    [pools],
  );
  const totalDeficit = useMemo(
    () => pools.filter((p) => p.status === 'SHORTAGE' || p.status === 'CRITICAL_SHORTAGE')
      .reduce((s, p) => s + Math.abs(p.gap.headcountGap), 0),
    [pools],
  );
  const criticalUnits = useMemo(() => summary?.statusCounts.CRITICAL_SHORTAGE ?? 0, [summary]);

  /* ---- Hierarchy rows ---- */
  const sbgRows = useMemo(
    () => (pools.length > 0 && orgTree ? aggregateToSbgRows(pools, orgTree) : []),
    [pools, orgTree],
  );
  const zicRows = useMemo(
    () => (pools.length > 0 && orgTree ? aggregateToZicRows(pools, orgTree) : []),
    [pools, orgTree],
  );

  /* ---- Pool distribution donut ---- */
  const donutData = useMemo(() => {
    if (!summary) return [];
    return RESOURCE_GAP_STATUSES.filter((s) => summary.statusCounts[s] > 0).map((status) => ({
      name: STATUS_LABELS[status],
      value: summary.statusCounts[status],
      color: STATUS_COLORS[status],
    }));
  }, [summary]);

  /* ---- CSV exports ---- */
  function handleExportSbgCsv(): void {
    downloadCsv('sbg-summary.csv', sbgRows.map((r) => ({
      SBG: r.name, Code: r.code, Pools: r.poolCount,
      Available: r.availableEmployees, Required: r.requiredEmployees,
      'Headcount Gap': r.headcountGap, 'Utilization %': Math.round(r.utilizationPercent), Status: r.status,
    })));
  }

  function handleExportZicCsv(): void {
    downloadCsv('zic-summary.csv', zicRows.map((r) => ({
      ZIC: r.name, Code: r.code, Pools: r.poolCount,
      Available: r.availableEmployees, Required: r.requiredEmployees,
      'Headcount Gap': r.headcountGap, 'Utilization %': Math.round(r.utilizationPercent), Status: r.status,
    })));
  }

  function handleExportPoolCsv(): void {
    downloadCsv('pool-summary.csv', pools.map((p) => ({
      Pool: p.poolName, Code: p.poolCode,
      ZIC: p.isSharedPool ? 'Shared' : p.zic?.name ?? '',
      Available: p.supply.availableEmployees, Required: p.demand.requiredEmployees,
      'Headcount Gap': p.gap.headcountGap, Status: p.status,
    })));
  }

  return (
    <div className="rg-page">
      <header className="rg-page__header">
        <div className="rg-page__header-row">
          <div>
            <h1 className="rg-page__title">Resource Gap — Executive Summary</h1>
            <p className="rg-page__subtitle">
              Hierarchy-level workforce position: available vs. required engineers, surplus / deficit, and utilization at
              SBG, ZIC, and Pool levels.
            </p>
          </div>
          <ExportActions label="Resource Gap Summary" />
        </div>
      </header>

      {isLoading && <LoadingState label="Loading resource gap summary…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && summary && summary.totalPools === 0 && (
        <EmptyState
          title="No employee pools to analyze"
          description="Once employee pools and active allocations exist, this page will summarize the organization's workforce position."
        />
      )}

      {!isLoading && !error && summary && summary.totalPools > 0 && (
        <>
          {/* KPI Row — 5 spec-aligned cards */}
          <section className="rg-summary-grid" aria-label="Workforce position KPIs">
            <SummaryCard
              label="Available Engineers"
              value={availableEngineers.toLocaleString()}
              description="Employees not on active project allocations"
            />
            <SummaryCard
              label="Required Engineers"
              value={requiredEngineers.toLocaleString()}
              description="Employees currently demanded by projects"
            />
            <SummaryCard
              label="Total Surplus"
              value={totalSurplus.toLocaleString()}
              description="Headcount surplus across surplus pools"
            />
            <SummaryCard
              label="Total Deficit"
              value={totalDeficit.toLocaleString()}
              description="Headcount shortfall across deficit pools"
            />
            <SummaryCard
              label="Critical Units"
              value={criticalUnits.toLocaleString()}
              description="Pools in critical shortage — immediate attention needed"
            />
          </section>

          {/* Pool distribution donut */}
          {donutData.length > 0 && (
            <section className="rg-card" aria-label="Pool distribution">
              <h2 className="rg-card__title">Pool Distribution</h2>
              <p className="rg-card__note">Share of all {summary.totalPools} pools by resource gap status.</p>
              <DonutChart data={donutData} height={220} label={`${summary.totalPools} pools`} />
            </section>
          )}

          {/* SBG Summary */}
          {sbgRows.length > 0 && (
            <section className="rg-card" aria-label="SBG summary">
              <div className="rg-card__header-row">
                <div>
                  <h2 className="rg-card__title">SBG Summary</h2>
                  <p className="rg-card__note">Workforce position aggregated by Strategic Business Group.</p>
                </div>
                <ExportActions label="SBG Summary" onExportCsv={handleExportSbgCsv} />
              </div>
              <DataTable
                columns={HIERARCHY_COLUMNS}
                rows={sbgRows}
                getRowKey={(row) => row.id}
                initialSortKey="gap"
                initialSortDirection="asc"
                filterPlaceholder="Filter by SBG name or code…"
                filterAccessor={(row) => `${row.name} ${row.code}`}
                emptyTitle="No SBG data"
                emptyDescription="No SBGs with active pools found."
              />
            </section>
          )}

          {/* ZIC Summary */}
          {zicRows.length > 0 && (
            <section className="rg-card" aria-label="ZIC summary">
              <div className="rg-card__header-row">
                <div>
                  <h2 className="rg-card__title">ZIC Summary</h2>
                  <p className="rg-card__note">Workforce position aggregated by Zone of Internal Control.</p>
                </div>
                <ExportActions label="ZIC Summary" onExportCsv={handleExportZicCsv} />
              </div>
              <DataTable
                columns={HIERARCHY_COLUMNS}
                rows={zicRows}
                getRowKey={(row) => row.id}
                initialSortKey="gap"
                initialSortDirection="asc"
                filterPlaceholder="Filter by ZIC name or code…"
                filterAccessor={(row) => `${row.name} ${row.code}`}
                emptyTitle="No ZIC data"
                emptyDescription="No ZICs with active pools found."
              />
            </section>
          )}

          {/* Pool Summary (SIC level) */}
          {pools.length > 0 && (
            <section className="rg-card" aria-label="Pool summary">
              <div className="rg-card__header-row">
                <div>
                  <h2 className="rg-card__title">Pool Summary</h2>
                  <p className="rg-card__note">All {pools.length} employee pools with individual gap status.</p>
                </div>
                <ExportActions label="Pool Summary" onExportCsv={handleExportPoolCsv} />
              </div>
              <DataTable
                columns={POOL_COLUMNS}
                rows={pools}
                getRowKey={(row) => row.poolId}
                initialSortKey="gap"
                initialSortDirection="asc"
                filterPlaceholder="Filter by pool name, code, or ZIC…"
                filterAccessor={(row) => `${row.poolName} ${row.poolCode} ${row.zic?.name ?? ''}`}
                emptyTitle="No pools"
                emptyDescription="No pools found."
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default ResourceGapExecutiveSummaryPage;
