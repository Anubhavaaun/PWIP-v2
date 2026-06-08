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
  SummaryCard,
  toneForResourceGapStatus,
  toneForWorkforcePressure,
} from '@pwip/command-components';
import { OrganizationHealthPool, ResourceGapStatus, WorkforcePressureLevel, useExecutiveIntelligence } from './executive-intelligence-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './executive-intelligence-page.css';

/**
 * OrganizationHealthPage — `/executive-intelligence/organization-health`
 * =============================================================================
 * Renders `GET /executive-intelligence/organization-health` — the spec's
 * per-pool cross-domain rollup: utilization, resource-gap status, and
 * workforce pressure, joined by `poolId` into one row per pool — as a
 * sortable/filterable `<DataTable>`, the SAME "`<DataTable>` does the
 * sorting/filtering; this page's only job is to shape rows into columns"
 * division of labour `WorkforcePressurePage`/`PoolGapAnalysisPage` both
 * document.
 *
 * This is the one view in this whole phase that renders something genuinely
 * NEW — not a new figure (every column below is a verbatim carry-through;
 * see `OrganizationHealthPool`'s backend header), but a new JOIN: three
 * already-separately-readable per-pool facts side by side, so a reviewer can
 * see, in one row, "this pool is 95% utilized AND in CRITICAL_SHORTAGE AND
 * under CRITICAL_PRESSURE" without cross-referencing three separate tables —
 * exactly the cross-referencing `WorkforcePressurePage`'s own "Resource Gap
 * Status" column already does one level (gap ↔ pressure); this rollup
 * generalizes that join one engine further, to utilization.
 *
 * A CENSUS surface, not an escalation list — every pool gets a row here
 * (contrast `ExecutiveAlertsPage`, deliberately scoped to "the subset that
 * needs attention"), the SAME completeness `WorkforcePressurePage` documents
 * for its own full-census table.
 * =============================================================================
 */

const RESOURCE_GAP_STATUS_LABELS: Record<ResourceGapStatus, string> = {
  CRITICAL_SHORTAGE: 'Critical Shortage',
  SHORTAGE: 'Shortage',
  BALANCED: 'Balanced',
  SURPLUS: 'Surplus',
};

const PRESSURE_LABELS: Record<WorkforcePressureLevel, string> = {
  CRITICAL_PRESSURE: 'Critical Pressure',
  HIGH_PRESSURE: 'High Pressure',
  MEDIUM_PRESSURE: 'Medium Pressure',
  LOW_PRESSURE: 'Low Pressure',
};

function formatPercent(value: number): string {
  return `${(Math.round(value * 10) / 10).toLocaleString()}%`;
}

