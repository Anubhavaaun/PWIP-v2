import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState, StatusBadge, SummaryCard, toneForWorkforcePressure } from '@pwip/command-components';
import {
  ResourcePlanningSummary,
  WORKFORCE_PRESSURE_LEVELS,
  WorkforcePressureLevel,
  useResourcePlanning,
} from './resource-planning-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-planning-page.css';

/**
 * ResourcePlanningDashboardPage — `/resource-planning`
 * =============================================================================
 * Renders `GET /resource-planning/summary` (the spec's "Organization Planning
 * Summary — Total shortage pools, Total surplus pools, Total critical pools,
 * Total planning-focus shortages, Total balancing opportunities") as this
 * domain's front door — the Resource-Planning analogue of `ResourceGap
 * DashboardPage`'s "headline `<SummaryCard>` metrics, then a navigation grid
 * into the deeper views" shape, and the entry point `<SidebarNav>` links to
 * for the whole "Resource Planning" section.
 *
 * Two sections, mirroring `ResourceGapDashboardPage`'s own two-section layout:
 *   1. A `<SummaryCard>` row of the five spec-named headline counts —
 *      "how many pools, recommendations, and risks does the organization
 *      currently carry" at a glance.
 *   2. A workforce-pressure census bar-list, generalizing `ResourceGap
 *      DashboardPage`'s "labelled row + proportional fill" shape from
 *      `ResourceGapStatus` to `WorkforcePressureLevel` — "how many pools fall
 *      into each pressure band". Always renders all four `WORKFORCE_PRESSURE_
 *      LEVELS`, most-severe-first — the SAME "closed vocabulary, zero is a
 *      genuine count" posture `ResourceGapSummary.statusCounts`/
 *      `ResourcePlanningSummary.pressureCounts` both document.
 *
 * Every figure rendered here is exactly what `ResourcePlanningSummary`
 * computed — nothing is re-derived client-side (the same "render what the
 * service computed; do not recompute it" posture every intelligence page in
 * this codebase documents, restated here one composition further out: this
 * summary is itself a derivation over `ResourceGapService`'s own outputs, and
 * THIS page renders it exactly as received, with no third layer of re-deriving).
 * =============================================================================
 */

const PRESSURE_LABELS: Record<WorkforcePressureLevel, string> = {
  CRITICAL_PRESSURE: 'Critical Pressure',
  HIGH_PRESSURE: 'High Pressure',
  MEDIUM_PRESSURE: 'Medium Pressure',
  LOW_PRESSURE: 'Low Pressure',
};

function widthPercent(count: number, total: number): number {
  if (total === 0) {
    return 0;
  }
  return Math.round((count / total) * 1000) / 10;
}

function buildSummaryCards(summary: ResourcePlanningSummary): { label: string; value: string; description?: string }[] {
  return [
    {
      label: 'Shortage Pools',
      value: summary.totalShortagePools.toLocaleString(),
      description: 'Pools whose overall status is SHORTAGE or CRITICAL_SHORTAGE',
    },
    {
      label: 'Surplus Pools',
      value: summary.totalSurplusPools.toLocaleString(),
      description: 'Pools currently running spare capacity — the candidate "lend from" population',
    },
    {
      label: 'Critical Pools',
      value: summary.totalCriticalPools.toLocaleString(),
      description: 'Pools whose overall status has crossed into CRITICAL_SHORTAGE — the narrowest, most urgent tier',
    },
    {
      label: 'Planning-Focus Shortages',
      value: summary.totalPlanningFocusShortages.toLocaleString(),
      description: 'Pools currently short on planning-focus (S3–E6) headcount specifically',
    },
    {
      label: 'Balancing Opportunities',
      value: summary.totalBalancingOpportunities.toLocaleString(),
      description: 'Candidate surplus → shortage pairings this analysis currently identifies',
    },
  ];
}

export function ResourcePlanningDashboardPage() {
  const { fetchResourcePlanningSummary } = useResourcePlanning();
  const { data, isLoading, error } = useQueryResource(
    fetchResourcePlanningSummary,
    'Unable to load the resource planning summary right now.',
  );

  const summaryCards = useMemo(() => (data ? buildSummaryCards(data) : []), [data]);
  const totalPools = useMemo(
    () => (data ? Object.values(data.pressureCounts).reduce((total, count) => total + count, 0) : 0),
    [data],
  );

  return (
    <div className="rp-page">
      <header className="rp-page__header">
        <h1 className="rp-page__title">Resource Planning Intelligence</h1>
        <p className="rp-page__subtitle">
          Workforce-planning recommendations derived from the Resource Gap Engine's demand/supply/gap analysis —
          composed fresh, on every load, from each pool's already-computed standing (see each card and view for how
          its recommendation is derived). A read-only intelligence layer: analysis and recommendations only — no
          transfers are created and no allocations change here.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading resource planning summary…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && (
        <>
          {totalPools === 0 ? (
            <EmptyState
              title="No employee pools to analyze"
              description="Once employee pools and active allocations exist, this dashboard will summarize the organization's planning-intelligence position."
            />
          ) : (
            <>
              <section className="rp-summary-grid" aria-label="Organization planning summary">
                {summaryCards.map((card) => (
                  <SummaryCard key={card.label} label={card.label} value={card.value} description={card.description} />
                ))}
              </section>

              <section className="rp-card" aria-label="Pools by workforce pressure">
                <h2 className="rp-card__title">Pools by Workforce Pressure</h2>
                <p className="rp-card__note">
                  Every pool's planning-attention verdict — a four-tier refinement of the Resource Gap Engine's own
                  capacity-gap ratio, read through a "how much planning attention does this pool demand right now"
                  lens. See the Workforce Pressure view for the full, sortable breakdown.
                </p>
                <ul className="rp-bar-list">
                  {WORKFORCE_PRESSURE_LEVELS.map((pressure) => {
                    const count = data.pressureCounts[pressure];
                    return (
                      <li key={pressure} className="rp-bar">
                        <div className="rp-bar__heading">
                          <StatusBadge label={PRESSURE_LABELS[pressure]} tone={toneForWorkforcePressure(pressure)} />
                          <span className="rp-bar__count">{count.toLocaleString()}</span>
                        </div>
                        <div className="rp-bar__track">
                          <div className="rp-bar__fill" style={{ width: `${widthPercent(count, totalPools)}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          )}

          <nav className="rp-card-grid" aria-label="Resource planning views">
            <Link to="/resource-planning/pressure" className="rp-card">
              <h2 className="rp-card__title">Workforce Pressure</h2>
              <p className="rp-card__note">Every pool's planning-attention tier — LOW / MEDIUM / HIGH / CRITICAL pressure — with the ratio driving the verdict.</p>
            </Link>
            <Link to="/resource-planning/planning-focus-risk" className="rp-card">
              <h2 className="rp-card__title">Planning-Focus Risk</h2>
              <p className="rp-card__note">Only the pools currently short on planning-focus (S3–E6) headcount, ranked by shortage severity.</p>
            </Link>
            <Link to="/resource-planning/balancing-opportunities" className="rp-card">
              <h2 className="rp-card__title">Balancing Opportunities</h2>
              <p className="rp-card__note">Candidate surplus → shortage pool pairings, ranked by how many capacity points the move could plausibly close.</p>
            </Link>
          </nav>
        </>
      )}
    </div>
  );
}

export default ResourcePlanningDashboardPage;
