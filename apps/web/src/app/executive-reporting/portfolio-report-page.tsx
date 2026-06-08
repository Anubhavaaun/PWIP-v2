import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AnalyticsSection,
  DonutChart,
  DonutChartSlice,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
  StatusBadgeTone,
  SummaryCard,
  toneForProjectStatus,
  toneForScheduleStressClassification,
  toneForWorkforcePressure,
} from '@pwip/command-components';
import {
  ExecutiveAlert,
  ExecutiveAlertSeverity,
  PROJECT_LIFECYCLE_STATUSES,
  ProjectLifecycleStatus,
  SCHEDULE_STRESS_CLASSIFICATIONS,
  ScheduleStressClassification,
  WORKFORCE_PRESSURE_LEVELS,
  WorkforcePressureLevel,
  useExecutiveReporting,
} from './executive-reporting-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './executive-reporting-page.css';

/**
 * PortfolioReportPage — `/executive-reporting/portfolio`
 * =============================================================================
 * Renders `GET /executive-reporting/portfolio` — the spec's Portfolio
 * Report: Project counts, Schedule stress distribution, Resource pressure
 * impact, and Executive alerts. Two of these sections are censuses this
 * layer itself builds by tallying already-persisted, already-classified rows
 * (`PortfolioProjectCensus`/`ScheduleStressCensus` — see those types' backend
 * headers for the "composition over already-classified rows, not new
 * derivation" framing, and the documented `NOT_CALCULATED` fold for projects
 * with no schedule-stress verdict to report); the other two are verbatim
 * carries (`PortfolioWorkforceContext` reframes `ResourcePlanningSummary`'s
 * pressure backdrop rather than inventing a project↔pool↔pressure join that
 * does not exist anywhere in this codebase — see `PortfolioWorkforceContext`'s
 * header for the confirmed absence; `executiveAlerts` is the SAME cross-domain
 * feed the front door surfaces, carried through verbatim because narrowing it
 * to "portfolio-relevant" would require that same nonexistent join).
 *
 * Census sections render as `er-bar-list`s (the SAME shape `ei-bar-list`/
 * `rp-bar-list` establish for "labelled row + proportional fill" censuses);
 * the alert feed renders as the SAME `er-alert-list` card shape
 * `ExecutiveSummaryReportPage` already establishes for this phase.
 * =============================================================================
 */

