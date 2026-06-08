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
  toneForWorkforcePressure,
} from '@pwip/command-components';
import {
  PlanningOutlookOpportunityEntry,
  PlanningOutlookPressureEntry,
  WorkforcePressureLevel,
  useExecutiveIntelligence,
} from './executive-intelligence-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './executive-intelligence-page.css';

/**
 * PlanningOutlookPage — `/executive-intelligence/planning-outlook`
 * =============================================================================
 * Renders `GET /executive-intelligence/planning-outlook` — a BOUNDED
 * executive cut of the Resource Planning engine's own summary, pressure
 * census, and balancing-opportunity analysis: the five headline counts
 * (verbatim, so this view stays self-sufficient — see `PlanningOutlook`'s
 * backend header), plus the highest-pressure pools and most-promising
 * balancing pairings, ranked and CAPPED at `EXECUTIVE_OUTLOOK_LIMIT` (`5`).
 *
 * === The bound is stated, not hidden ===
 * Every count card below carries the UNBOUNDED organization-wide total
 * alongside the bounded list beneath it — "see 7 critical pools total, here
 * are the top 5" — the SAME "no silent caps; if a view bounds coverage, it
 * says so" posture `PlanningOutlook`'s backend header documents at length.
 * Nothing here pretends the bounded list is the whole picture; both tables
 * link back to their own unbounded operational views
 * (`WorkforcePressurePage`/`BalancingOpportunitiesPage`) for full depth.
 *
 * Two small `<DataTable>`s rather than one combined view — the two lists
 * answer two different questions ("which pools need attention soonest" vs.
 * "which fixes are most promising") and pairing them in one table would force
 * an arbitrary row-for-row alignment neither the backend nor the spec implies.
 * =============================================================================
 */

const PRESSURE_LABELS: Record<WorkforcePressureLevel, string> = {
  CRITICAL_PRESSURE: 'Critical Pressure',
  HIGH_PRESSURE: 'High Pressure',
  MEDIUM_PRESSURE: 'Medium Pressure',
  LOW_PRESSURE: 'Low Pressure',
};

