import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, DataTableColumn, EmptyState, ErrorState, LoadingState } from '@pwip/command-components';
import { BalancingOpportunity, ResourcePlanningPoolSummary, useResourcePlanning } from './resource-planning-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-planning-page.css';

/**
 * BalancingOpportunitiesPage — `/resource-planning/balancing-opportunities`
 * =============================================================================
 * Renders `GET /resource-planning/balancing-opportunities` — the spec's "Pool
 * Balancing Opportunities: Source pool, Destination pool, Gap reduction
 * potential" / "candidate resource movements" / "workforce balancing
 * opportunities" — as a `<DataTable>` of every candidate surplus → shortage
 * pool pairing this analysis identifies, ranked by how many capacity points
 * the move could plausibly close.
 *
 * === Reads as a CANDIDATE list, not an action queue — by construction ===
 * There is no "create transfer from this pairing" button anywhere on this
 * page, no checkbox, no bulk action — exactly the spec's own scope line,
 * restated at the UI level: "Only analysis and recommendations. ... No
 * automated recommendations execution." A planner reviewing this table brings
 * judgment this analysis cannot (comparative skill-fit, timing, organizational
 * context); see `identifyBalancingOpportunities`'s backend header for the full
 * "why every plausible pairing, not just 'the one right answer'" rationale
 * this page's completeness restates. The subtitle says so explicitly, the
 * SAME "be honest about what this view is and isn't" posture `Critical
 * ShortagesPage`'s framing establishes for its own escalation list.
 *
 * `formatMovement` renders each pairing as a `source → destination` read with
 * each pool's own signed capacity figure shown alongside — the SAME "show
 * your work" transparency `PoolGapAnalysisPage`'s `formatGap` gives each
 * dimension's own gap, so a reviewer can see exactly why THIS pairing was
 * proposed, not just trust the ranking.
 * =============================================================================
 */

function poolLabel(pool: ResourcePlanningPoolSummary): string {
  return `${pool.poolName} (${pool.poolCode})`;
}

function poolMeta(pool: ResourcePlanningPoolSummary): string {
  return pool.isSharedPool ? 'Shared (organization-wide)' : pool.zic ? `ZIC: ${pool.zic.name}` : '—';
}

function formatSignedCapacity(value: number): string {
  if (value > 0) {
    return `+${value.toLocaleString()} pts spare`;
  }
  if (value < 0) {
    return `${Math.abs(value).toLocaleString()} pts short`;
  }
  return 'balanced (0 pts)';
}

export function BalancingOpportunitiesPage() {
  const { fetchBalancingOpportunities } = useResourcePlanning();
  const { data, isLoading, error } = useQueryResource(
    fetchBalancingOpportunities,
    'Unable to load balancing opportunities right now.',
  );

  const columns = useMemo<DataTableColumn<BalancingOpportunity>[]>(
    () => [
      {
        key: 'movement',
        header: 'Candidate Movement (source → destination)',
        render: (row) => (
          <div className="rp-movement">
            <div>
              <div>{poolLabel(row.sourcePool)}</div>
              <div className="rp-cell-meta">
                {poolMeta(row.sourcePool)} · <span className="rp-figure rp-figure--surplus">{formatSignedCapacity(row.sourcePool.utilizationCapacityGap)}</span>
              </div>
            </div>
            <span className="rp-movement__arrow" aria-hidden="true">
              →
            </span>
            <div>
              <div>{poolLabel(row.destinationPool)}</div>
              <div className="rp-cell-meta">
                {poolMeta(row.destinationPool)} · <span className="rp-figure rp-figure--shortage">{formatSignedCapacity(row.destinationPool.utilizationCapacityGap)}</span>
              </div>
            </div>
          </div>
        ),
        sortAccessor: (row) => `${row.sourcePool.poolName} → ${row.destinationPool.poolName}`,
      },
      {
        key: 'potential',
        header: 'Gap Reduction Potential',
        render: (row) => <span className="rp-figure rp-figure--surplus">{`${row.gapReductionPotential.toLocaleString()} pts`}</span>,
        sortAccessor: (row) => row.gapReductionPotential,
        align: 'right',
      },
    ],
    [],
  );

  return (
    <div className="rp-page">
      <Link to="/resource-planning" className="rp-page__back">
        ← Back to Resource Planning Intelligence
      </Link>

      <header className="rp-page__header">
        <h1 className="rp-page__title">Balancing Opportunities</h1>
        <p className="rp-page__subtitle">
          Every candidate surplus → shortage pool pairing this analysis currently identifies — each "source" pool is
          running spare capacity, each "destination" pool is currently short, and "gap reduction potential" is how
          many of the destination's missing capacity points this specific source could plausibly cover, bounded by
          what it actually has spare to give. These are CANDIDATES to inform a planner's judgment, ranked
          most-promising-first — not proposals queued for execution; nothing here creates a transfer or changes an
          allocation.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading balancing opportunities…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && data.opportunities.length === 0 && (
        <EmptyState
          title="No balancing opportunities right now"
          description="No pool is currently running a capacity surplus while another runs a shortage — the organization's capacity is either uniformly balanced or uniformly stretched. Check the Workforce Pressure view for the fuller picture."
        />
      )}

      {!isLoading && !error && data && data.opportunities.length > 0 && (
        <DataTable<BalancingOpportunity>
          caption="Candidate surplus → shortage pool pairings"
          columns={columns}
          rows={data.opportunities}
          getRowKey={(row) => `${row.sourcePool.poolId}__${row.destinationPool.poolId}`}
          filterAccessor={(row) => `${row.sourcePool.poolName} ${row.sourcePool.poolCode} ${row.destinationPool.poolName} ${row.destinationPool.poolCode}`}
          filterPlaceholder="Filter by source or destination pool name or code…"
          initialSortKey="potential"
          initialSortDirection="desc"
          emptyTitle="No pairings match"
          emptyDescription="Try a different filter."
        />
      )}
    </div>
  );
}

export default BalancingOpportunitiesPage;
