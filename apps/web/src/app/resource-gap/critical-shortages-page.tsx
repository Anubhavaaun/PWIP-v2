import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AnalyticsSection,
  ChartTone,
  DataTable,
  DataTableColumn,
  EmptyState,
  ErrorState,
  HeatmapAxisEntry,
  HeatmapCell,
  HeatmapGrid,
  LoadingState,
  StatusBadge,
  toneForResourceGapStatus,
} from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { GapDirection, PoolResourceGap, useResourceGap } from './resource-gap-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-gap-page.css';

/**
 * CriticalShortagesPage — `/resource-gap/critical`
 * =============================================================================
 * Renders `GET /resource-gap/critical` — the spec's "Critical Shortages page"
 * — as a focused `<DataTable>` of ONLY the pools whose overall `status` has
 * crossed into `CRITICAL_SHORTAGE`: the most severe band `classifyResource
 * GapStatus`'s documented ±25%-of-supply threshold can produce (see that
 * function's backend header for the full derivation this page's entire
 * reason-to-exist is scoped around).
 *
 * Deliberately narrower than `PoolGapAnalysisPage` — not a filtered VIEW of
 * the same data (the spec names this as its OWN page, backed by its OWN
 * endpoint, `GET /resource-gap/critical` ≠ `GET /resource-gap/pools` with a
 * client-side `status === 'CRITICAL_SHORTAGE'` filter — see
 * `CriticalShortagesReport`'s backend header for the explicit "not the
 * broader SHORTAGE band, which `GET /resource-gap/pools` already surfaces
 * alongside everything else" framing this page's narrowness restates). The
 * SAME "escalation list, not a general-purpose table" shape `TransferAging
 * Page` gives its bucket-scoped active-request view, one tier further
 * upstream: this is "the subset that needs attention RIGHT NOW", full stop.
 *
 * An empty result here is GOOD NEWS — `<EmptyState>` frames it that way
 * explicitly, the same "absence of a problem renders as reassurance, not as
 * a dead end" posture `TransferAgingPage`'s "No active transfer requests"
 * empty state establishes for its own domain.
 * =============================================================================
 */

const STATUS_LABELS: Record<string, string> = {
  CRITICAL_SHORTAGE: 'Critical Shortage',
  SHORTAGE: 'Shortage',
  BALANCED: 'Balanced',
  SURPLUS: 'Surplus',
};

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

/**
 * The fixed three-dimension column axis every row's `gap` breaks down into —
 * "Resource shortage maps are naturally pool-by-resource-dimension grids"
 * `<HeatmapGrid>`'s own header names verbatim as the EXACT shape this page's
 * `PoolResourceGap.gap` triple (`headcountGap`/`planningFocusHeadcountGap`/
 * `utilizationCapacityGap`) already is — a closed, backend-fixed vocabulary,
 * never a derived category.
 */
const SHORTAGE_DIMENSION_COLUMNS: HeatmapAxisEntry[] = [
  { id: 'headcount', label: 'Headcount' },
  { id: 'planning-focus', label: 'Planning-Focus' },
  { id: 'capacity', label: 'Utilization Capacity' },
];

/**
 * Restates each dimension's own `GapDirection` — the SAME closed three-value
 * vocabulary `gapToneClass`/`formatCapacityGap` already key off of on
 * `PoolGapAnalysisPage`/this page — in the `ChartTone` register a heatmap
 * cell needs: `SHORTAGE` reads `danger` (the worrying direction this entire
 * page is scoped around), `SURPLUS` reads `positive` (a dimension bucking the
 * pool's overall critical trend — worth noticing), `BALANCED` reads `neutral`.
 * No new threshold is invented; `direction` is the engine's own verdict.
 */
function toneForGapDirection(direction: GapDirection): ChartTone {
  if (direction === 'SHORTAGE') return 'danger';
  if (direction === 'SURPLUS') return 'positive';
  return 'neutral';
}

function formatCapacityGap(value: number): string {
  // Every row on this page is, by definition, a shortage — `value` is always
  // negative here (see `classifyResourceGapStatus`: CRITICAL_SHORTAGE only
  // fires when `utilizationCapacityGap / availableUtilizationCapacity < -0.25`).
  // Rendered as a plain shortfall magnitude — no "+/− direction" framing is
  // needed when the page's entire premise already names the direction.
  return `${Math.abs(value).toLocaleString()} pts short`;
}

