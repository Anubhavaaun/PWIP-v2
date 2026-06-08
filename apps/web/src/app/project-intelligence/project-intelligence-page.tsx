import { useCallback, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  EmptyState,
  ErrorState,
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

          <MilestonesCard milestones={data.milestones} />
          <LifecycleTimelineCard history={data.lifecycleHistory} />
        </>
      )}
    </div>
  );
}

export default ProjectIntelligencePage;
