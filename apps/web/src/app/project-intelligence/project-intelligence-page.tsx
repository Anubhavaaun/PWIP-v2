import { useCallback, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AnalyticsSection,
  BarComparisonChart,
  BarComparisonEntry,
  DonutChart,
  DonutChartSlice,
  EmptyState,
  ErrorState,
  HealthGauge,
  HealthGaugeLevel,
  LoadingState,
  StatusBadge,
  SummaryCard,
  toneForMilestoneStatus,
  toneForProjectStatus,
  toneForScheduleStressClassification,
} from '@pwip/command-components';
import {
  IntelligenceFinancial,
  IntelligenceLifecycleTransition,
  IntelligenceMilestone,
  IntelligenceScheduleMetric,
  ProjectIntelligenceSummary,
  useProjectIntelligence,
} from './project-intelligence-context';
import { ExportActions } from '../layout/export-actions';
import { useQueryResource } from '../organization-query/use-query-resource';
import './project-intelligence-page.css';

/**
 * ProjectIntelligencePage — `/organization/projects/:projectId/intelligence`
 * =============================================================================
 * Renders `GET /organization/projects/:projectId/intelligence-summary` (Phase
 * 2.5's composed "Project Intelligence" aggregate) as a single project's
 * at-a-glance command surface — assembling, in one view, every read-side
 * capability Phases 2.1–2.4 spent four phases building independently:
 * financial health (with variance), the milestone schedule, the permanent
 * lifecycle trail, and the calculated schedule-stress figure.
 *
 * === Why this page looks the way it does ===
 * Per the user's explicit design direction, this page is deliberately
 * "noticeably more polished" than the CRUD-table-oriented Organization Query
 * pages it sits alongside (`ProjectStaffingPage` et al. — see that page's own
 * header for the table-first shape this one departs from): card-based
 * sections, `<SummaryCard>` headline metrics, a lifecycle TIMELINE rather
 * than a table of rows, `<StatusBadge>`s throughout, and dashboard-feeling
 * spacing — establishing, not yet generalizing, the visual direction later
 * UI-modernization work will extend to the rest of the application. One
 * project, rendered the way an "intelligence platform" should render it.
 *
 * Every figure rendered here is exactly what its OWNING service computed —
 * see `ProjectIntelligenceSummary`'s header for the full "this page introduces
 * no derived figures of its own" guarantee this component is built to honour.
 * The only "computation" happening below `formatCurrency`/`formatDate`/
 * `formatPercent` — pure presentation formatting, never business logic.
 * =============================================================================
 */