const PROJECT_STATUS_LABELS: Record<ProjectLifecycleStatus, string> = {
  DRAFT: 'Draft',
  PLANNED: 'Planned',
  ACTIVE: 'Active',
  ON_HOLD: 'On Hold',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

const SCHEDULE_STRESS_LABELS: Record<ScheduleStressClassification, string> = {
  ON_TRACK: 'On Track',
  LOW_RISK: 'Low Risk',
  MEDIUM_RISK: 'Medium Risk',
  HIGH_RISK: 'High Risk',
  NOT_CALCULATED: 'Not Calculated',
};

const PRESSURE_LABELS: Record<WorkforcePressureLevel, string> = {
  CRITICAL_PRESSURE: 'Critical Pressure',
  HIGH_PRESSURE: 'High Pressure',
  MEDIUM_PRESSURE: 'Medium Pressure',
  LOW_PRESSURE: 'Low Pressure',
};

const ALERT_SEVERITY_TONES: Record<ExecutiveAlertSeverity, StatusBadgeTone> = {
  CRITICAL: 'danger',
  WARNING: 'warning',
};

const ALERT_SEVERITY_LABELS: Record<ExecutiveAlertSeverity, string> = {
  CRITICAL: 'Critical',
  WARNING: 'Warning',
};

function toneForAlertSeverity(severity: ExecutiveAlertSeverity): StatusBadgeTone {
  return ALERT_SEVERITY_TONES[severity];
}

function alertCardClassName(alert: ExecutiveAlert): string {
  return alert.severity === 'CRITICAL' ? 'er-alert er-alert--critical' : 'er-alert er-alert--warning';
}

function formatGeneratedAt(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString();
}

function widthPercent(count: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.round((count / total) * 1000) / 10;
}

export function PortfolioReportPage() {
  const { fetchPortfolioReport } = useExecutiveReporting();
  const { data: envelope, isLoading, error } = useQueryResource(
    fetchPortfolioReport,
    'Unable to load the portfolio report right now.',
  );

  const report = envelope?.report ?? null;

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Printable analytics
   * sections" the spec names verbatim, reshaped from the EXACT same
   * `classificationCounts` tally the "Schedule Stress Distribution" bar-list
   * census just below already iterates (`SCHEDULE_STRESS_CLASSIFICATIONS`, in
   * the SAME healthiest-first order, restated verbatim — not recomputed),
   * toned via the SAME `toneForScheduleStressClassification` lookup that
   * list's `<StatusBadge>`s use. `NOT_CALCULATED` projects are excluded from
   * the ring (the SAME "no verdict to report" fact the bar-list's own
   * `<code>NOT_CALCULATED</code>` callout documents — a donut slice would
   * misrepresent "no verdict" as if it were itself a verdict on the same
   * footing as `ON_TRACK`/`HIGH_RISK`).
   */
  const scheduleStressDistributionSlices = useMemo<DonutChartSlice[]>(() => {
    if (!report) return [];
    return SCHEDULE_STRESS_CLASSIFICATIONS.filter((classification) => classification !== 'NOT_CALCULATED')
      .filter((classification) => report.scheduleStressDistribution.classificationCounts[classification] > 0)
      .map((classification) => ({
        id: classification,
        label: SCHEDULE_STRESS_LABELS[classification],
        value: report.scheduleStressDistribution.classificationCounts[classification],
        tone: toneForScheduleStressClassification(classification),
      }));
  }, [report]);

  return (
    <div className="er-page">
      <Link to="/executive-reporting" className="er-page__back">
        ← Back to Executive Reporting
      </Link>

      <header className="er-page__header">
        <h1 className="er-page__title">Portfolio Report</h1>
        <p className="er-page__subtitle">
          Project counts, schedule-stress distribution, resource-pressure context, and executive alerts — a
          portfolio-altitude census, paired with the organization's current workforce-pressure backdrop and the SAME
          cross-domain alert feed{' '}
          <Link to="/executive-intelligence/alerts">Cross-Domain Alerts</Link> surfaces, carried through verbatim —{' '}
          <StatusBadge label="Critical" tone="danger" /> first.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading portfolio report…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && envelope && report && (
        <>
          <p className="er-report-meta">
            Report type <code>{envelope.reportType}</code> · generated {formatGeneratedAt(envelope.generatedAt)}
          </p>

          {report.projectCounts.totalProjects === 0 ? (
            <EmptyState
              title="No projects to analyze"
              description="Once projects exist, this report will summarize the portfolio's lifecycle status, schedule-stress distribution, and surrounding workforce-pressure context."
            />
          ) : (
            <>
              <section className="er-summary-grid" aria-label="Portfolio headline">
                <SummaryCard label="Total Projects" value={report.projectCounts.totalProjects.toLocaleString()} />
                <SummaryCard
                  label="Active Projects"
                  value={report.projectCounts.statusCounts.ACTIVE.toLocaleString()}
                />
                <SummaryCard
                  label="High Schedule-Stress Risk"
                  value={report.scheduleStressDistribution.classificationCounts.HIGH_RISK.toLocaleString()}
                />
                <SummaryCard
                  label="Critical Workforce Pressure"
                  value={report.resourcePressureContext.totalCriticalPools.toLocaleString()}
                />
              </section>

              <section className="er-card" aria-label="Project counts by lifecycle status">
                <h2 className="er-card__title">Project Counts by Lifecycle Status</h2>
                <p className="er-card__note">
                  Every active project, tallied by its current lifecycle status — a census, in lifecycle order (there
                  is no "most severe" project status).
                </p>
                <ul className="er-bar-list">
                  {PROJECT_LIFECYCLE_STATUSES.map((status) => {
                    const count = report.projectCounts.statusCounts[status];
                    return (
                      <li key={status} className="er-bar">
                        <div className="er-bar__heading">
                          <StatusBadge label={PROJECT_STATUS_LABELS[status]} tone={toneForProjectStatus(status)} />
                          <span className="er-bar__count">{count.toLocaleString()}</span>
                        </div>
                        <div className="er-bar__track">
                          <div
                            className="er-bar__fill"
                            style={{ width: `${widthPercent(count, report.projectCounts.totalProjects)}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="er-card" aria-label="Schedule stress distribution">
                <h2 className="er-card__title">Schedule Stress Distribution</h2>
                <p className="er-card__note">
                  Every active project's already-calculated schedule-stress classification, healthiest first.{' '}
                  <code>NOT_CALCULATED</code> covers BOTH "no metric has ever been computed for this project" and "a
                  metric exists but found no milestones to score" — both are, from this census's vantage point, the
                  same observable fact: no schedule-stress verdict to report.
                </p>
                <ul className="er-bar-list">
                  {SCHEDULE_STRESS_CLASSIFICATIONS.map((classification) => {
                    const count = report.scheduleStressDistribution.classificationCounts[classification];
                    return (
                      <li key={classification} className="er-bar">
                        <div className="er-bar__heading">
                          <StatusBadge
                            label={SCHEDULE_STRESS_LABELS[classification]}
                            tone={toneForScheduleStressClassification(classification)}
                          />
                          <span className="er-bar__count">{count.toLocaleString()}</span>
                        </div>
                        <div className="er-bar__track">
                          <div
                            className="er-bar__fill"
                            style={{ width: `${widthPercent(count, report.scheduleStressDistribution.totalProjects)}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>

              {/* --- Printable analytics section — Phase 6.0 "Analytics Visualization Layer" --- */}
              <AnalyticsSection
                title="Schedule Stress Distribution (Chart)"
                description="The same already-calculated classification census the bar list above tallies — by share of every project with a verdict to report (Not Calculated projects are excluded; a slice would misrepresent 'no verdict' as a verdict)."
              >
                <DonutChart
                  data={scheduleStressDistributionSlices}
                  centerLabel="Projects"
                  emptyTitle="No schedule-stress verdicts to chart"
                  emptyDescription="Once a project's schedule-stress metric is calculated, its classification will chart here."
                />
              </AnalyticsSection>

              <section className="er-card" aria-label="Resource pressure context">
                <h2 className="er-card__title">Resource Pressure Context</h2>
                <p className="er-card__note">
                  The organization-wide workforce-pressure backdrop the portfolio is currently delivering against —
                  not a derived per-project "impact" score (no project↔pool↔pressure join exists anywhere in this
                  codebase; see <Link to="/resource-planning/pressure">Workforce Pressure</Link> for the full,
                  pool-level census this context is drawn from).
                </p>
                <ul className="er-bar-list">
                  {WORKFORCE_PRESSURE_LEVELS.map((pressure) => {
                    const count = report.resourcePressureContext.pressureCounts[pressure];
                    const total = WORKFORCE_PRESSURE_LEVELS.reduce(
                      (sum, level) => sum + report.resourcePressureContext.pressureCounts[level],
                      0,
                    );
                    return (
                      <li key={pressure} className="er-bar">
                        <div className="er-bar__heading">
                          <StatusBadge label={PRESSURE_LABELS[pressure]} tone={toneForWorkforcePressure(pressure)} />
                          <span className="er-bar__count">{count.toLocaleString()}</span>
                        </div>
                        <div className="er-bar__track">
                          <div className="er-bar__fill" style={{ width: `${widthPercent(count, total)}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="er-card" aria-label="Executive alerts">
                <h2 className="er-card__title">Executive Alerts</h2>
                <p className="er-card__note">
                  The SAME cross-domain escalation feed the Executive Intelligence front door surfaces, carried
                  through verbatim — {report.executiveAlerts.totalCritical.toLocaleString()} critical and{' '}
                  {report.executiveAlerts.totalWarning.toLocaleString()} warning alert(s) currently open
                  organization-wide.
                </p>
                {report.executiveAlerts.alerts.length === 0 ? (
                  <EmptyState
                    title="No open alerts"
                    description="No pool currently meets any cross-domain alert condition — the organization carries no critical or warning escalations right now."
                  />
                ) : (
                  <ul className="er-alert-list" aria-label="Open cross-domain alerts">
                    {report.executiveAlerts.alerts.map((alert, index) => (
                      <li key={`${alert.domain}-${alert.poolId}-${index}`} className={alertCardClassName(alert)}>
                        <div className="er-alert__heading">
                          <h3 className="er-alert__title">{alert.title}</h3>
                          <StatusBadge label={ALERT_SEVERITY_LABELS[alert.severity]} tone={toneForAlertSeverity(alert.severity)} />
                        </div>
                        <p className="er-alert__description">{alert.description}</p>
                        <p className="er-alert__meta">
                          {alert.poolName} ({alert.poolCode})
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

export default PortfolioReportPage;
