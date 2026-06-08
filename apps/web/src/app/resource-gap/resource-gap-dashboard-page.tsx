import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState, StatusBadge, SummaryCard, toneForResourceGapStatus } from '@pwip/command-components';
import { RESOURCE_GAP_STATUSES, ResourceGapStatus, ResourceGapSummary, useResourceGap } from './resource-gap-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-gap-page.css';

/**
 * ResourceGapDashboardPage — `/resource-gap`
 * =============================================================================
 * Renders `GET /resource-gap/summary` (the spec's "Resource Gap Summary —
 * org-wide rollup, plus a status census") as this domain's front door — the
 * Resource-Gap analogue of `TransferDashboardPage`'s "headline `<SummaryCard>`
 * metrics, then a navigation grid into the deeper views" shape, and the entry
 * point `<SidebarNav>` links to for the whole "Resource Gap" section.
 *
 * Two sections, mirroring `TransferDashboardPage`'s own two-section layout:
 *   1. A `<SummaryCard>` row of the organization-wide demand/supply/gap
 *      headline figures (`summary.organization`) — "how is the WHOLE
 *      organization positioned, right now" at a glance.
 *   2. A status census bar-list, generalizing `TransferPipelinePage`'s
 *      "labelled row + proportional fill" shape from `TransferRequest.status`
 *      to `ResourceGapStatus` — "how many pools fall into each band". Always
 *      renders all four `RESOURCE_GAP_STATUSES`, most-severe-first — the SAME
 *      "closed vocabulary, zero is a genuine count" posture
 *      `TransferPipelineSummary.counts` documents (see `ResourceGapSummary
 *      .statusCounts`'s backend doc-comment for the verbatim restatement).
 *
 * Every figure rendered here is exactly what `ResourceGapSummary` computed —
 * nothing is re-derived client-side (the same "render what the service
 * computed; do not recompute it" posture every intelligence page in this
 * codebase documents).
 * =============================================================================
 */

const STATUS_LABELS: Record<ResourceGapStatus, string> = {
  CRITICAL_SHORTAGE: 'Critical Shortage',
  SHORTAGE: 'Shortage',
  BALANCED: 'Balanced',
  SURPLUS: 'Surplus',
};

function widthPercent(count: number, total: number): number {
  if (total === 0) {
    return 0;
  }
  return Math.round((count / total) * 1000) / 10;
}

function formatGap(value: number, unit: string): string {
  if (value > 0) {
    return `+${value.toLocaleString()} ${unit} surplus`;
  }
  if (value < 0) {
    return `${Math.abs(value).toLocaleString()} ${unit} shortfall`;
  }
  return `balanced (0 ${unit})`;
}

function buildSummaryCards(summary: ResourceGapSummary): { label: string; value: string; description?: string }[] {
  const { organization } = summary;
  return [
    {
      label: 'Organization Status',
      value: STATUS_LABELS[organization.status],
      description: `${summary.totalPools.toLocaleString()} ${summary.totalPools === 1 ? 'pool' : 'pools'} analyzed`,
    },
    {
      label: 'Headcount',
      value: `${organization.supply.availableEmployees.toLocaleString()} available / ${organization.demand.requiredEmployees.toLocaleString()} required`,
      description: formatGap(organization.gap.headcountGap, organization.gap.headcountGap === 1 || organization.gap.headcountGap === -1 ? 'employee' : 'employees'),
    },
    {
      label: 'Planning-Focus Headcount',
      value: `${organization.supply.availablePlanningFocusEmployees.toLocaleString()} available / ${organization.demand.requiredPlanningFocusEmployees.toLocaleString()} required`,
      description: formatGap(
        organization.gap.planningFocusHeadcountGap,
        organization.gap.planningFocusHeadcountGap === 1 || organization.gap.planningFocusHeadcountGap === -1 ? 'employee' : 'employees',
      ),
    },
    {
      label: 'Utilization Capacity',
      value: `${organization.supply.availableUtilizationCapacity.toLocaleString()} available / ${organization.demand.requiredUtilizationCapacity.toLocaleString()} required`,
      description: formatGap(organization.gap.utilizationCapacityGap, 'pts'),
    },
  ];
}

export function ResourceGapDashboardPage() {
  const { fetchResourceGapSummary } = useResourceGap();
  const { data, isLoading, error } = useQueryResource(fetchResourceGapSummary, 'Unable to load the resource gap summary right now.');

  const summaryCards = useMemo(() => (data ? buildSummaryCards(data) : []), [data]);

  return (
    <div className="rg-page">
      <header className="rg-page__header">
        <h1 className="rg-page__title">Resource Gap Engine</h1>
        <p className="rg-page__subtitle">
          Org-wide rollup of workforce demand vs. supply — composed fresh, on every load, from currently-active
          allocations against each pool's active headcount (see each card for how "required" and "available" are derived).
        </p>
      </header>

      {isLoading && <LoadingState label="Loading resource gap summary…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && (
        <>
          {data.totalPools === 0 ? (
            <EmptyState
              title="No employee pools to analyze"
              description="Once employee pools and active allocations exist, this dashboard will summarize the organization's demand-vs-supply position."
            />
          ) : (
            <>
              <section className="rg-summary-grid" aria-label="Organization-wide headline metrics">
                {summaryCards.map((card) => (
                  <SummaryCard key={card.label} label={card.label} value={card.value} description={card.description} />
                ))}
              </section>

              <section className="rg-card" aria-label="Pools by resource gap status">
                <h2 className="rg-card__title">Pools by Resource Gap Status</h2>
                <p className="rg-card__note">
                  Every pool's overall severity verdict — see the Pool Gap Analysis page for each pool's full
                  demand/supply/gap breakdown, and Critical Shortages for the pools needing attention first.
                </p>
                <ul className="rg-bar-list">
                  {RESOURCE_GAP_STATUSES.map((status) => {
                    const count = data.statusCounts[status];
                    return (
                      <li key={status} className="rg-bar">
                        <div className="rg-bar__heading">
                          <StatusBadge label={STATUS_LABELS[status]} tone={toneForResourceGapStatus(status)} />
                          <span className="rg-bar__count">{count.toLocaleString()}</span>
                        </div>
                        <div className="rg-bar__track">
                          <div className="rg-bar__fill" style={{ width: `${widthPercent(count, data.totalPools)}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          )}

          <nav className="rg-card-grid" aria-label="Resource gap views">
            <Link to="/resource-gap/pools" className="rg-card">
              <h2 className="rg-card__title">Pool Gap Analysis</h2>
              <p className="rg-card__note">Every pool's complete demand, supply, and gap-analysis breakdown, with its overall status.</p>
            </Link>
            <Link to="/resource-gap/critical" className="rg-card">
              <h2 className="rg-card__title">Critical Shortages</h2>
              <p className="rg-card__note">Only the pools whose overall status has crossed into CRITICAL_SHORTAGE — the ones needing attention first.</p>
            </Link>
          </nav>
        </>
      )}
    </div>
  );
}

export default ResourceGapDashboardPage;
