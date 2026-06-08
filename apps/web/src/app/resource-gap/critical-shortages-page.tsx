import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, DataTableColumn, EmptyState, ErrorState, LoadingState, StatusBadge, toneForResourceGapStatus } from '@pwip/command-components';
import { PoolResourceGap, useResourceGap } from './resource-gap-context';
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

  return (
    <div className="rg-page">
      <Link to="/resource-gap" className="rg-page__back">
        ← Back to Resource Gap Engine
      </Link>

      <header className="rg-page__header">
        <h1 className="rg-page__title">Critical Shortages</h1>
        <p className="rg-page__subtitle">
          Only the pools whose overall status has crossed into CRITICAL_SHORTAGE — currently-active allocations are
          drawing on these pools' active headcount well beyond what they can sustainably supply (more than 25% of
          available capacity short). See the Pool Gap Analysis page for every pool's full breakdown, including the
          broader Shortage band.
        </p>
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
      )}
    </div>
  );
}

export default CriticalShortagesPage;
