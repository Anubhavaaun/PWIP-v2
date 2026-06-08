import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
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
