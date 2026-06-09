import { useMemo } from 'react';
import { AnalyticsSection, EmptyState, ErrorState, HealthGauge, HealthGaugeLevel, LoadingState, StatusBadge, SummaryCard } from '@pwip/command-components';
import { ExportActions } from '../layout/export-actions';
import { ExecutiveSummary, ResourceGapStatus, useExecutiveIntelligence } from './executive-intelligence-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './executive-intelligence-page.css';

/**
 * ExecutiveDashboardPage — `/executive-intelligence`
 * =============================================================================
 * Renders `GET /executive-intelligence/summary` — the spec's front-door read
 * for this whole phase: one organization-wide headline figure set per
 * composed domain (Organization, Transfers, Resource Gap, Planning), side by
 * side — as the Executive Intelligence analogue of `ResourcePlanning
 * DashboardPage`'s "headline `<SummaryCard>` row, then a navigation grid into
 * the deeper views" shape, and the entry point `<SidebarNav>` links to for
 * the whole "Executive Intelligence" section.
 *
 * Two sections, mirroring every other domain dashboard's own two-section
 * layout:
 *   1. A `<SummaryCard>` row — one card per composed domain, each showing
 *      that domain's own headline figures exactly as `ExecutiveSummary`
 *      carried them through (no re-derivation; see the context's header for
 *      the "every figure here is already a plain number/string/null on the
 *      wire" framing this restates one layer further out).
 *   2. A navigation grid into the three deeper views this phase also exposes
 *      — Cross-Domain Alerts, Organization Health, Planning Outlook — the
 *      SAME "front door card, then click through for depth" relationship
 *      `ResourcePlanningDashboardPage`'s own nav grid documents.
 *
 * Every figure rendered here is exactly what `ExecutiveIntelligenceService.
 * getSummary` composed from its four sibling services' own already-computed
 * summaries — nothing is re-derived client-side (the same "render what the
 * service computed; do not recompute it" posture every intelligence page in
 * this codebase documents, restated here for a layer that is itself a
 * composition over compositions).
 * =============================================================================
 */

const RESOURCE_GAP_STATUS_LABELS: Record<ResourceGapStatus, string> = {
  CRITICAL_SHORTAGE: 'Critical Shortage',
  SHORTAGE: 'Shortage',
  BALANCED: 'Balanced',
  SURPLUS: 'Surplus',
};

function formatPercent(value: number): string {
  return `${(Math.round(value * 10) / 10).toLocaleString()}%`;
}

function formatApprovalRate(value: number | null): string {
  if (value === null) {
    return 'No decided requests yet';
  }
  return `${(Math.round(value * 1000) / 10).toLocaleString()}% approved`;
}

/**
 * Phase 6.0 "Analytics Visualization Layer" — restates `toneForResourceGap
 * Status`'s own documented four-tier severity gradient (`positive → info →
 * warning → danger`, "BALANCED [...] nothing to act on" through "the most
 * severe gap this engine can classify; a reviewer should look here first") in
 * the closed `HealthGaugeLevel` register the "organization health dashboard"
 * gauge needs — `BALANCED → healthy`, `SURPLUS → watch` (a real signal worth
 * noting, the SAME "worth knowing, not a problem" reading `info` gives it),
 * `SHORTAGE → risk`, `CRITICAL_SHORTAGE → critical`. A direct one-to-one
 * relabelling of an already-computed, closed-vocabulary verdict — no new
 * threshold is invented, exactly the same judgment `healthGaugeLevelFor
 * ScheduleStress` documents for its own `<HealthGauge>` on Project Intelligence.
 */
function healthGaugeLevelForResourceGapStatus(status: ResourceGapStatus): HealthGaugeLevel {
  if (status === 'BALANCED') return 'healthy';
  if (status === 'SURPLUS') return 'watch';
  if (status === 'SHORTAGE') return 'risk';
  return 'critical';
}

function formatApprovalTime(value: number | null): string {
  if (value === null) {
    return 'No approved requests yet';
  }
  const rounded = Math.round(value * 10) / 10;
  return `${rounded.toLocaleString()} ${rounded === 1 ? 'day' : 'days'} average to approve`;
}

interface SummaryCardSpec {
  label: string;
  value: string;
  description?: string;
}

function buildSummaryCards(summary: ExecutiveSummary): SummaryCardSpec[] {
  const { organization, transfers, resourceGap, planning } = summary;
  return [
    {
      label: 'Organization',
      value: `${organization.totalEmployees.toLocaleString()} employees · ${organization.totalPools.toLocaleString()} pools`,
      description: `${formatPercent(organization.utilizationPercent)} average utilization`,
    },
    {
      label: 'Transfers',
      value: `${transfers.activeRequests.toLocaleString()} active of ${transfers.totalRequests.toLocaleString()} total`,
      description: `${formatApprovalRate(transfers.approvalRate)} · ${formatApprovalTime(transfers.averageApprovalTimeDays)}`,
    },
    {
      label: 'Resource Gap',
      value: RESOURCE_GAP_STATUS_LABELS[resourceGap.organizationStatus],
      description: `${resourceGap.statusCounts.CRITICAL_SHORTAGE.toLocaleString()} pool(s) in critical shortage`,
    },
    {
      label: 'Planning',
      value: `${planning.totalBalancingOpportunities.toLocaleString()} balancing ${planning.totalBalancingOpportunities === 1 ? 'opportunity' : 'opportunities'}`,
      description: `${planning.totalCriticalPools.toLocaleString()} critical · ${planning.totalPlanningFocusShortages.toLocaleString()} planning-focus shortage(s)`,
    },
  ];
}

