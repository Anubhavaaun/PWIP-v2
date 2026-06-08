import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AnalyticsSection, DonutChart, DonutChartSlice, EmptyState, ErrorState, LoadingState, StatusBadge, StatusBadgeTone, SummaryCard } from '@pwip/command-components';
import { ExecutiveAlert, ExecutiveAlertSeverity, useExecutiveIntelligence } from './executive-intelligence-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './executive-intelligence-page.css';

/**
 * ExecutiveAlertsPage — `/executive-intelligence/alerts`
 * =============================================================================
 * Renders `GET /executive-intelligence/alerts` — the spec's cross-domain
 * escalation feed: every currently-open alert from Resource Gap, Workforce
 * Pressure, and Planning-Focus Risk, `CRITICAL` first, alongside a zero-filled
 * `{Critical, Warning}` census — as a small card-list "what needs my
 * attention, and why" surface (see `executive-intelligence-page.css`'s
 * `.ei-alert*` family header for why this reads as prose-with-a-badge rather
 * than a `<DataTable>` census, the SAME distinction `CriticalShortagesPage`
 * draws against `PoolGapAnalysisPage`).
 *
 * `toneForAlertSeverity` is a small, LOCAL two-entry tone map — deliberately
 * not added to `@pwip/command-components` alongside `toneForResourceGapStatus`/
 * `toneForWorkforcePressure`/`toneForPlanningFocusRisk`: those three each
 * back a closed vocabulary several pages across several domains render;
 * `ExecutiveAlertSeverity` is a vocabulary THIS phase invented and only THIS
 * page renders — the same "small, intentional, page-local duplication when a
 * mapping has exactly one consumer" judgment `PRESSURE_LABELS`/`STATUS_LABELS`
 * already make as page-local consts on their own sibling pages.
 *
 * Every `title`/`description` string rendered here is exactly the fixed-
 * template text `ExecutiveIntelligenceService.computeAlertsReport` already
 * built — this page does not compose, format, or elaborate on a single one;
 * "show your work" lives entirely on the backend's closed template set (see
 * that service's header for the full enumeration of all four alert rules).
 * =============================================================================
 */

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
  return alert.severity === 'CRITICAL' ? 'ei-alert ei-alert--critical' : 'ei-alert ei-alert--warning';
}

export function ExecutiveAlertsPage() {
  const { fetchExecutiveAlerts } = useExecutiveIntelligence();
  const { data, isLoading, error } = useQueryResource(fetchExecutiveAlerts, 'Unable to load executive alerts right now.');

  const summaryCards = useMemo(() => {
    if (!data) {
      return [];
    }
    return [
      { label: 'Critical', value: data.totalCritical.toLocaleString(), description: 'Needs attention now — act today' },
      { label: 'Warning', value: data.totalWarning.toLocaleString(), description: 'Be aware — monitor for escalation' },
    ];
  }, [data]);

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Executive alert distribution"
   * the spec names verbatim, reshaped from the SAME zero-filled `{Critical,
   * Warning}` census the cards above already headline (`data.totalCritical`/
   * `data.totalWarning` plotted verbatim — no figure is recomputed). Toned via
   * the SAME local `ALERT_SEVERITY_TONES` two-entry map this page's own
   * `<StatusBadge>`s key off of, so the ring's colors mean the identical thing
   * a reviewer already reads on every alert card below it. Renders nothing
   * when no alerts are open — an empty distribution ring would visually invent
   * a "nothing to report" slice the engine itself expresses as "no open
   * alerts" (the SAME `data.alerts.length === 0` guard the list below already
   * honours, restated for the chart).
   */
  const alertDistributionSlices = useMemo<DonutChartSlice[]>(() => {
    if (!data || data.alerts.length === 0) return [];
    return [
      { id: 'critical', label: 'Critical', value: data.totalCritical, tone: ALERT_SEVERITY_TONES.CRITICAL },
      { id: 'warning', label: 'Warning', value: data.totalWarning, tone: ALERT_SEVERITY_TONES.WARNING },
    ];
  }, [data]);

  return (
    <div className="ei-page">
      <Link to="/executive-intelligence" className="ei-page__back">
        ← Back to Executive Intelligence
      </Link>

      <header className="ei-page__header">
        <h1 className="ei-page__title">Cross-Domain Alerts</h1>
        <p className="ei-page__subtitle">
          Every currently-open escalation this organization carries, drawn from three already-built engines' own
          closed classifications — Resource Gap's <code>CRITICAL_SHORTAGE</code>, Workforce Pressure's{' '}
          <code>HIGH_PRESSURE</code>, and Planning-Focus Risk's <code>SEVERE</code>/<code>ELEVATED</code> — collapsed
          to one binary "needs attention now, or be aware" read. <code>CRITICAL_PRESSURE</code> pools are deliberately
          NOT alerted on separately here: by construction they are the exact same pools already alerted on as
          <code>CRITICAL_SHORTAGE</code>, and double-counting them would overstate the organization's true escalation
          count.
        </p>
      </header>

      {isLoading && <LoadingState label="Loading executive alerts…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && (
        <>
          <section className="ei-summary-grid" aria-label="Alert census">
            {summaryCards.map((card) => (
              <SummaryCard key={card.label} label={card.label} value={card.value} description={card.description} />
            ))}
          </section>

          {data.alerts.length > 0 && (
            <>
              {/* --- Executive alert distribution — Phase 6.0 "Analytics Visualization Layer" --- */}
              <AnalyticsSection
                title="Executive Alert Distribution"
                description="The same Critical/Warning census the cards above headline — by share of every currently-open cross-domain alert, colored on the identical severity register every alert card and badge below already uses."
              >
                <DonutChart
                  data={alertDistributionSlices}
                  centerLabel="Alerts"
                  emptyTitle="No open alerts to chart"
                  emptyDescription="Once an alert opens, its severity split will chart here."
                />
              </AnalyticsSection>
            </>
          )}

          {data.alerts.length === 0 ? (
            <EmptyState
              title="No open alerts"
              description="No pool currently meets any of the four cross-domain alert conditions — the organization carries no critical resource-gap, high-pressure, or severe/elevated planning-focus-risk escalations right now."
            />
          ) : (
            <ul className="ei-alert-list" aria-label="Open cross-domain alerts">
              {data.alerts.map((alert, index) => (
                <li key={`${alert.domain}-${alert.poolId}-${index}`} className={alertCardClassName(alert)}>
                  <div className="ei-alert__heading">
                    <h2 className="ei-alert__title">{alert.title}</h2>
                    <StatusBadge label={ALERT_SEVERITY_LABELS[alert.severity]} tone={toneForAlertSeverity(alert.severity)} />
                  </div>
                  <p className="ei-alert__description">{alert.description}</p>
                  <p className="ei-alert__meta">
                    {alert.poolName} ({alert.poolCode})
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export default ExecutiveAlertsPage;