function formatDate(value: string | null): string {
  if (!value) {
    return '—';
  }
  return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Pre-formats a `Prisma.Decimal`-as-string monetary figure for display — `null`/unparseable values render as "—", never "NaN" or "null". `currency` is prefixed verbatim (a service-owned code, e.g. `"INR"` — not localized into a symbol, the same "don't guess at formatting rules across wildly different shapes" posture `<SummaryCard>`'s header documents for its own `value` prop). */
function formatCurrency(value: string | null, currency: string): string {
  if (value === null) {
    return '—';
  }
  const numeric = Number(value);
  if (Number.isNaN(numeric)) {
    return '—';
  }
  return `${currency} ${numeric.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** The chart-axis counterpart to `formatCurrency` — same `"<currency> <number>"` shape, minus the decimal places a compact axis tick has no room for (the figure is still exact; only its DISPLAY precision narrows, the same "caller formats for the surface it renders on" latitude `<SummaryCard>`'s `value` documents). Takes a plain `number` because `<BarComparisonChart>` plots numeric `value`s, not the `Prisma.Decimal`-as-string wire shape `formatCurrency` exists to parse. */
function formatCurrencyAxisValue(value: number, currency: string): string {
  return `${currency} ${value.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function formatPercent(value: number | null): string {
  if (value === null) {
    return '—';
  }
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function formatScore(value: string | null): string {
  if (value === null) {
    return '—';
  }
  const numeric = Number(value);
  return Number.isNaN(numeric) ? '—' : numeric.toFixed(2);
}

/**
 * Translates `IntelligenceScheduleMetric.classification` into the canonical
 * `<HealthGauge>` four-tier vocabulary — a pure relabeling of a verdict the
 * `CalculatedMetricsService` already reached, the SAME "closed vocabulary in,
 * closed vocabulary out" shape `healthLevelForResourceGap` applies on
 * `DashboardHome` (see that function's header). Mirrors
 * `toneForScheduleStressClassification`'s identical `positive → info →
 * warning → danger` gradient one-for-one: `ON_TRACK` ⇒ `healthy`, `LOW_RISK`
 * ⇒ `watch`, `MEDIUM_RISK` ⇒ `risk`, `HIGH_RISK` ⇒ `critical`.
 */
function healthGaugeLevelForScheduleStress(classification: string | null): HealthGaugeLevel {
  switch (classification?.toUpperCase()) {
    case 'ON_TRACK':
      return 'healthy';
    case 'LOW_RISK':
      return 'watch';
    case 'MEDIUM_RISK':
      return 'risk';
    case 'HIGH_RISK':
      return 'critical';
    default:
      return 'watch';
  }
}

function describeMilestoneTiming(milestone: IntelligenceMilestone): string {
  if (milestone.actualDate) {
    return `Planned ${formatDate(milestone.plannedDate)} · Actual ${formatDate(milestone.actualDate)}`;
  }
  return `Planned ${formatDate(milestone.plannedDate)} · Not yet actualized`;
}

function buildSummaryCards(summary: ProjectIntelligenceSummary): { label: string; value: string; description?: string; tone?: 'positive' | 'warning' | 'danger' | 'info' | 'neutral' }[] {
  const { project, financial, milestones, scheduleMetric } = summary;

  const completedMilestones = milestones.filter((m) => m.status === 'COMPLETED').length;

  const cards: { label: string; value: string; description?: string }[] = [
    {
      label: 'Project Value',
      value: formatCurrency(project.projectValue, financial?.currency ?? 'INR'),
      description: `${project.code} · ${project.status}`,
    },
    {
      label: 'Budget Variance',
      value: financial ? formatCurrency(financial.variance, financial.currency) : '—',
      description: financial
        ? `${formatPercent(financial.variancePercent)} vs. budgeted ${formatCurrency(financial.budgetedCost, financial.currency)}`
        : 'No financial record yet',
    },
    {
      label: 'Schedule Stress',
      value: scheduleMetric ? formatScore(scheduleMetric.scheduleStressScore) : '—',
      description: scheduleMetric
        ? `${scheduleMetric.classification?.replace('_', ' ')} · as of ${formatDate(scheduleMetric.calculatedAt)}`
        : 'Not yet calculated',
    },
    {
      label: 'Milestones',
      value: `${completedMilestones} / ${milestones.length}`,
      description: milestones.length === 0 ? 'No milestones recorded' : 'completed',
    },
  ];

  return cards;
}

function FinancialCard({ financial }: { financial: IntelligenceFinancial | null }) {
  if (!financial) {
    return (
      <section className="pi-card" aria-label="Financial summary">
        <h2 className="pi-card__title">Financial</h2>
        <EmptyState title="No financial record yet" description="This project has not had a financial record created." />
      </section>
    );
  }

  return (
    <section className="pi-card" aria-label="Financial summary">
      <header className="pi-card__header">
        <h2 className="pi-card__title">Financial</h2>
        <StatusBadge label={financial.status} tone={toneForProjectStatus(financial.status)} />
      </header>
      <dl className="pi-fact-grid">
        <div className="pi-fact">
          <dt>Budgeted Cost</dt>
          <dd>{formatCurrency(financial.budgetedCost, financial.currency)}</dd>
        </div>
        <div className="pi-fact">
          <dt>Actual Cost</dt>
          <dd>{formatCurrency(financial.actualCost, financial.currency)}</dd>
        </div>
        <div className="pi-fact">
          <dt>Contract Value</dt>
          <dd>{formatCurrency(financial.contractValue, financial.currency)}</dd>
        </div>
        <div className="pi-fact">
          <dt>Variance</dt>
          <dd>
            {formatCurrency(financial.variance, financial.currency)}
            {financial.variancePercent !== null && (
              <span className="pi-fact__suffix"> ({formatPercent(financial.variancePercent)})</span>
            )}
          </dd>
        </div>
      </dl>
      {financial.varianceNotes && <p className="pi-card__note">{financial.varianceNotes}</p>}
    </section>
  );
}

function ScheduleStressCard({ scheduleMetric }: { scheduleMetric: IntelligenceScheduleMetric | null }) {
  if (!scheduleMetric) {
    return (
      <section className="pi-card" aria-label="Schedule stress summary">
        <h2 className="pi-card__title">Schedule Stress</h2>
        <EmptyState
          title="Not yet calculated"
          description="This project's schedule stress has not been calculated yet."
        />
      </section>
    );
  }

  return (
    <section className="pi-card" aria-label="Schedule stress summary">
      <header className="pi-card__header">
        <h2 className="pi-card__title">Schedule Stress</h2>
        {scheduleMetric.classification && (
          <StatusBadge
            label={scheduleMetric.classification.replace('_', ' ')}
            tone={toneForScheduleStressClassification(scheduleMetric.classification)}
          />
        )}
      </header>
      <dl className="pi-fact-grid">
        <div className="pi-fact">
          <dt>Stress Score</dt>
          <dd>{formatScore(scheduleMetric.scheduleStressScore)}</dd>
        </div>
        <div className="pi-fact">
          <dt>Total Milestones</dt>
          <dd>{scheduleMetric.totalMilestones}</dd>
        </div>
        <div className="pi-fact">
          <dt>Delayed Days</dt>
          <dd>{scheduleMetric.totalDelayedDays}</dd>
        </div>
        <div className="pi-fact">
          <dt>Overdue Days</dt>
          <dd>{scheduleMetric.totalOverdueDays}</dd>
        </div>
      </dl>
      <p className="pi-card__note">Calculated {formatDateTime(scheduleMetric.calculatedAt)}</p>
    </section>
  );
}

function MilestonesCard({ milestones }: { milestones: IntelligenceMilestone[] }) {
  return (
    <section className="pi-card" aria-label="Milestones">
      <header className="pi-card__header">
        <h2 className="pi-card__title">Milestones</h2>
        <span className="pi-card__count">{milestones.length}</span>
      </header>
      {milestones.length === 0 ? (
        <EmptyState title="No milestones recorded" description="This project has no schedule milestones yet." />
      ) : (
        <ol className="pi-milestone-list">
          {milestones.map((milestone) => (
            <li key={milestone.id} className="pi-milestone">
              <span className="pi-milestone__sequence" aria-hidden="true">
                {milestone.sequence}
              </span>
              <div className="pi-milestone__body">
                <div className="pi-milestone__heading">
                  <span className="pi-milestone__title">{milestone.title}</span>
                  <StatusBadge label={milestone.status} tone={toneForMilestoneStatus(milestone.status)} />
                </div>
                <span className="pi-milestone__timing">{describeMilestoneTiming(milestone)}</span>
                {milestone.description && <p className="pi-milestone__description">{milestone.description}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function LifecycleTimelineCard({ history }: { history: IntelligenceLifecycleTransition[] }) {
  return (
    <section className="pi-card" aria-label="Lifecycle history">
      <header className="pi-card__header">
        <h2 className="pi-card__title">Lifecycle History</h2>
        <span className="pi-card__count">{history.length}</span>
      </header>
      {history.length === 0 ? (
        <EmptyState title="No transitions yet" description="This project has never moved between lifecycle states." />
      ) : (
        <ol className="pi-timeline">
          {history.map((transition) => (
            <li key={transition.id} className="pi-timeline__entry">
              <span className="pi-timeline__marker" aria-hidden="true" />
              <div className="pi-timeline__body">
                <div className="pi-timeline__heading">
                  <StatusBadge label={transition.fromStatus} tone={toneForProjectStatus(transition.fromStatus)} />
                  <span className="pi-timeline__arrow" aria-hidden="true">
                    →
                  </span>
                  <StatusBadge label={transition.toStatus} tone={toneForProjectStatus(transition.toStatus)} />
                </div>
                <span className="pi-timeline__meta">
                  {formatDateTime(transition.transitionedAt)} · {transition.actorUsername}
                </span>
                {transition.reason && <p className="pi-timeline__reason">“{transition.reason}”</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function ProjectIntelligencePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { fetchProjectIntelligence } = useProjectIntelligence();

  const load = useCallback(() => {
    if (!projectId) {
      return Promise.reject(new Error('No project selected.'));
    }
    return fetchProjectIntelligence(projectId);
  }, [fetchProjectIntelligence, projectId]);

  const { data, isLoading, error } = useQueryResource(load, 'Unable to load project intelligence right now.');

  const summaryCards = useMemo(() => (data ? buildSummaryCards(data) : []), [data]);

  /**
   * Phase 6.0 "Analytics Visualization Layer" — chart-ready transforms of the
   * SAME `ProjectIntelligenceSummary` this page already renders as cards/
   * lists/timelines above. Each derivation is a presentational reshaping
   * only: a status tally (the identical "count rows by their own status
   * field" shape `ResourceGapSummary.statusCounts` computes server-side,
   * performed here client-side ONLY for chart geometry — the counts a
   * reviewer could equally reach by counting `<StatusBadge>`s in the
   * Milestones list above), a closed-vocabulary relabeling (the SAME
   * `healthGaugeLevelForScheduleStress` gradient `toneForScheduleStressClassification`
   * already draws), and a label/value pairing of the financial record's own
   * `budgetedCost`/`actualCost` fields, colored by the SAME `variance` sign
   * the Financial card's own suffix already displays. No business figure is
   * recomputed; every number plotted below is read verbatim from `data`.
   */
  const milestoneProgressSlices = useMemo<DonutChartSlice[]>(() => {
    if (!data || data.milestones.length === 0) return [];
    const counts = new Map<string, number>();
    for (const milestone of data.milestones) {
      counts.set(milestone.status, (counts.get(milestone.status) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([status, count]) => ({
      id: status,
      label: status.replace(/_/g, ' '),
      value: count,
      tone: toneForMilestoneStatus(status),
    }));
  }, [data]);

  const budgetComparisonEntries = useMemo<BarComparisonEntry[]>(() => {
    if (!data?.financial) return [];
    const { financial } = data;
    const budgeted = Number(financial.budgetedCost);
    if (Number.isNaN(budgeted)) return [];

    const entries: BarComparisonEntry[] = [
      { id: 'budgeted', label: 'Budgeted Cost', value: budgeted, tone: 'accent' },
    ];

    if (financial.actualCost !== null) {
      const actual = Number(financial.actualCost);
      if (!Number.isNaN(actual)) {
        const overBudget = financial.variance !== null && Number(financial.variance) > 0;
        entries.push({ id: 'actual', label: 'Actual Cost', value: actual, tone: overBudget ? 'danger' : 'positive' });
      }
    }

    if (financial.contractValue !== null) {
      const contract = Number(financial.contractValue);
      if (!Number.isNaN(contract)) {
        entries.push({ id: 'contract', label: 'Contract Value', value: contract, tone: 'info' });
      }
    }

    return entries;
  }, [data]);

  const budgetCurrency = data?.financial?.currency ?? 'INR';

  return (
    <div className="pi-page">
      <Link to="/organization/project-staffing" className="pi-page__back">
        ← Back to Project Staffing
      </Link>

      {isLoading && <LoadingState label="Loading project intelligence…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && (
        <>
          <header className="pi-page__header">
            <div className="pi-page__header-row">
              <div>
                <div className="pi-page__heading">
                  <h1 className="pi-page__title">{data.project.name}</h1>
                  <StatusBadge label={data.project.status} tone={toneForProjectStatus(data.project.status)} />
                </div>
                <p className="pi-page__subtitle">
                  {data.project.code}
                  {data.project.description ? ` · ${data.project.description}` : ''}
                </p>
                <p className="pi-page__meta">
                  Planned {formatDate(data.project.plannedStartDate)} – {formatDate(data.project.plannedEndDate)}
                  {data.project.actualEndDate ? ` · Completed ${formatDate(data.project.actualEndDate)}` : ''}
                </p>
              </div>
              <ExportActions label="Project Intelligence" />
            </div>
          </header>

          <section className="pi-summary-grid" aria-label="Headline metrics">
            {summaryCards.map((card) => (
              <SummaryCard key={card.label} label={card.label} value={card.value} description={card.description} />
            ))}
          </section>

          <div className="pi-card-grid">
            <FinancialCard financial={data.financial} />
            <ScheduleStressCard scheduleMetric={data.scheduleMetric} />
          </div>

          {/* --- Visual insights — Phase 6.0 "Analytics Visualization Layer" --- */}
          <div className="pi-card-grid" aria-label="Visual insights">
            <AnalyticsSection
              title="Milestone Progress"
              description="The same milestone roster below, by status — how much of the schedule is done, in motion, delayed, or abandoned."
            >
              <DonutChart
                data={milestoneProgressSlices}
                centerLabel="Milestones"
                emptyTitle="No milestones to chart"
                emptyDescription="Once this project records schedule milestones, their status mix will chart here."
              />
            </AnalyticsSection>

            <AnalyticsSection
              title="Schedule Stress"
              description="The same calculated classification the card beside it badges — translated onto the shared healthy → watch → at risk → critical scale."
            >
              {data.scheduleMetric ? (
                <HealthGauge
                  level={healthGaugeLevelForScheduleStress(data.scheduleMetric.classification)}
                  label="Schedule Stress"
                  description={`${data.scheduleMetric.classification?.replace(/_/g, ' ') ?? 'Unclassified'} · stress score ${formatScore(
                    data.scheduleMetric.scheduleStressScore,
                  )} · ${data.scheduleMetric.totalDelayedDays.toLocaleString()} delayed / ${data.scheduleMetric.totalOverdueDays.toLocaleString()} overdue day(s) across ${data.scheduleMetric.totalMilestones.toLocaleString()} milestone(s)`}
                />
              ) : (
                <EmptyState title="Not yet calculated" description="This project's schedule stress has not been calculated yet." />
              )}
            </AnalyticsSection>

            <AnalyticsSection
              title="Budget Variance"
              description="Budgeted cost against what has actually been incurred (and the contracted value, where recorded) — the same figures the Financial card details, colored by the same over/under-budget read its variance suffix already gives."
            >
              {budgetComparisonEntries.length > 0 ? (
                <BarComparisonChart
                  data={budgetComparisonEntries}
                  layout="horizontal"
                  valueFormatter={(value) => formatCurrencyAxisValue(value, budgetCurrency)}
                  emptyTitle="No financial figures to compare yet"
                  emptyDescription="Once this project carries a budgeted cost, its variance will chart here."
                />
              ) : (
                <EmptyState title="No financial record yet" description="This project has not had a financial record created." />
              )}
            </AnalyticsSection>
          </div>

          <MilestonesCard milestones={data.milestones} />
          <LifecycleTimelineCard history={data.lifecycleHistory} />
        </>
      )}
    </div>
  );
}

export default ProjectIntelligencePage;
