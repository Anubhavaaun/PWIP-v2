import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AnalyticsSection, EmptyState, ErrorState, HealthGauge, HealthGaugeLevel, LoadingState, StatusBadge, StatusBadgeTone, SummaryCard } from '@pwip/command-components';
import {
  ExecutiveAlert,
  ExecutiveAlertSeverity,
  ExecutiveSummaryReport,
  ResourceGapStatus,
  useExecutiveReporting,
} from './executive-reporting-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './executive-reporting-page.css';

/**
 * ExecutiveSummaryReportPage — `/executive-reporting/executive-summary`
 * =============================================================================
 * Renders `GET /executive-reporting/executive-summary` — the spec's front-
 * door management bundle: Organization overview, Portfolio health, Workforce
 * health, Transfer performance, and Critical alerts, one organization-wide
 * headline per named section, exactly as `ExecutiveSummaryReport` carried
 * them through (see that type's backend header — every figure here is a
 * verbatim carry or a documented, bounded selection from an already-computed
 * sibling read; nothing is recomputed for this view).
 *
 * Reads as `ExecutiveDashboardPage`'s report-shaped sibling: the SAME
 * `<SummaryCard>` headline row this whole phase already establishes for "one
 * card per composed domain," PLUS the one thing a dashboard never shows and
 * an exportable report must — its own provenance (`generatedAt`, rendered as
 * `.er-report-meta`, the "when was this document produced" line every report
 * view in this phase carries; see `ExecutiveReportEnvelope`'s header for why
 * that timestamp exists at all: an exported document needs to say when it was
 * generated).
 * =============================================================================
 */