export function OrganizationHealthPage() {
  const { fetchOrganizationHealth } = useExecutiveIntelligence();
  const { data, isLoading, error } = useQueryResource(
    fetchOrganizationHealth,
    'Unable to load the organization health snapshot right now.',
  );

  const columns = useMemo<DataTableColumn<OrganizationHealthPool>[]>(
    () => [
      {
        key: 'pool',
        header: 'Pool',
        render: (row) => (
          <div>
            <div>{row.poolName}</div>
            <div className="ei-cell-meta">
              {row.poolCode} · {row.isSharedPool ? 'Shared (organization-wide)' : 'ZIC-scoped'}
            </div>
          </div>
        ),
        sortAccessor: (row) => row.poolName,
      },
      {
        key: 'utilization',
        header: 'Utilization',
        render: (row) => formatPercent(row.utilizationPercent),
        sortAccessor: (row) => row.utilizationPercent,
        align: 'right',
      },
      {
        key: 'resourceGapStatus',
        header: 'Resource Gap Status',
        render: (row) => <StatusBadge label={RESOURCE_GAP_STATUS_LABELS[row.resourceGapStatus]} tone={toneForResourceGapStatus(row.resourceGapStatus)} />,
        align: 'center',
      },
      {
        key: 'pressure',
        header: 'Workforce Pressure',
        render: (row) => <StatusBadge label={PRESSURE_LABELS[row.pressure]} tone={toneForWorkforcePressure(row.pressure)} />,
        align: 'center',
      },
    ],
    [],
  );

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Cross-domain KPI
   * visualization" the spec names verbatim, built from the EXACT three-signal
   * join this page's entire premise is — see this page's own header, "a new
   * JOIN: three already-separately-readable per-pool facts side by side, so a
   * reviewer can see, in one row, 'this pool is 95% utilized AND in
   * CRITICAL_SHORTAGE AND under CRITICAL_PRESSURE'". A chart that plotted only
   * one of those three signals would just be a single-domain distribution
   * (the SAME shape `pressureDistributionSlices`/`riskDistributionSlices`
   * already give their own single-domain pages) — genuinely CROSS-domain
   * means putting more than one signal in the same picture, the way this
   * table's row already does:
   *   - SELECTS pools by their resource-gap signal (only `SHORTAGE`/
   *     `CRITICAL_SHORTAGE` — the pools where utilization pressure is actually
   *     translating into a supply problem; a chart of every pool's utilization
   *     would just restate `PoolCapacityPage`'s own single-domain view)
   *   - PLOTS their utilization signal as the bar's length (`utilizationPercent`,
   *     verbatim — the same figure the table's own "Utilization" column renders)
   *   - TONES by their workforce-pressure signal (`toneForWorkforcePressure`,
   *     the SAME lookup the table's "Workforce Pressure" badge uses)
   * Three already-computed per-pool facts, three different visual channels —
   * one picture. Sorted by utilization descending, capped to 8 for chart
   * readability (the SAME "rank by severity, top-N" shape `PoolGapAnalysis
   * Page`'s `poolShortageComparisonEntries` establishes for an analogous view).
   */
  const crossDomainKpiEntries = useMemo<BarComparisonEntry[]>(() => {
    if (!data) return [];
    return data.pools
      .filter((pool) => pool.resourceGapStatus === 'SHORTAGE' || pool.resourceGapStatus === 'CRITICAL_SHORTAGE')
      .sort((a, b) => b.utilizationPercent - a.utilizationPercent)
      .slice(0, 8)
      .map((pool) => ({
        id: pool.poolId,
        label: pool.poolName,
        value: pool.utilizationPercent,
        tone: toneForWorkforcePressure(pool.pressure),
      }));
  }, [data]);

  return (
    <div className="ei-page">
      <Link to="/executive-intelligence" className="ei-page__back">
        ← Back to Executive Intelligence
      </Link>

      <header className="ei-page__header">
        <h1 className="ei-page__title">Organization Health</h1>
        <p className="ei-page__subtitle">
          Every employee pool's utilization, resource-gap status, and workforce pressure — joined into one row by
          pool, so a reviewer sees all three already-computed signals for a pool side by side, without
          cross-referencing three separate dashboards. Every figure here is a verbatim carry-through from its source
          engine; this view's only contribution is the join itself.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading organization health snapshot…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && data.pools.length === 0 && (
        <EmptyState
          title="No employee pools to analyze"
          description="Once employee pools and active allocations exist, this view will roll up each pool's utilization, resource-gap status, and workforce pressure into one row."
        />
      )}

      {!isLoading && !error && data && data.pools.length > 0 && (
        <>
          <section className="ei-summary-grid" aria-label="Organization headline">
            <SummaryCard label="Total Employees" value={data.organization.totalEmployees.toLocaleString()} />
            <SummaryCard label="Total Pools" value={data.organization.totalPools.toLocaleString()} />
            <SummaryCard label="Average Utilization" value={formatPercent(data.organization.utilizationPercent)} />
          </section>

          {/* --- Cross-domain KPI visualization — Phase 6.0 "Analytics Visualization Layer" --- */}
          <AnalyticsSection
            title="Cross-Domain KPI Snapshot"
            description="The pools currently in a resource-gap shortage, by utilization — bar length is each pool's own utilization figure, color is its own workforce-pressure tier, selection is its own resource-gap status: three already-joined per-pool signals from the table below, in one picture."
          >
            <BarComparisonChart
              data={crossDomainKpiEntries}
              layout="horizontal"
              valueFormatter={(value) => formatPercent(value)}
              emptyTitle="No pools currently short"
              emptyDescription="Once a pool's resource-gap status reads as Shortage or Critical Shortage, its utilization and pressure will chart here."
            />
          </AnalyticsSection>

          <DataTable
            columns={columns}
            rows={data.pools}
            getRowKey={(row) => row.poolId}
            caption="Organization health by pool"
            emptyTitle="No employee pools to analyze"
            emptyDescription="Once employee pools and active allocations exist, this view will roll up each pool's utilization, resource-gap status, and workforce pressure into one row."
          />
        </>
      )}
    </div>
  );
}

export default OrganizationHealthPage;