export function ExecutiveDashboardPage() {
  const { fetchExecutiveSummary } = useExecutiveIntelligence();
  const { data, isLoading, error } = useQueryResource(fetchExecutiveSummary, 'Unable to load the executive summary right now.');

  const summaryCards = useMemo(() => (data ? buildSummaryCards(data) : []), [data]);

  /**
   * Phase 6.0 "Analytics Visualization Layer" — "Organization health
   * dashboard" the spec names verbatim, read through the SAME organization-
   * wide verdict the "Resource Gap" `<SummaryCard>` above already headlines
   * (`RESOURCE_GAP_STATUS_LABELS[resourceGap.organizationStatus]` — restated
   * here, not recomputed). `<HealthGauge>` deliberately receives no `score`
   * prop — `organizationStatus` is a closed four-value classification, not a
   * 0-100 reading (the SAME "rest at the level's segment midpoint; let the
   * level and description carry the read" choice `ProjectIntelligencePage`'s
   * Schedule Stress gauge documents for its own unbounded-score domain verdict
   * a layer over).
   */
  const organizationHealthLevel = useMemo<HealthGaugeLevel | null>(
    () => (data ? healthGaugeLevelForResourceGapStatus(data.resourceGap.organizationStatus) : null),
    [data],
  );

  return (
    <div className="ei-page">
      <header className="ei-page__header">
        <div className="ei-page__header-row">
          <div>
            <h1 className="ei-page__title">Executive Intelligence</h1>
            <p className="ei-page__subtitle">
              Organization-wide command center — workforce health, resource position, and critical alerts at a glance.
            </p>
          </div>
          <ExportActions label="Executive Dashboard" />
        </div>
      </header>

      {isLoading && <LoadingState label="Loading executive summary…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && data && (
        <>
          {data.organization.totalPools === 0 ? (
            <EmptyState
              title="No employee pools to analyze"
              description="Once employee pools, allocations, and transfer requests exist, this dashboard will summarize the organization's executive position."
            />
          ) : (
            <section className="ei-summary-grid" aria-label="Executive summary">
              {summaryCards.map((card) => (
                <SummaryCard key={card.label} label={card.label} value={card.value} description={card.description} />
              ))}
            </section>
          )}

          {organizationHealthLevel && (
            <>
              {/* --- Workforce Health Score --- */}
              <AnalyticsSection
                title="Workforce Health Score"
                description="Organization-wide resource-gap verdict — from healthy (balanced or surplus) through critical (most severe gap classification)."
              >
                <HealthGauge
                  level={organizationHealthLevel}
                  label={RESOURCE_GAP_STATUS_LABELS[data.resourceGap.organizationStatus]}
                  description={`Organization status: ${RESOURCE_GAP_STATUS_LABELS[data.resourceGap.organizationStatus]} — ${data.resourceGap.statusCounts.CRITICAL_SHORTAGE.toLocaleString()} pool(s) in critical shortage.`}
                />
              </AnalyticsSection>
            </>
          )}

          {/* --- Critical Alerts --- */}
          {(data.resourceGap.statusCounts.CRITICAL_SHORTAGE > 0 || data.transfers.activeRequests > 0) && (
            <section className="ei-card" aria-label="Critical alerts">
              <h2 className="ei-card__title">Critical Alerts</h2>
              <div className="ei-alerts-list">
                {data.resourceGap.statusCounts.CRITICAL_SHORTAGE > 0 && (
                  <div className="ei-alert ei-alert--critical">
                    <StatusBadge label="Critical" tone="danger" />
                    <span>
                      {data.resourceGap.statusCounts.CRITICAL_SHORTAGE.toLocaleString()} pool(s) in critical shortage — review Resource Gap for immediate action.
                    </span>
                  </div>
                )}
                {data.resourceGap.statusCounts.SHORTAGE > 0 && (
                  <div className="ei-alert ei-alert--warning">
                    <StatusBadge label="Warning" tone="warning" />
                    <span>
                      {data.resourceGap.statusCounts.SHORTAGE.toLocaleString()} pool(s) in shortage — monitor closely.
                    </span>
                  </div>
                )}
                {data.transfers.activeRequests > 0 && (
                  <div className="ei-alert ei-alert--info">
                    <StatusBadge label="Info" tone="info" />
                    <span>
                      {data.transfers.activeRequests.toLocaleString()} active transfer request(s) pending resolution.
                    </span>
                  </div>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default ExecutiveDashboardPage;
