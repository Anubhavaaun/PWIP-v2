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
  SummaryCard,
  toneForPlanningFocusRisk,
  toneForResourceGapStatus,
  toneForWorkforcePressure,
} from '@pwip/command-components';
import {
  BalancingOpportunity,
  PlanningFocusRisk,
  PlanningFocusRiskLevel,
  ResourceGapStatus,
  WORKFORCE_PRESSURE_LEVELS,
  WorkforcePressure,
  WorkforcePressureLevel,
  useExecutiveReporting,
} from './executive-reporting-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './executive-reporting-page.css';

/**
 * WorkforceReportPage — `/executive-reporting/workforce`
 * =============================================================================
 * Renders `GET /executive-reporting/workforce` — the spec's Workforce Report:
 * Resource gap summary, Workforce pressure distribution, Planning-focus
 * risks, and Balancing opportunities, mapped 1:1 onto four already-built
 * planning-engine reads, EVERY ONE carried through in full (see `Workforce
 * Report`'s backend header — there is no headline to extract, no join to
 * build, no bound to choose; this is the most direct "report = a named bundle
 * of existing reads" shape in this whole phase).
 *
 * Reads as a single-document bundle of `ResourcePlanningDashboardPage`'s own
 * pressure census plus `WorkforcePressurePage`/`PlanningFocusRiskPage`/
 * `BalancingOpportunitiesPage`'s own full `<DataTable>`s — every row from
 * every one of those operational views appears here, unbounded, exactly as
 * an executive workforce DOCUMENT must (contrast `PlanningOutlookPage`'s
 * deliberately-bounded "top 5" cuts of the SAME underlying reads).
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

const PLANNING_FOCUS_RISK_LABELS: Record<PlanningFocusRiskLevel, string> = {
  SEVERE: 'Severe',
  ELEVATED: 'Elevated',
  WATCH: 'Watch',
};

function formatGeneratedAt(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString();
}

function ratioToneClass(ratio: number): string {
  if (ratio > 0) {
    return 'er-figure er-figure--surplus';
  }
  if (ratio < 0) {
    return 'er-figure er-figure--shortage';
  }
  return 'er-figure er-figure--balanced';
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

function widthPercent(count: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.round((count / total) * 1000) / 10;
}

export function WorkforceReportPage() {
  const { fetchWorkforceReport } = useExecutiveReporting();
  const { data: envelope, isLoading, error } = useQueryResource(
    fetchWorkforceReport,
    'Unable to load the workforce report right now.',
  );

  const report = envelope?.report ?? null;

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Printable analytics
   * sections" the spec names verbatim, reshaped from the EXACT same
   * `WORKFORCE_PRESSURE_LEVELS` tally the `er-bar-list` census just below
   * already computes (`report.pressureDistribution.pools.filter((pool) =>
   * pool.pressure === pressure).length`, restated verbatim — not recomputed),
   * toned via the SAME `toneForWorkforcePressure` lookup that list's
   * `<StatusBadge>`s use. `<AnalyticsSection>` is this phase's "printable
   * analytics section" wrapper — every chart in this layer already renders
   * inside one; this report simply carries that same wrapper into an
   * exportable document, exactly as `ExecutiveSummaryReportPage`'s "Executive
   * Scorecard" does for its own gauge a report over.
   */
  const pressureDistributionSlices = useMemo<DonutChartSlice[]>(() => {
    if (!report) return [];
    return WORKFORCE_PRESSURE_LEVELS.filter(
      (pressure) => report.pressureDistribution.pools.filter((pool) => pool.pressure === pressure).length > 0,
    ).map((pressure) => ({
      id: pressure,
      label: PRESSURE_LABELS[pressure],
      value: report.pressureDistribution.pools.filter((pool) => pool.pressure === pressure).length,
      tone: toneForWorkforcePressure(pressure),
    }));
  }, [report]);

  const pressureColumns = useMemo<DataTableColumn<WorkforcePressure>[]>(
    () => [
      {
        key: 'pool',
        header: 'Pool',
        render: (row) => (
          <div>
            <div>{row.poolName}</div>
            <div className="er-cell-meta">
              {row.poolCode} · {row.isSharedPool ? 'Shared (organization-wide)' : 'ZIC-scoped'}
            </div>
          </div>
        ),
        sortAccessor: (row) => row.poolName,
      },
      {
        key: 'gapStatus',
        header: 'Resource Gap Status',
        render: (row) => <StatusBadge label={RESOURCE_GAP_STATUS_LABELS[row.resourceGapStatus]} tone={toneForResourceGapStatus(row.resourceGapStatus)} />,
        align: 'center',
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

  const planningFocusColumns = useMemo<DataTableColumn<PlanningFocusRisk>[]>(
    () => [
      {
        key: 'pool',
        header: 'Pool',
        render: (row) => (
          <div>
            <div>{row.poolName}</div>
            <div className="er-cell-meta">{row.poolCode}</div>
          </div>
        ),
        sortAccessor: (row) => row.poolName,
      },
      {
        key: 'shortfall',
        header: 'Planning-Focus Shortfall',
        render: (row) => (
          <span className="er-figure er-figure--shortage">
            {row.planningFocusShortfall.toLocaleString()} of {row.requiredPlanningFocusEmployees.toLocaleString()} required
          </span>
        ),
        sortAccessor: (row) => row.planningFocusShortfall,
        align: 'right',
      },
      {
        key: 'severity',
        header: 'Shortage Severity',
        render: (row) => row.shortageSeverity.toLocaleString(),
        sortAccessor: (row) => row.shortageSeverity,
        align: 'right',
      },
      {
        key: 'risk',
        header: 'Risk Classification',
        render: (row) => <StatusBadge label={PLANNING_FOCUS_RISK_LABELS[row.riskClassification]} tone={toneForPlanningFocusRisk(row.riskClassification)} />,
        align: 'center',
      },
    ],
    [],
  );

  const opportunityColumns = useMemo<DataTableColumn<BalancingOpportunity>[]>(
    () => [
      {
        key: 'movement',
        header: 'Candidate Movement (source → destination)',
        render: (row) => (
          <div className="er-movement">
            <span>{row.sourcePool.poolName}</span>
            <span className="er-movement__arrow" aria-hidden="true">
              →
            </span>
            <span>{row.destinationPool.poolName}</span>
          </div>
        ),
        sortAccessor: (row) => `${row.sourcePool.poolName} → ${row.destinationPool.poolName}`,
      },
      {
        key: 'potential',
        header: 'Gap Reduction Potential',
        render: (row) => <span className="er-figure er-figure--surplus">{formatGapReduction(row.gapReductionPotential)}</span>,
        sortAccessor: (row) => row.gapReductionPotential,
        align: 'right',
      },
    ],
    [],
  );

  return (
    <div className="er-page">
      <Link to="/executive-reporting" className="er-page__back">
        ← Back to Executive Reporting
      </Link>

      <header className="er-page__header">
        <h1 className="er-page__title">Workforce Report</h1>
        <p className="er-page__subtitle">
          Resource gap summary, workforce pressure distribution, planning-focus risks, and balancing opportunities —
          the planning engine's own four reads, bundled here as one exportable workforce management document. Every
          row below is a verbatim carry-through (see <Link to="/resource-planning">Resource Planning</Link> and{' '}
          <Link to="/resource-gap">Resource Gap</Link> for the full operational views these compose).
        </p>
      </header>

      {isLoading && <LoadingState label="Loading workforce report…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && envelope && report && (
        <>
          <p className="er-report-meta">
            Report type <code>{envelope.reportType}</code> · generated {formatGeneratedAt(envelope.generatedAt)}
          </p>

          {report.resourceGapSummary.totalPools === 0 ? (
            <EmptyState
              title="No employee pools to analyze"
              description="Once employee pools and active allocations exist, this report will summarize the organization's workforce position."
            />
          ) : (
            <>
              <section className="er-summary-grid" aria-label="Resource gap headline">
                <SummaryCard
                  label="Organization Status"
                  value={RESOURCE_GAP_STATUS_LABELS[report.resourceGapSummary.organization.status]}
                />
                <SummaryCard label="Total Pools" value={report.resourceGapSummary.totalPools.toLocaleString()} />
                <SummaryCard
                  label="Critical Shortage Pools"
                  value={report.resourceGapSummary.statusCounts.CRITICAL_SHORTAGE.toLocaleString()}
                />
                <SummaryCard
                  label="Headcount Gap"
                  value={`${report.resourceGapSummary.organization.gap.headcountGap.toLocaleString()} (${report.resourceGapSummary.organization.gap.headcountGapDirection.toLowerCase()})`}
                />
              </section>

              <section className="er-card" aria-label="Workforce pressure distribution">
                <h2 className="er-card__title">Workforce Pressure Distribution</h2>
                <p className="er-card__note">
                  Every pool's planning-attention verdict — a four-tier census, most-severe-first.
                </p>
                <ul className="er-bar-list">
                  {WORKFORCE_PRESSURE_LEVELS.map((pressure) => {
                    const count = report.pressureDistribution.pools.filter((pool) => pool.pressure === pressure).length;
                    return (
                      <li key={pressure} className="er-bar">
                        <div className="er-bar__heading">
                          <StatusBadge label={PRESSURE_LABELS[pressure]} tone={toneForWorkforcePressure(pressure)} />
                          <span className="er-bar__count">{count.toLocaleString()}</span>
                        </div>
                        <div className="er-bar__track">
                          <div
                            className="er-bar__fill"
                            style={{ width: `${widthPercent(count, report.pressureDistribution.pools.length)}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>

              {/* --- Printable analytics section — Phase 6.0 "Analytics Visualization Layer" --- */}
              <AnalyticsSection
                title="Workforce Pressure Distribution (Chart)"
                description="The same four-tier pressure census the bar list above tallies — by share of every pool in this report, in the same most-severe-first reading order and severity tones."
              >
                <DonutChart
                  data={pressureDistributionSlices}
                  centerLabel="Pools"
                  emptyTitle="No pools to chart"
                  emptyDescription="Once employee pools exist, their pressure mix will chart here."
                />
              </AnalyticsSection>

              <section className="er-card" aria-label="Workforce pressure by pool">
                <h2 className="er-card__title">Workforce Pressure by Pool</h2>
                <DataTable
                  columns={pressureColumns}
                  rows={report.pressureDistribution.pools}
                  getRowKey={(row) => row.poolId}
                  caption="Workforce pressure by pool"
                  emptyTitle="No pools to analyze"
                />
              </section>

              <section className="er-card" aria-label="Planning-focus risks">
                <h2 className="er-card__title">Planning-Focus Risks</h2>
                <p className="er-card__note">
                  Pools with an actual planning-focus shortfall — an escalation list, not a census (pools with no
                  shortfall do not appear).
                </p>
                {report.planningFocusRisks.pools.length === 0 ? (
                  <EmptyState
                    title="No planning-focus risks identified"
                    description="No pool currently carries a planning-focus employee shortfall."
                  />
                ) : (
                  <DataTable
                    columns={planningFocusColumns}
                    rows={report.planningFocusRisks.pools}
                    getRowKey={(row) => row.poolId}
                    caption="Planning-focus risks"
                    emptyTitle="No planning-focus risks identified"
                  />
                )}
              </section>

              <section className="er-card" aria-label="Balancing opportunities">
                <h2 className="er-card__title">Balancing Opportunities</h2>
                <p className="er-card__note">
                  Candidate surplus → shortage pool pairings ranked by gap-reduction potential — analysis only; no
                  transfer is created here.
                </p>
                {report.balancingOpportunities.opportunities.length === 0 ? (
                  <EmptyState
                    title="No balancing opportunities identified"
                    description="This analysis has not identified any plausible surplus → shortage pool pairings right now."
                  />
                ) : (
                  <DataTable
                    columns={opportunityColumns}
                    rows={report.balancingOpportunities.opportunities}
                    getRowKey={(row) => `${row.sourcePool.poolId}-${row.destinationPool.poolId}`}
                    caption="Balancing opportunities"
                    emptyTitle="No balancing opportunities identified"
                  />
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

export default WorkforceReportPage;