const RESOURCE_GAP_STATUS_LABELS: Record<ResourceGapStatus, string> = {
  CRITICAL_SHORTAGE: 'Critical Shortage',
  SHORTAGE: 'Shortage',
  BALANCED: 'Balanced',
  SURPLUS: 'Surplus',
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

function formatPercent(value: number): string {
  return `${(Math.round(value * 10) / 10).toLocaleString()}%`;
}

function formatApprovalRate(value: number | null): string {
  if (value === null) {
    return 'No decided requests yet';
  }
  return `${(Math.round(value * 1000) / 10).toLocaleString()}% approved`;
}

function formatApprovalTime(value: number | null): string {
  if (value === null) {
    return 'No approved requests yet';
  }
  const rounded = Math.round(value * 10) / 10;
  return `${rounded.toLocaleString()} ${rounded === 1 ? 'day' : 'days'} average to approve`;
}

function formatGeneratedAt(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString();
}

/**
 * Phase 6.0 "Analytics Visualization Layer" — the SAME one-to-one severity-
 * gradient relabelling `healthGaugeLevelForResourceGapStatus` documents on
 * `ExecutiveDashboardPage` (`positive → healthy`, `info → watch`,
 * `warning → risk`, `danger → critical` — restating `toneForResourceGapStatus`'s
 * own documented four-tier gradient in the closed `HealthGaugeLevel` register
 * a gauge needs), kept as a small, page-local duplicate rather than exported
 * — the SAME "small, intentional, page-local duplication when a mapping has
 * exactly one consumer" judgment `ExecutiveAlertsPage`'s own header documents
 * for `toneForAlertSeverity`/`ALERT_SEVERITY_TONES`. No new threshold is
 * invented; `organizationStatus` is the engine's own closed verdict.
 */
function healthGaugeLevelForResourceGapStatus(status: ResourceGapStatus): HealthGaugeLevel {
  if (status === 'BALANCED') return 'healthy';
  if (status === 'SURPLUS') return 'watch';
  if (status === 'SHORTAGE') return 'risk';
  return 'critical';
}

interface SummaryCardSpec {
  label: string;
  value: string;
  description?: string;
}

function buildSummaryCards(report: ExecutiveSummaryReport): SummaryCardSpec[] {
  const { organizationOverview, portfolioHealth, workforceHealth, transferPerformance, criticalAlerts } = report;
  return [
    {
      label: 'Organization',
      value: `${organizationOverview.totalEmployees.toLocaleString()} employees · ${organizationOverview.totalPools.toLocaleString()} pools`,
      description: `${formatPercent(organizationOverview.utilizationPercent)} average utilization`,
    },
    {
      label: 'Portfolio',
      value: `${portfolioHealth.projectCounts.totalProjects.toLocaleString()} active project(s)`,
      description: `${portfolioHealth.scheduleStressDistribution.classificationCounts.HIGH_RISK.toLocaleString()} at high schedule-stress risk`,
    },
    {
      label: 'Workforce',
      value: RESOURCE_GAP_STATUS_LABELS[workforceHealth.resourceGap.organizationStatus],
      description: `${workforceHealth.planning.totalCriticalPools.toLocaleString()} critical · ${workforceHealth.planning.totalPlanningFocusShortages.toLocaleString()} planning-focus shortage(s)`,
    },
    {
      label: 'Transfers',
      value: `${transferPerformance.activeRequests.toLocaleString()} active of ${transferPerformance.totalRequests.toLocaleString()} total`,
      description: `${formatApprovalRate(transferPerformance.approvalRate)} · ${formatApprovalTime(transferPerformance.averageApprovalTimeDays)}`,
    },
    {
      label: 'Critical Alerts',
      value: `${criticalAlerts.totalCritical.toLocaleString()} critical · ${criticalAlerts.totalWarning.toLocaleString()} warning`,
      description: 'Cross-domain escalation feed — see the full list below',
    },
  ];
}

export function ExecutiveSummaryReportPage() {
  const { fetchExecutiveSummaryReport } = useExecutiveReporting();
  const { data: envelope, isLoading, error } = useQueryResource(
    fetchExecutiveSummaryReport,
    'Unable to load the executive summary report right now.',
  );

  const report = envelope?.report ?? null;
  const summaryCards = useMemo(() => (report ? buildSummaryCards(report) : []), [report]);

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Executive scorecard" the
   * spec names verbatim, read through the SAME organization-wide workforce
   * verdict the "Workforce" `<SummaryCard>` above already headlines
   * (`RESOURCE_GAP_STATUS_LABELS[workforceHealth.resourceGap.organizationStatus]`
   * — restated here, not recomputed; see that card's own `buildSummaryCards`
   * entry a few lines up). `<HealthGauge>` deliberately receives no `score`
   * prop — `organizationStatus` is a closed four-value classification, not a
   * 0-100 reading, the SAME "let the level and description carry the read"
   * choice this report's sibling `ExecutiveDashboardPage` documents for its
   * own "Organization Health" gauge one layer in.
   */
  const workforceScorecardLevel = useMemo<HealthGaugeLevel | null>(
    () => (report ? healthGaugeLevelForResourceGapStatus(report.workforceHealth.resourceGap.organizationStatus) : null),
    [report],
  );

  return (
    <div className="er-page">
      <Link to="/executive-reporting" className="er-page__back">
        ← Back to Executive Reporting
      </Link>

      <header className="er-page__header">
        <h1 className="er-page__title">Executive Summary Report</h1>
        <p className="er-page__subtitle">
          The spec's front-door management bundle — Organization overview, Portfolio health, Workforce health,
          Transfer performance, and Critical alerts — one organization-wide headline per section, composed entirely
          from already-computed sibling reads (see <Link to="/executive-intelligence">Executive Intelligence</Link>{' '}
          for the full breakdown behind each figure). This document is the entire JSON export: persist this same
          response body to share it as a point-in-time record.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading executive summary report…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && envelope && report && (
        <>
          <p className="er-report-meta">
            Report type <code>{envelope.reportType}</code> · generated {formatGeneratedAt(envelope.generatedAt)}
          </p>

          {report.organizationOverview.totalPools === 0 ? (
            <EmptyState
              title="No employee pools to analyze"
              description="Once employee pools, projects, and transfer requests exist, this report will summarize the organization's executive position."
            />
          ) : (
            <section className="er-summary-grid" aria-label="Executive summary headline">
              {summaryCards.map((card) => (
                <SummaryCard key={card.label} label={card.label} value={card.value} description={card.description} />
              ))}
            </section>
          )}

          {workforceScorecardLevel && (
            <>
              {/* --- Executive scorecard — Phase 6.0 "Analytics Visualization Layer" --- */}
              <AnalyticsSection
                title="Executive Scorecard"
                description="The same organization-wide workforce verdict the 'Workforce' card above headlines — read as an at-a-glance scorecard gauge, from healthy (balanced or in surplus) through critical (the most severe gap the engine can classify)."
              >
                <HealthGauge
                  level={workforceScorecardLevel}
                  label={RESOURCE_GAP_STATUS_LABELS[report.workforceHealth.resourceGap.organizationStatus]}
                  description={`Organization-wide resource-gap status: ${RESOURCE_GAP_STATUS_LABELS[report.workforceHealth.resourceGap.organizationStatus]} — ${report.workforceHealth.planning.totalCriticalPools.toLocaleString()} critical pool(s), ${report.workforceHealth.planning.totalPlanningFocusShortages.toLocaleString()} planning-focus shortage(s).`}
                />
              </AnalyticsSection>
            </>
          )}

          <section className="er-card" aria-label="Critical alerts">
            <h2 className="er-card__title">Critical Alerts</h2>
            <p className="er-card__note">
              The highest-priority cut of the cross-domain escalation feed — <code>CRITICAL</code> first, bounded to
              the top entries this report carries (see{' '}
              <Link to="/executive-intelligence/alerts">Cross-Domain Alerts</Link> for the full, unbounded feed).
              {report.criticalAlerts.totalCritical.toLocaleString()} critical and{' '}
              {report.criticalAlerts.totalWarning.toLocaleString()} warning alert(s) are currently open
              organization-wide.
            </p>
            {report.criticalAlerts.topAlerts.length === 0 ? (
              <EmptyState
                title="No open alerts"
                description="No pool currently meets any cross-domain alert condition — the organization carries no critical or warning escalations right now."
              />
            ) : (
              <ul className="er-alert-list" aria-label="Top alerts">
                {report.criticalAlerts.topAlerts.map((alert, index) => (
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
    </div>
  );
}

export default ExecutiveSummaryReportPage;
