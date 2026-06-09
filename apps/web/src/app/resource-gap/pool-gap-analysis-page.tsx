import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AnalyticsSection,
  BarComparisonChart,
  BarComparisonEntry,
  DataTable,
  DataTableColumn,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
  toneForResourceGapStatus,
} from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { GapDirection, PoolResourceGap, useResourceGap } from './resource-gap-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-gap-page.css';

/**
 * PoolGapAnalysisPage — `/resource-gap/pools`
 * =============================================================================
 * Renders `GET /resource-gap/pools` — the spec's "Pool Gap Analysis page" —
 * as a sortable/filterable `<DataTable>` of every pool's complete
 * demand/supply/gap breakdown plus its overall `status`, exactly the
 * "`<DataTable>` does the sorting/filtering; this page's only job is to shape
 * rows into columns" division of labour `TransferAgingPage`/`PoolCapacityPage`
 * both document.
 *
 * One row per pool — the natural "list, not detail" reading of "every pool's
 * gap analysis side by side" the spec's page name implies (contrast
 * `:poolId`'s single-pool detail read, which this engine also exposes but
 * which has no dedicated page of its own — drilling into one pool's full
 * breakdown is what the row itself already shows, column by column, with
 * nothing more to reveal at a deeper level than what's already on the table).
 *
 * `formatGapDirection` renders each dimension's signed gap with the SAME
 * "+surplus / -shortfall / balanced" framing `ResourceGapDashboardPage`'s
 * `formatGap` uses at the organization scale — one shared reading of "what a
 * gap number means" applied consistently at both the org and pool levels.
 * =============================================================================
 */

const STATUS_LABELS: Record<string, string> = {
  CRITICAL_SHORTAGE: 'Critical Shortage',
  SHORTAGE: 'Shortage',
  BALANCED: 'Balanced',
  SURPLUS: 'Surplus',
};

const STATUS_SORT_ORDER = ['CRITICAL_SHORTAGE', 'SHORTAGE', 'BALANCED', 'SURPLUS'];

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

function gapToneClass(direction: GapDirection): string {
  if (direction === 'SURPLUS') {
    return 'rg-gap-figure rg-gap-figure--surplus';
  }
  if (direction === 'SHORTAGE') {
    return 'rg-gap-figure rg-gap-figure--shortage';
  }
  return 'rg-gap-figure rg-gap-figure--balanced';
}

