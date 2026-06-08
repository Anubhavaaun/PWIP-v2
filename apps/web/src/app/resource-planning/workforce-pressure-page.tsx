import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AnalyticsSection,
  DataTable,
  DataTableColumn,
  DonutChart,
  DonutChartSlice,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
  toneForResourceGapStatus,
  toneForWorkforcePressure,
} from '@pwip/command-components';
import { WORKFORCE_PRESSURE_LEVELS, WorkforcePressure, WorkforcePressureLevel, useResourcePlanning } from './resource-planning-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-planning-page.css';

/**
 * WorkforcePressurePage — `/resource-planning/pressure`
 * =============================================================================
 * Renders `GET /resource-planning/pressure` — the spec's "Workforce Pressure
 * Analysis: classify pools as LOW_PRESSURE / MEDIUM_PRESSURE / HIGH_PRESSURE /
 * CRITICAL_PRESSURE" — as a sortable/filterable `<DataTable>` of every pool's
 * pressure read, exactly the "`<DataTable>` does the sorting/filtering; this
 * page's only job is to shape rows into columns" division of labour
 * `PoolGapAnalysisPage`/`TransferAgingPage` both document.
 *
 * One row per pool — a CENSUS surface, not an escalation list (contrast
 * `PlanningFocusRiskPage`/`BalancingOpportunitiesPage` below, each deliberately
 * scoped to "the subset that needs attention"; see `WorkforcePressureReport`'s
 * backend header for the explicit framing this page's completeness restates).
 * The `capacityGapRatio` column is shown alongside the verdict for the SAME
 * "show your work" transparency `PoolGapAnalysisPage` gives `gap.*Direction`
 * next to `status` — a reviewer can see exactly why a pool landed where it did,
 * not just trust the label.
 * =============================================================================
 */

const PRESSURE_LABELS: Record<WorkforcePressureLevel, string> = {
  CRITICAL_PRESSURE: 'Critical Pressure',
  HIGH_PRESSURE: 'High Pressure',
  MEDIUM_PRESSURE: 'Medium Pressure',
  LOW_PRESSURE: 'Low Pressure',
};

const STATUS_LABELS: Record<string, string> = {
  CRITICAL_SHORTAGE: 'Critical Shortage',
  SHORTAGE: 'Shortage',
  BALANCED: 'Balanced',
  SURPLUS: 'Surplus',
};

const PRESSURE_SORT_ORDER = [...WORKFORCE_PRESSURE_LEVELS];

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

function ratioToneClass(ratio: number): string {
  if (ratio > 0) {
    return 'rp-figure rp-figure--surplus';
  }
  if (ratio < 0) {
    return 'rp-figure rp-figure--shortage';
  }
  return 'rp-figure rp-figure--balanced';
}

function formatRatio(ratio: number): string {
  const percent = Math.round(ratio * 1000) / 10;
  if (percent > 0) {
    return `+${percent.toLocaleString()}% spare`;
  }
  if (percent < 0) {
    return `${Math.abs(percent).toLocaleString()}% short`;
  }
  return 'balanced (0%)';
}