function ratioToneClass(ratio: number): string {
  if (ratio > 0) {
    return 'ei-figure ei-figure--surplus';
  }
  if (ratio < 0) {
    return 'ei-figure ei-figure--shortage';
  }
  return 'ei-figure ei-figure--balanced';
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

function formatGapReduction(value: number): string {
  return `${value.toLocaleString()} ${value === 1 ? 'pt' : 'pts'} potential reduction`;
}

export function PlanningOutlookPage() {
  const { fetchPlanningOutlook } = useExecutiveIntelligence();
  const { data, isLoading, error } = useQueryResource(fetchPlanningOutlook, 'Unable to load the planning outlook right now.');

  const summaryCards = useMemo(() => {
    if (!data) {
      return [];
    }
    return [
      { label: 'Shortage Pools', value: data.totalShortagePools.toLocaleString() },
      { label: 'Surplus Pools', value: data.totalSurplusPools.toLocaleString() },
      { label: 'Critical Pools', value: data.totalCriticalPools.toLocaleString() },
      { label: 'Planning-Focus Shortages', value: data.totalPlanningFocusShortages.toLocaleString() },
      { label: 'Balancing Opportunities', value: data.totalBalancingOpportunities.toLocaleString() },
    ];
  }, [data]);

  const pressureColumns = useMemo<DataTableColumn<PlanningOutlookPressureEntry>[]>(
    () => [
      {
        key: 'pool',
        header: 'Pool',
        render: (row) => (
          <div>
            <div>{row.poolName}</div>
            <div className="ei-cell-meta">{row.poolCode}</div>
          </div>
        ),
        sortAccessor: (row) => row.poolName,
      },
      {
        key: 'pressure',
        header: 'Pressure',
        render: (row) => <StatusBadge label={PRESSURE_LABELS[row.pressure]} tone={toneForWorkforcePressure(row.pressure)} />,
        align: 'center',
      },
      {
        key: 'ratio',
        header: 'Capacity Gap Ratio',
        render: (row) => <span className={ratioToneClass(row.capacityGapRatio)}>{formatRatio(row.capacityGapRatio)}</span>,
        sortAccessor: (row) => row.capacityGapRatio,
        align: 'right',
      },
    ],
    [],
  );

  const opportunityColumns = useMemo<DataTableColumn<PlanningOutlookOpportunityEntry>[]>(
    () => [
      {
        key: 'movement',
        header: 'Candidate Movement (source → destination)',
        render: (row) => (
          <div className="ei-movement">
            <span>{row.sourcePoolName}</span>
            <span className="ei-movement__arrow" aria-hidden="true">
              →
            </span>
            <span>{row.destinationPoolName}</span>
          </div>
        ),
        sortAccessor: (row) => `${row.sourcePoolName} → ${row.destinationPoolName}`,
      },
      {
        key: 'potential',
        header: 'Gap Reduction Potential',
        render: (row) => <span className="ei-figure ei-figure--surplus">{formatGapReduction(row.gapReductionPotential)}</span>,
        sortAccessor: (row) => row.gapReductionPotential,
        align: 'right',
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
        <h1 className="ei-page__title">Planning Outlook</h1>
        <p className="ei-page__subtitle">
          The organization's planning headline counts, plus a bounded, ranked cut of "what needs attention soonest"
          (the highest-pressure pools) and "what's the most promising fix already identified" (the top-ranked
          balancing pairings). Each list below is capped at the top 5 — see{' '}
          <Link to="/resource-planning/pressure">Workforce Pressure</Link> and{' '}
          <Link to="/resource-planning/balancing-opportunities">Balancing Opportunities</Link> for the full,
          unbounded operational views.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading planning outlook…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && (
        <>
          <section className="ei-summary-grid" aria-label="Planning headline counts">
            {summaryCards.map((card) => (
              <SummaryCard key={card.label} label={card.label} value={card.value} />
            ))}
          </section>

          <section className="ei-card" aria-label="Top pressure pools">
            <h2 className="ei-card__title">Highest-Pressure Pools</h2>
            <p className="ei-card__note">
              The pools carrying the most workforce-planning pressure right now, ranked most-severe-first
              (`LOW_PRESSURE` pools excluded — only pools an executive would plausibly need to act on).
            </p>
            {data.topPressurePools.length === 0 ? (
              <EmptyState
                title="No pools currently under pressure"
                description="Every pool is currently classified LOW_PRESSURE — nothing rises to this outlook's attention threshold."
              />
            ) : (
              <DataTable
                columns={pressureColumns}
                rows={data.topPressurePools}
                getRowKey={(row) => row.poolId}
                caption="Highest-pressure pools"
                emptyTitle="No pools currently under pressure"
              />
            )}
          </section>

          <section className="ei-card" aria-label="Top balancing opportunities">
            <h2 className="ei-card__title">Most Promising Balancing Opportunities</h2>
            <p className="ei-card__note">
              The candidate surplus → shortage pool pairings ranked highest by gap-reduction potential — "the most
              promising fix already identified," not a recommendation queue (no transfer is created here; see the
              full Balancing Opportunities view to act on any of these).
            </p>
            {data.topOpportunities.length === 0 ? (
              <EmptyState
                title="No balancing opportunities identified"
                description="This analysis has not identified any plausible surplus → shortage pool pairings right now."
              />
            ) : (
              <DataTable
                columns={opportunityColumns}
                rows={data.topOpportunities}
                getRowKey={(row) => `${row.sourcePoolId}-${row.destinationPoolId}`}
                caption="Most promising balancing opportunities"
                emptyTitle="No balancing opportunities identified"
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default PlanningOutlookPage;