function formatGap(value: number, direction: GapDirection): string {
  if (direction === 'BALANCED') {
    return '0 (balanced)';
  }
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toLocaleString()}`;
}

export function PoolGapAnalysisPage() {
  const { fetchResourceGapPools } = useResourceGap();
  const { data, isLoading, error } = useQueryResource(fetchResourceGapPools, 'Unable to load the pool gap analysis right now.');

  const columns = useMemo<DataTableColumn<PoolResourceGap>[]>(
    () => [
      {
        key: 'pool',
        header: 'Pool',
        render: (row) => (
          <div>
            <div>{row.poolName}</div>
            <div className="rg-cell-meta">
              {row.poolCode} · {row.isSharedPool ? 'Shared (organization-wide)' : row.zic ? `ZIC: ${row.zic.name}` : '—'}
            </div>
          </div>
        ),
        sortAccessor: (row) => row.poolName,
      },
      {
        key: 'status',
        header: 'Status',
        render: (row) => <StatusBadge label={statusLabel(row.status)} tone={toneForResourceGapStatus(row.status)} />,
        sortAccessor: (row) => STATUS_SORT_ORDER.indexOf(row.status),
        align: 'center',
      },
      {
        key: 'headcount',
        header: 'Headcount (avail / req)',
        render: (row) => (
          <div>
            <div>
              {row.supply.availableEmployees.toLocaleString()} / {row.demand.requiredEmployees.toLocaleString()}
            </div>
            <div className={gapToneClass(row.gap.headcountGapDirection)}>{formatGap(row.gap.headcountGap, row.gap.headcountGapDirection)}</div>
          </div>
        ),
        sortAccessor: (row) => row.gap.headcountGap,
        align: 'right',
      },
      {
        key: 'planning-focus',
        header: 'Planning-Focus (avail / req)',
        render: (row) => (
          <div>
            <div>
              {row.supply.availablePlanningFocusEmployees.toLocaleString()} / {row.demand.requiredPlanningFocusEmployees.toLocaleString()}
            </div>
            <div className={gapToneClass(row.gap.planningFocusHeadcountGapDirection)}>
              {formatGap(row.gap.planningFocusHeadcountGap, row.gap.planningFocusHeadcountGapDirection)}
            </div>
          </div>
        ),
        sortAccessor: (row) => row.gap.planningFocusHeadcountGap,
        align: 'right',
      },
      {
        key: 'capacity',
        header: 'Capacity pts (avail / req)',
        render: (row) => (
          <div>
            <div>
              {row.supply.availableUtilizationCapacity.toLocaleString()} / {row.demand.requiredUtilizationCapacity.toLocaleString()}
            </div>
            <div className={gapToneClass(row.gap.utilizationCapacityGapDirection)}>
              {formatGap(row.gap.utilizationCapacityGap, row.gap.utilizationCapacityGapDirection)}
            </div>
          </div>
        ),
        sortAccessor: (row) => row.gap.utilizationCapacityGap,
        align: 'right',
      },
    ],
    [],
  );

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Pool shortage comparison"
   * the spec names verbatim, reshaped from the SAME signed `gap.headcountGap`
   * figure the table's "Headcount" column already renders (and sorts by —
   * `sortAccessor: (row) => row.gap.headcountGap` a few lines up). Plotted as
   * a SIGNED `<BarComparisonChart>` — negative bars read as shortages,
   * positive as surpluses, exactly the "shortfall/surplus read" framing
   * `formatGap`'s own "+surplus / -shortfall" sign convention establishes for
   * this same number a few rows up. Toned via the SAME `toneForResourceGapStatus`
   * lookup the table's `<StatusBadge>` already keys off of, so a bar's color
   * means the identical thing its row's badge does.
   *
   * Sorted ascending by `headcountGap` (most negative — i.e., the worst
   * shortages — first) and capped to the 8 most pressing pools, the SAME
   * "rank by severity, top-N for chart readability" shape `DashboardHomePage`'s
   * `poolCapacityEntries` already establishes for an analogous "every pool"
   * comparison. No figure is recomputed — `pool.gap.headcountGap` is plotted
   * verbatim, exactly as `formatGap` already renders it in the table beside it.
   */
  const poolShortageComparisonEntries = useMemo<BarComparisonEntry[]>(() => {
    if (!data) return [];
    return [...data.pools]
      .sort((a, b) => a.gap.headcountGap - b.gap.headcountGap)
      .slice(0, 8)
      .map((pool) => ({
        id: pool.poolId,
        label: pool.poolName,
        value: pool.gap.headcountGap,
        tone: toneForResourceGapStatus(pool.status),
      }));
  }, [data]);

  return (
    <div className="rg-page">
      <Link to="/resource-gap" className="rg-page__back">
        ← Back to Resource Gap Engine
      </Link>

      <header className="rg-page__header">
        <div className="rg-page__header-row">
          <div>
            <h1 className="rg-page__title">Pool Analysis</h1>
            <p className="rg-page__subtitle">
              Every employee pool's complete demand-vs-supply breakdown — headcount, planning-focus headcount, and
              utilization capacity, each compared as "available vs. required" with its own surplus/shortage direction —
              plus the engine's single overall severity verdict for that pool.
            </p>
          </div>
          <ExportActions label="Pool Analysis" onExportCsv={data && data.pools.length > 0 ? () => downloadCsv('pool-gap-analysis.csv', data.pools.map((p) => ({ Pool: p.poolName, Code: p.poolCode, ZIC: p.isSharedPool ? 'Shared' : p.zic?.name ?? '', Available: p.supply.availableEmployees, Required: p.demand.requiredEmployees, 'Headcount Gap': p.gap.headcountGap, Status: p.status }))) : undefined} />
        </div>
      </header>

      {isLoading && <LoadingState label="Loading pool gap analysis…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && data.pools.length === 0 && (
        <EmptyState
          title="No employee pools to analyze"
          description="Once employee pools exist, this page will compare each one's demand against its supply."
        />
      )}

      {!isLoading && !error && data && data.pools.length > 0 && (
        <>
          {/* --- Pool shortage comparison — Phase 6.0 "Analytics Visualization Layer" --- */}
          <AnalyticsSection
            title="Pool Shortage Comparison"
            description="The same signed headcount gap the table's 'Headcount' column already renders — the 8 pools furthest from balance, worst shortage first. Negative bars read as shortfalls, positive as surpluses; colored by each pool's own overall status."
          >
            <BarComparisonChart
              data={poolShortageComparisonEntries}
              layout="horizontal"
              valueFormatter={(value) => formatGap(value, value < 0 ? 'SHORTAGE' : value > 0 ? 'SURPLUS' : 'BALANCED')}
              emptyTitle="No pools to compare"
              emptyDescription="Once employee pools exist, their headcount gaps will compare here."
            />
          </AnalyticsSection>

          <DataTable<PoolResourceGap>
            caption="Resource gap analysis by employee pool"
            columns={columns}
            rows={data.pools}
            getRowKey={(row) => row.poolId}
            filterAccessor={(row) => `${row.poolName} ${row.poolCode} ${row.zic?.name ?? ''} ${statusLabel(row.status)}`}
            filterPlaceholder="Filter by pool name, code, ZIC, or status…"
            initialSortKey="status"
            initialSortDirection="asc"
            emptyTitle="No pools match"
            emptyDescription="Try a different filter."
          />
        </>
      )}
    </div>
  );
}

export default PoolGapAnalysisPage;