export function WorkforcePressurePage() {
  const { fetchWorkforcePressure } = useResourcePlanning();
  const { data, isLoading, error } = useQueryResource(fetchWorkforcePressure, 'Unable to load workforce pressure right now.');

  const columns = useMemo<DataTableColumn<WorkforcePressure>[]>(
    () => [
      {
        key: 'pool',
        header: 'Pool',
        render: (row) => (
          <div>
            <div>{row.poolName}</div>
            <div className="rp-cell-meta">
              {row.poolCode} · {row.isSharedPool ? 'Shared (organization-wide)' : row.zic ? `ZIC: ${row.zic.name}` : '—'}
            </div>
          </div>
        ),
        sortAccessor: (row) => row.poolName,
      },
      {
        key: 'pressure',
        header: 'Pressure',
        render: (row) => <StatusBadge label={PRESSURE_LABELS[row.pressure]} tone={toneForWorkforcePressure(row.pressure)} />,
        sortAccessor: (row) => PRESSURE_SORT_ORDER.indexOf(row.pressure),
        align: 'center',
      },
      {
        key: 'ratio',
        header: 'Capacity Gap Ratio',
        render: (row) => <span className={ratioToneClass(row.capacityGapRatio)}>{formatRatio(row.capacityGapRatio)}</span>,
        sortAccessor: (row) => row.capacityGapRatio,
        align: 'right',
      },
      {
        key: 'status',
        header: 'Resource Gap Status',
        render: (row) => <StatusBadge label={statusLabel(row.resourceGapStatus)} tone={toneForResourceGapStatus(row.resourceGapStatus)} />,
        align: 'center',
      },
    ],
    [],
  );

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Workforce pressure
   * distribution" the spec names verbatim, reshaped from the SAME closed
   * `WORKFORCE_PRESSURE_LEVELS` census the table's "Pressure" column already
   * classifies every pool into (this page is, by its own header's framing,
   * "a CENSUS surface" — every pool lands in exactly one tier, so a tally
   * across that fixed four-value vocabulary is a verbatim reshape, not a new
   * computation). Iterated in the SAME "most severe first" canonical order
   * `WORKFORCE_PRESSURE_LEVELS` declares (and `PRESSURE_SORT_ORDER` already
   * sorts the table by), toned via the SAME `toneForWorkforcePressure` lookup
   * the table's `<StatusBadge>` uses — one vocabulary, one severity gradient,
   * read identically in both places.
   */
  const pressureDistributionSlices = useMemo<DonutChartSlice[]>(() => {
    if (!data) return [];
    const counts = new Map<WorkforcePressureLevel, number>();
    for (const pool of data.pools) {
      counts.set(pool.pressure, (counts.get(pool.pressure) ?? 0) + 1);
    }
    return WORKFORCE_PRESSURE_LEVELS.filter((level) => (counts.get(level) ?? 0) > 0).map((level) => ({
      id: level,
      label: PRESSURE_LABELS[level],
      value: counts.get(level) ?? 0,
      tone: toneForWorkforcePressure(level),
    }));
  }, [data]);

  return (
    <div className="rp-page">
      <Link to="/resource-planning" className="rp-page__back">
        ← Back to Resource Planning Intelligence
      </Link>

      <header className="rp-page__header">
        <h1 className="rp-page__title">Workforce Pressure</h1>
        <p className="rp-page__subtitle">
          Every employee pool's planning-attention verdict — a four-tier refinement of the Resource Gap Engine's own
          signed capacity-gap ratio (negative = short, positive = spare), read through a "how much workforce-planning
          attention does this pool currently demand" lens. CRITICAL_PRESSURE is, by construction, the exact same
          condition the underlying engine escalates to CRITICAL_SHORTAGE on — see the Resource Gap Status column for
          the cross-reference.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading workforce pressure…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && data.pools.length === 0 && (
        <EmptyState
          title="No employee pools to analyze"
          description="Once employee pools exist, this view will classify each one's current workforce-planning pressure."
        />
      )}

      {!isLoading && !error && data && data.pools.length > 0 && (
        <>
          {/* --- Workforce pressure distribution — Phase 6.0 "Analytics Visualization Layer" --- */}
          <AnalyticsSection
            title="Workforce Pressure Distribution"
            description="Every pool on this page, tallied by its pressure tier — the same four-value census the table's 'Pressure' column classifies each row into, by share of the whole organization."
          >
            <DonutChart
              data={pressureDistributionSlices}
              centerLabel="Pools"
              emptyTitle="No pools to chart"
              emptyDescription="Once employee pools exist, their pressure mix will chart here."
            />
          </AnalyticsSection>

          <DataTable<WorkforcePressure>
            caption="Workforce pressure by employee pool"
            columns={columns}
            rows={data.pools}
            getRowKey={(row) => row.poolId}
            filterAccessor={(row) => `${row.poolName} ${row.poolCode} ${row.zic?.name ?? ''} ${PRESSURE_LABELS[row.pressure]}`}
            filterPlaceholder="Filter by pool name, code, ZIC, or pressure…"
            initialSortKey="pressure"
            initialSortDirection="asc"
            emptyTitle="No pools match"
            emptyDescription="Try a different filter."
          />
        </>
      )}
    </div>
  );
}

export default WorkforcePressurePage;
