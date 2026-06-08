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
  toneForPlanningFocusRisk,
} from '@pwip/command-components';
import { PlanningFocusRisk, PlanningFocusRiskLevel, useResourcePlanning } from './resource-planning-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-planning-page.css';

/**
 * PlanningFocusRiskPage — `/resource-planning/planning-focus-risk`
 * =============================================================================
 * Renders `GET /resource-planning/planning-focus-risk` — the spec's
 * "Planning-Focus Risk Analysis: pools where planning-focus headcount [is]
 * below demand, shortage severity, risk classification" — as a focused
 * `<DataTable>` of ONLY the pools currently short on planning-focus (S3–E6)
 * headcount, ranked most-severe-first.
 *
 * Deliberately narrower than `WorkforcePressurePage` — not a filtered VIEW of
 * a broader census, but its OWN named recommendation type, backed by its OWN
 * endpoint, scoped by its OWN membership rule ("only pools with an actual
 * shortfall appear" — see `PlanningFocusRiskReport`'s backend header). The
 * SAME "escalation list, not a general-purpose table" shape `Critical
 * ShortagesPage` gives its own narrower-than-`PoolGapAnalysisPage` view, one
 * recommendation type over.
 *
 * An empty result here is GOOD NEWS — `<EmptyState>` frames it that way
 * explicitly, the SAME "absence of a problem renders as reassurance, not as a
 * dead end" posture `CriticalShortagesPage`'s empty state establishes.
 * =============================================================================
 */

const RISK_LABELS: Record<PlanningFocusRiskLevel, string> = {
  SEVERE: 'Severe',
  ELEVATED: 'Elevated',
  WATCH: 'Watch',
};

const RISK_SORT_ORDER: PlanningFocusRiskLevel[] = ['SEVERE', 'ELEVATED', 'WATCH'];

function formatSeverity(severity: number): string {
  const percent = Math.round(severity * 1000) / 10;
  return `${percent.toLocaleString()}% of demand uncovered`;
}

export function PlanningFocusRiskPage() {
  const { fetchPlanningFocusRisk } = useResourcePlanning();
  const { data, isLoading, error } = useQueryResource(fetchPlanningFocusRisk, 'Unable to load planning-focus risk right now.');

  const columns = useMemo<DataTableColumn<PlanningFocusRisk>[]>(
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
        key: 'risk',
        header: 'Risk',
        render: (row) => <StatusBadge label={RISK_LABELS[row.riskClassification]} tone={toneForPlanningFocusRisk(row.riskClassification)} />,
        sortAccessor: (row) => RISK_SORT_ORDER.indexOf(row.riskClassification),
        align: 'center',
      },
      {
        key: 'headcount',
        header: 'Planning-Focus Headcount (avail / req)',
        render: (row) => `${row.availablePlanningFocusEmployees.toLocaleString()} / ${row.requiredPlanningFocusEmployees.toLocaleString()}`,
        sortAccessor: (row) => row.planningFocusShortfall,
        align: 'right',
      },
      {
        key: 'severity',
        header: 'Shortage Severity',
        render: (row) => (
          <div>
            <div className="rp-figure rp-figure--shortage">{`${row.planningFocusShortfall.toLocaleString()} short`}</div>
            <div className="rp-cell-meta">{formatSeverity(row.shortageSeverity)}</div>
          </div>
        ),
        sortAccessor: (row) => row.shortageSeverity,
        align: 'right',
      },
    ],
    [],
  );

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Planning risk distribution"
   * the spec names verbatim, reshaped from the SAME closed `RISK_SORT_ORDER`
   * (`SEVERE → ELEVATED → WATCH`) census the table's "Risk" column already
   * classifies every row into — every pool ON THIS PAGE is, by the report's
   * own membership rule, in exactly one of these three escalating tiers (no
   * "no risk" band exists here; see `PlanningFocusRiskLevel`'s "absence is the
   * verdict" framing this page's header restates), so a tally is a verbatim
   * reshape. Iterated in the SAME most-severe-first order the table sorts by
   * default, toned via the SAME `toneForPlanningFocusRisk` lookup its
   * `<StatusBadge>` uses — one vocabulary, read identically in both places.
   */
  const riskDistributionSlices = useMemo<DonutChartSlice[]>(() => {
    if (!data) return [];
    const counts = new Map<PlanningFocusRiskLevel, number>();
    for (const pool of data.pools) {
      counts.set(pool.riskClassification, (counts.get(pool.riskClassification) ?? 0) + 1);
    }
    return RISK_SORT_ORDER.filter((level) => (counts.get(level) ?? 0) > 0).map((level) => ({
      id: level,
      label: RISK_LABELS[level],
      value: counts.get(level) ?? 0,
      tone: toneForPlanningFocusRisk(level),
    }));
  }, [data]);

  return (
    <div className="rp-page">
      <Link to="/resource-planning" className="rp-page__back">
        ← Back to Resource Planning Intelligence
      </Link>

      <header className="rp-page__header">
        <h1 className="rp-page__title">Planning-Focus Risk</h1>
        <p className="rp-page__subtitle">
          Only the pools whose planning-focus (S3–E6 grade band) headcount currently falls short of demand — ranked
          by shortage severity (the fraction of planning-focus demand with no covering supply). See the Pool Gap
          Analysis page for every pool's full planning-focus breakdown, including pools with healthy coverage.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading planning-focus risk…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && data.pools.length === 0 && (
        <EmptyState
          title="No planning-focus shortages"
          description="No pool currently has fewer planning-focus (S3–E6) employees than active allocations require — every pool's planning-focus supply currently meets or exceeds its demand."
        />
      )}

      {!isLoading && !error && data && data.pools.length > 0 && (
        <>
          {/* --- Planning risk distribution — Phase 6.0 "Analytics Visualization Layer" --- */}
          <AnalyticsSection
            title="Planning Risk Distribution"
            description="Every pool on this page, tallied by its risk tier — the same three-value escalation census the table's 'Risk' column classifies each row into, by share of every pool currently short on planning-focus headcount."
          >
            <DonutChart
              data={riskDistributionSlices}
              centerLabel="Pools"
              emptyTitle="No pools to chart"
              emptyDescription="Once a pool falls short on planning-focus headcount, its risk mix will chart here."
            />
          </AnalyticsSection>

          <DataTable<PlanningFocusRisk>
            caption="Pools short on planning-focus headcount"
            columns={columns}
            rows={data.pools}
            getRowKey={(row) => row.poolId}
            filterAccessor={(row) => `${row.poolName} ${row.poolCode} ${row.zic?.name ?? ''} ${RISK_LABELS[row.riskClassification]}`}
            filterPlaceholder="Filter by pool name, code, ZIC, or risk…"
            initialSortKey="severity"
            initialSortDirection="desc"
            emptyTitle="No pools match"
            emptyDescription="Try a different filter."
          />
        </>
      )}
    </div>
  );
}

export default PlanningFocusRiskPage;