export function CriticalShortagesPage() {
  const { fetchCriticalShortages } = useResourceGap();
  const { data, isLoading, error } = useQueryResource(fetchCriticalShortages, 'Unable to load critical shortages right now.');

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
        align: 'center',
      },
      {
        key: 'headcount',
        header: 'Headcount (avail / req)',
        render: (row) => `${row.supply.availableEmployees.toLocaleString()} / ${row.demand.requiredEmployees.toLocaleString()}`,
        sortAccessor: (row) => row.gap.headcountGap,
        align: 'right',
      },
      {
        key: 'capacity',
        header: 'Utilization Capacity (avail / req)',
        render: (row) => (
          <div>
            <div>
              {row.supply.availableUtilizationCapacity.toLocaleString()} / {row.demand.requiredUtilizationCapacity.toLocaleString()}
            </div>
            <div className="rg-gap-figure rg-gap-figure--shortage">{formatCapacityGap(row.gap.utilizationCapacityGap)}</div>
          </div>
        ),
        sortAccessor: (row) => row.gap.utilizationCapacityGap,
        align: 'right',
      },
    ],
    [],
  );

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Critical shortage heatmap"
   * the spec names verbatim, reshaped from the SAME `pools[].gap` triple the
   * table's "Headcount"/"Utilization Capacity" columns already render —
   * one row per critical pool, one column per gap dimension, each cell the
   * dimension's own shortfall MAGNITUDE (`Math.abs`, a presentational
   * "how big is this number" framing — the same one `formatCapacityGap`
   * applies a few lines up, for the identical "this page's premise already
   * names the direction" reason its own comment documents) toned by that
   * SAME dimension's own `gapDirection`. No figure is recomputed; every
   * number plotted is `pool.gap.*Gap` read verbatim.
   */
  const shortageHeatmapRows = useMemo<HeatmapAxisEntry[]>(() => {
    if (!data) return [];
    return data.pools.map((pool) => ({ id: pool.poolId, label: pool.poolName }));
  }, [data]);

  const shortageHeatmapCells = useMemo<HeatmapCell[]>(() => {
    if (!data) return [];
    return data.pools.flatMap((pool) => [
      {
        rowId: pool.poolId,
        columnId: 'headcount',
        value: Math.abs(pool.gap.headcountGap),
        tone: toneForGapDirection(pool.gap.headcountGapDirection),
      },
      {
        rowId: pool.poolId,
        columnId: 'planning-focus',
        value: Math.abs(pool.gap.planningFocusHeadcountGap),
        tone: toneForGapDirection(pool.gap.planningFocusHeadcountGapDirection),
      },
      {
        rowId: pool.poolId,
        columnId: 'capacity',
        value: Math.abs(pool.gap.utilizationCapacityGap),
        tone: toneForGapDirection(pool.gap.utilizationCapacityGapDirection),
      },
    ]);
  }, [data]);

  return (
    <div className="rg-page">
      <Link to="/resource-gap" className="rg-page__back">
        ← Back to Resource Gap Engine
      </Link>

      <header className="rg-page__header">
        <div className="rg-page__header-row">
          <div>
            <h1 className="rg-page__title">Critical Shortages</h1>
            <p className="rg-page__subtitle">
              Only the pools whose overall status has crossed into CRITICAL_SHORTAGE — currently-active allocations are
              drawing on these pools' active headcount well beyond what they can sustainably supply (more than 25% of
              available capacity short). See the Pool Analysis page for every pool's full breakdown.
            </p>
          </div>
          <ExportActions label="Critical Shortages" onExportCsv={data && data.pools.length > 0 ? () => downloadCsv('critical-shortages.csv', data.pools.map((p) => ({ Pool: p.poolName, Code: p.poolCode, ZIC: p.isSharedPool ? 'Shared' : p.zic?.name ?? '', Available: p.supply.availableEmployees, Required: p.demand.requiredEmployees, 'Headcount Gap': p.gap.headcountGap, Status: p.status }))) : undefined} />
        </div>
      </header>

      {isLoading && <LoadingState label="Loading critical shortages…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && data.pools.length === 0 && (
        <EmptyState
          title="No critical shortages"
          description="No pool is currently in the CRITICAL_SHORTAGE band — every pool's demand is within a sustainable range of its supply. Check the Pool Gap Analysis page for the broader Shortage/Surplus picture."
        />
      )}

      {!isLoading && !error && data && data.pools.length > 0 && (
        <>
          {/* --- Critical shortage heatmap — Phase 6.0 "Analytics Visualization Layer" --- */}
          <AnalyticsSection
            title="Critical Shortage Heatmap"
            description="Every pool on this page, by gap dimension — each cell is that dimension's own shortfall magnitude (or surplus, where one dimension bucks the pool's overall critical trend), in the same direction-toned read the table's gap figures already give."
          >
            <HeatmapGrid
              rows={shortageHeatmapRows}
              columns={SHORTAGE_DIMENSION_COLUMNS}
              cells={shortageHeatmapCells}
              valueFormatter={(value) => value.toLocaleString()}
              emptyTitle="No critical shortages to map"
              emptyDescription="Once a pool crosses into critical shortage, its gap breakdown will map here."
            />
          </AnalyticsSection>

          <DataTable<PoolResourceGap>
            caption="Pools in critical shortage"
            columns={columns}
            rows={data.pools}
            getRowKey={(row) => row.poolId}
            filterAccessor={(row) => `${row.poolName} ${row.poolCode} ${row.zic?.name ?? ''}`}
            filterPlaceholder="Filter by pool name, code, or ZIC…"
            initialSortKey="capacity"
            initialSortDirection="asc"
            emptyTitle="No pools match"
            emptyDescription="Try a different filter."
          />
        </>
      )}
    </div>
  );
}

export default CriticalShortagesPage;
