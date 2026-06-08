import { useMemo, useState } from 'react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCard,
  AnalyticsSection,
  BarComparisonChart,
  BarComparisonEntry,
  DonutChart,
  DonutChartSlice,
  EmptyState,
  ErrorState,
  ExecutiveKpiCard,
  HealthIndicator,
  HealthLevel,
  LineTrendChart,
  LineTrendSeries,
  LoadingState,
  StatusBadge,
  SummaryCard,
} from '@pwip/command-components';
import { useAuth } from '../auth/auth-context';
import {
  EmployeeAllocationSummary,
  PoolCapacitySummary,
  UtilizationSummary,
  useOrganizationQuery,
} from '../organization-query/organization-query-context';
import {
  ExecutiveAlert,
  ExecutiveSummary,
  PlanningOutlook,
  ResourceGapStatus,
  useExecutiveIntelligence,
} from '../executive-intelligence/executive-intelligence-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './dashboard-home.css';

/**
 * DashboardHome — Phase 5.3 "UI/UX Modernization & Product Polish" redesign
 * =============================================================================
 * The **Dashboard Home** named in the Phase 1.4 spec, restyled into the
 * "executive-grade product" landing this phase calls for — a hero summary,
 * a KPI grid, a cross-domain alert feed, a health overview, and a planning-
 * outlook preview, ABOVE the original quick-navigation tiles. This is a
 * presentation-layer rebuild only: every figure rendered below was already
 * reachable from this same page (the original three Organization Query
 * fetches) or one click away on an already-shipped Executive Intelligence
 * view (alerts, summary, planning outlook) — nothing new is computed,
 * derived, or exposed; this page composes already-built read engines into a
 * single "where do things stand RIGHT NOW" front door, exactly the
 * `ExecutiveIntelligenceService`/`ExecutiveDashboardPage` "composition over
 * composition, never re-derivation" posture restated one layer further out.
 *
 * SIX independent fetches, six independent loading/error lifecycles — the
 * SAME "a user whose one call times out should still see every other section"
 * posture the original three-fetch version's header documents, generalized
 * to twice as many sections without combining them into one brittle
 * `Promise.all`. The original three (organization/pool/employee summaries)
 * keep their established inline `useState`/`useEffect` triplets verbatim
 * (minimal-diff preservation of working code); the three NEW fetches —
 * alerts, executive summary (for the health overview), planning outlook —
 * are each exactly the "one endpoint → one section" shape `useQueryResource`'s
 * own header says it was extracted FOR, so they use it. Same convention,
 * applied via whichever of its two documented forms fits each section's shape.
 * =============================================================================
 */

const NAV_TILES = [
  { to: '/organization/tree', label: 'Organization Tree', description: 'Browse the SBG → ZIC → Pool → Employee hierarchy' },
  { to: '/organization/pool-capacity', label: 'Pool Capacity', description: 'Capacity and utilization by employee pool' },
  { to: '/organization/project-staffing', label: 'Project Staffing', description: 'Assigned headcount and allocation by project' },
  { to: '/organization/employee-utilization', label: 'Employee Utilization', description: 'Per-employee allocation and overallocation flags' },
  { to: '/organization/utilization', label: 'Utilization Summary', description: 'Organization, SBG, ZIC, and pool roll-ups' },
  { to: '/executive-intelligence', label: 'Executive Intelligence', description: 'The cross-domain headline view this dashboard previews' },
];

function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

const RESOURCE_GAP_STATUS_LABELS: Record<ResourceGapStatus, string> = {
  CRITICAL_SHORTAGE: 'Critical Shortage',
  SHORTAGE: 'Shortage',
  BALANCED: 'Balanced',
  SURPLUS: 'Surplus',
};

/**
 * Translates the organization-wide Resource Gap verdict (`ExecutiveSummary.
 * resourceGap` — itself a verbatim carry from `ResourceGapSummary`) into the
 * canonical `<HealthIndicator>` vocabulary. A pure presentational re-mapping —
 * the SAME "closed vocabulary in, closed vocabulary out, no new threshold
 * invented" shape `toneForResourceGapStatus` already applies one layer down
 * (BALANCED/SURPLUS/SHORTAGE/CRITICAL_SHORTAGE *ARE*, by construction, a
 * `healthy → watch → risk → critical` gradient — see that classifier's
 * header); this function only ever restates a verdict the engine already
 * reached, in the one vocabulary `<HealthIndicator>` understands.
 */
function healthLevelForResourceGap(status: ResourceGapStatus): HealthLevel {
  switch (status) {
    case 'CRITICAL_SHORTAGE':
      return 'critical';
    case 'SHORTAGE':
      return 'risk';
    case 'SURPLUS':
      return 'watch';
    case 'BALANCED':
    default:
      return 'healthy';
  }
}

/**
 * Translates `ExecutiveSummary.planning`'s already-computed headline counts
 * into the SAME canonical `<HealthIndicator>` vocabulary — escalating on the
 * identical "most severe fact present wins" rule `ExecutiveIntelligenceService.
 * getSummary` itself documents for composing across domains: any critical
 * pool present is `critical` (mirrors `CRITICAL_PRESSURE`'s documented
 * equivalence to `CRITICAL_SHORTAGE`), else any planning-focus shortage is
 * `risk` (a real, named gap on the planning horizon), else any shortage pool
 * at all is `watch` (worth tracking, not yet acute), else `healthy`. Reads
 * ZERO raw rows — every input here is a count the engine already tallied.
 */
function healthLevelForPlanning(planning: ExecutiveSummary['planning']): HealthLevel {
  if (planning.totalCriticalPools > 0) return 'critical';
  if (planning.totalPlanningFocusShortages > 0) return 'risk';
  if (planning.totalShortagePools > 0) return 'watch';
  return 'healthy';
}

const ALERT_SEVERITY_MAP: Record<ExecutiveAlert['severity'], 'warning' | 'critical'> = {
  WARNING: 'warning',
  CRITICAL: 'critical',
};

export function DashboardHome() {
  const { user } = useAuth();
  const { fetchUtilizationSummary, fetchPoolCapacity, fetchEmployeeAllocation } = useOrganizationQuery();
  const { fetchExecutiveAlerts, fetchExecutiveSummary, fetchPlanningOutlook } = useExecutiveIntelligence();
  const navigate = useNavigate();

  const [utilization, setUtilization] = useState<UtilizationSummary | null>(null);
  const [utilizationLoading, setUtilizationLoading] = useState(true);
  const [utilizationError, setUtilizationError] = useState<string | null>(null);

  const [pools, setPools] = useState<PoolCapacitySummary[]>([]);
  const [poolsLoading, setPoolsLoading] = useState(true);
  const [poolsError, setPoolsError] = useState<string | null>(null);

  const [employees, setEmployees] = useState<EmployeeAllocationSummary[]>([]);
  const [employeesLoading, setEmployeesLoading] = useState(true);
  const [employeesError, setEmployeesError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      setUtilizationLoading(true);
      setUtilizationError(null);
      try {
        const result = await fetchUtilizationSummary();
        if (!cancelled) setUtilization(result);
      } catch {
        if (!cancelled) {
          setUtilizationError('Unable to load the organization utilization summary right now.');
          setUtilization(null);
        }
      } finally {
        if (!cancelled) setUtilizationLoading(false);
      }
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch-on-mount; state updates occur after `await`, mirroring AuditTimeline's documented Effect shape
    void load();
    return () => {
      cancelled = true;
    };
  }, [fetchUtilizationSummary]);

  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      setPoolsLoading(true);
      setPoolsError(null);
      try {
        const result = await fetchPoolCapacity();
        if (!cancelled) setPools(result);
      } catch {
        if (!cancelled) {
          setPoolsError('Unable to load pool capacity right now.');
          setPools([]);
        }
      } finally {
        if (!cancelled) setPoolsLoading(false);
      }
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch-on-mount; state updates occur after `await`, mirroring AuditTimeline's documented Effect shape
    void load();
    return () => {
      cancelled = true;
    };
  }, [fetchPoolCapacity]);

  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      setEmployeesLoading(true);
      setEmployeesError(null);
      try {
        const result = await fetchEmployeeAllocation();
        if (!cancelled) setEmployees(result);
      } catch {
        if (!cancelled) {
          setEmployeesError('Unable to load employee utilization right now.');
          setEmployees([]);
        }
      } finally {
        if (!cancelled) setEmployeesLoading(false);
      }
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch-on-mount; state updates occur after `await`, mirroring AuditTimeline's documented Effect shape
    void load();
    return () => {
      cancelled = true;
    };
  }, [fetchEmployeeAllocation]);

  const { data: alertsReport, isLoading: alertsLoading, error: alertsError } = useQueryResource(
    fetchExecutiveAlerts,
    'Unable to load cross-domain alerts right now.',
  );
  const { data: execSummary, isLoading: execSummaryLoading, error: execSummaryError } = useQueryResource(
    fetchExecutiveSummary,
    'Unable to load the executive summary right now.',
  );
  const { data: planningOutlook, isLoading: planningLoading, error: planningError } = useQueryResource(
    fetchPlanningOutlook,
    'Unable to load the planning outlook right now.',
  );

  const overallocatedCount = employees.filter((employee) => employee.overallocated).length;
  const averageEmployeeUtilization =
    employees.length > 0
      ? employees.reduce((sum, employee) => sum + employee.utilizationPercent, 0) / employees.length
      : 0;

  const averagePoolUtilization =
    pools.length > 0
      ? pools.reduce((sum, pool) => sum + pool.averageUtilizationPercent, 0) / pools.length
      : 0;
  const totalAvailable = pools.reduce((sum, pool) => sum + pool.availableEmployees, 0);

  const topAlerts = useMemo(() => alertsReport?.alerts.slice(0, 4) ?? [], [alertsReport]);

  /**
   * Phase 6.0 "Analytics Visualization Layer" — chart-ready transforms of the
   * SAME six fetches this page already performs. Every derivation below is a
   * presentational reshaping only (a label/value pairing, a sort, a slice, a
   * two-way split of an already-computed boolean census) — the SAME posture
   * `averagePoolUtilization`/`overallocatedCount` above already establish for
   * this page's KPI cards, generalized to the shapes `<LineTrendChart>`,
   * `<BarComparisonChart>`, and `<DonutChart>` accept. No business calculation
   * is introduced; nothing here could disagree with the figures already on
   * this page, because they are read from the exact same source values.
   */
  const utilizationTrendSeries = useMemo<LineTrendSeries[]>(() => {
    if (!utilization || utilization.sbgs.length === 0) return [];
    return [
      {
        id: 'sbg-utilization',
        label: 'Utilization %',
        points: utilization.sbgs.map((sbg) => ({ x: sbg.name, y: sbg.utilizationPercent })),
      },
    ];
  }, [utilization]);

  const poolCapacityEntries = useMemo<BarComparisonEntry[]>(
    () =>
      [...pools]
        .sort((a, b) => b.averageUtilizationPercent - a.averageUtilizationPercent)
        .slice(0, 8)
        .map((pool) => ({ id: pool.poolId, label: pool.poolName, value: pool.averageUtilizationPercent })),
    [pools],
  );

  const workforceAllocationSlices = useMemo<DonutChartSlice[]>(() => {
    if (employees.length === 0) return [];
    return [
      { id: 'within-capacity', label: 'Within Capacity', value: employees.length - overallocatedCount, tone: 'positive' },
      { id: 'overallocated', label: 'Overallocated', value: overallocatedCount, tone: 'warning' },
    ];
  }, [employees, overallocatedCount]);

  const alertSeveritySlices = useMemo<DonutChartSlice[]>(() => {
    if (!alertsReport) return [];
    return [
      { id: 'critical', label: 'Critical', value: alertsReport.totalCritical, tone: 'danger' },
      { id: 'warning', label: 'Warning', value: alertsReport.totalWarning, tone: 'warning' },
    ];
  }, [alertsReport]);

  const greetingName = user?.username ?? 'there';

  return (
    <div className="dashboard-home">
      {/* --- Hero summary — the spec's named "Hero summary section" --- */}
      <section className="dashboard-home__hero" aria-labelledby="dashboard-hero-title">
        <div className="dashboard-home__hero-text">
          <span className="dashboard-home__eyebrow">Executive Overview</span>
          <h1 className="dashboard-home__hero-title" id="dashboard-hero-title">
            Welcome back, {greetingName}
          </h1>
          <p className="dashboard-home__hero-subtitle">
            A live, organization-wide view — sourced directly from the Organization Query Layer and the Executive
            Intelligence composition layer. Every figure on this page is read straight from an already-built engine;
            nothing here is recomputed.
          </p>
        </div>
        {!utilizationLoading && !utilizationError && utilization && (
          <div className="dashboard-home__hero-stats" aria-label="Headline organization figures">
            <div className="dashboard-home__hero-stat">
              <span className="dashboard-home__hero-stat-value">{utilization.organization.employeeCount.toLocaleString()}</span>
              <span className="dashboard-home__hero-stat-label">Employees</span>
            </div>
            <div className="dashboard-home__hero-stat">
              <span className="dashboard-home__hero-stat-value">{formatPercent(utilization.organization.utilizationPercent)}</span>
              <span className="dashboard-home__hero-stat-label">Utilization</span>
            </div>
            <div className="dashboard-home__hero-stat">
              <span className="dashboard-home__hero-stat-value">{utilization.employeePools.length.toLocaleString()}</span>
              <span className="dashboard-home__hero-stat-label">Pools</span>
            </div>
          </div>
        )}
      </section>

      {/* --- KPI grid — headline metrics across the organization, pools, and people --- */}
      <section className="dashboard-home__section" aria-labelledby="dashboard-kpi-grid">
        <h2 className="dashboard-home__section-title" id="dashboard-kpi-grid">
          Organization at a Glance
        </h2>

        {utilizationLoading && <LoadingState label="Loading organization summary…" />}
        {!utilizationLoading && utilizationError && <ErrorState message={utilizationError} />}
        {!utilizationLoading && !utilizationError && utilization && (
          <div className="dashboard-home__kpi-grid">
            <ExecutiveKpiCard
              label="Total Employees"
              primaryValue={utilization.organization.employeeCount.toLocaleString()}
              secondaryValue={`${utilization.organization.allocatedCount.toLocaleString()} allocated`}
              description={`${utilization.sbgs.length} SBGs · ${utilization.zics.length} ZICs · ${utilization.employeePools.length} pools`}
              icon="👥"
            />
            <ExecutiveKpiCard
              label="Organization Utilization"
              primaryValue={formatPercent(utilization.organization.utilizationPercent)}
              secondaryValue={`${utilization.organization.availableCount.toLocaleString()} available`}
              description="Share of the organization currently holding an active allocation"
              tone={utilization.organization.utilizationPercent >= 100 ? 'danger' : 'positive'}
              toneLabel={utilization.organization.utilizationPercent >= 100 ? 'Overallocated' : 'Healthy'}
              icon="📊"
            />
            {!poolsLoading && !poolsError && pools.length > 0 && (
              <ExecutiveKpiCard
                label="Pool Capacity"
                primaryValue={formatPercent(averagePoolUtilization)}
                secondaryValue={`${totalAvailable.toLocaleString()} available`}
                description={`Mean utilization across ${pools.length.toLocaleString()} ${pools.length === 1 ? 'pool' : 'pools'}`}
                icon="🧩"
              />
            )}
            {!employeesLoading && !employeesError && employees.length > 0 && (
              <ExecutiveKpiCard
                label="Overallocated Employees"
                primaryValue={overallocatedCount.toLocaleString()}
                secondaryValue={`of ${employees.length.toLocaleString()}`}
                description={`Average allocation ${formatPercent(averageEmployeeUtilization)} across the organization`}
                tone={overallocatedCount > 0 ? 'warning' : 'positive'}
                toneLabel={overallocatedCount > 0 ? 'Watch' : 'Healthy'}
                icon="⚠️"
              />
            )}
          </div>
        )}
        {!utilizationLoading && !utilizationError && !utilization && (
          <EmptyState title="No organization data available" description="There is no utilization summary to display yet." />
        )}
      </section>

      {/* --- Alert feed + Health overview — side by side, the spec's named sections --- */}
      <div className="dashboard-home__split">
        <section className="dashboard-home__section" aria-labelledby="dashboard-alerts">
          <div className="dashboard-home__section-heading">
            <h2 className="dashboard-home__section-title" id="dashboard-alerts">
              Needs Your Attention
            </h2>
            {alertsReport && alertsReport.alerts.length > 0 && (
              <button type="button" className="dashboard-home__link-button" onClick={() => navigate('/executive-intelligence/alerts')}>
                View all {alertsReport.alerts.length.toLocaleString()} →
              </button>
            )}
          </div>
          <p className="dashboard-home__section-note">
            The same cross-domain escalation feed Executive Intelligence surfaces — every currently-open alert across
            Resource Gap, Workforce Pressure, and Planning-Focus Risk, critical first.
          </p>

          {alertsLoading && <LoadingState label="Loading cross-domain alerts…" />}
          {!alertsLoading && alertsError && <ErrorState message={alertsError} />}
          {!alertsLoading && !alertsError && alertsReport && (
            topAlerts.length === 0 ? (
              <EmptyState
                title="No open alerts"
                description="No pool currently meets any cross-domain alert condition — the organization carries no critical or warning escalations right now."
              />
            ) : (
              <ul className="dashboard-home__alert-list" aria-label="Top cross-domain alerts">
                {topAlerts.map((alert, index) => (
                  <li key={`${alert.domain}-${alert.poolId}-${index}`}>
                    <AlertCard
                      severity={ALERT_SEVERITY_MAP[alert.severity]}
                      title={alert.title}
                      description={alert.description}
                      meta={`${alert.poolName} (${alert.poolCode})`}
                    />
                  </li>
                ))}
              </ul>
            )
          )}
        </section>

        <section className="dashboard-home__section" aria-labelledby="dashboard-health">
          <div className="dashboard-home__section-heading">
            <h2 className="dashboard-home__section-title" id="dashboard-health">
              Organization Health
            </h2>
            <button type="button" className="dashboard-home__link-button" onClick={() => navigate('/executive-intelligence/organization-health')}>
              Full breakdown →
            </button>
          </div>
          <p className="dashboard-home__section-note">
            The organization-wide verdicts behind the alert feed — Resource Gap and Planning posture, translated onto
            one shared healthy → watch → at risk → critical scale.
          </p>

          {execSummaryLoading && <LoadingState label="Loading organization health…" />}
          {!execSummaryLoading && execSummaryError && <ErrorState message={execSummaryError} />}
          {!execSummaryLoading && !execSummaryError && execSummary && (
            <div className="dashboard-home__health-list">
              <HealthIndicator
                level={healthLevelForResourceGap(execSummary.resourceGap.organizationStatus)}
                label={`Resource Gap — ${RESOURCE_GAP_STATUS_LABELS[execSummary.resourceGap.organizationStatus]}`}
                description={`${execSummary.resourceGap.statusCounts.CRITICAL_SHORTAGE.toLocaleString()} pool(s) in critical shortage organization-wide`}
              />
              <HealthIndicator
                level={healthLevelForPlanning(execSummary.planning)}
                label="Planning Posture"
                description={`${execSummary.planning.totalCriticalPools.toLocaleString()} critical · ${execSummary.planning.totalShortagePools.toLocaleString()} shortage · ${execSummary.planning.totalSurplusPools.toLocaleString()} surplus pool(s)`}
              />
            </div>
          )}
        </section>
      </div>

      {/* --- Planning outlook preview — the spec's named section --- */}
      <section className="dashboard-home__section" aria-labelledby="dashboard-planning">
        <div className="dashboard-home__section-heading">
          <h2 className="dashboard-home__section-title" id="dashboard-planning">
            Planning Outlook
          </h2>
          <button type="button" className="dashboard-home__link-button" onClick={() => navigate('/executive-intelligence/planning-outlook')}>
            Full outlook →
          </button>
        </div>
        <p className="dashboard-home__section-note">
          A bounded preview of the highest-pressure pools and the most promising balancing pairings already
          identified — see Planning Outlook for the full, ranked cut.
        </p>

        {planningLoading && <LoadingState label="Loading planning outlook…" />}
        {!planningLoading && planningError && <ErrorState message={planningError} />}
        {!planningLoading && !planningError && planningOutlook && (
          <PlanningOutlookPreview outlook={planningOutlook} />
        )}
      </section>

      {/* --- Visual insights — Phase 6.0 "Analytics Visualization Layer" --- */}
      <section className="dashboard-home__section" aria-labelledby="dashboard-analytics">
        <h2 className="dashboard-home__section-title" id="dashboard-analytics">
          Visual Insights
        </h2>
        <p className="dashboard-home__section-note">
          The same headline figures already on this page, charted — utilization across the
          organization's business groups, the busiest pools, how the workforce splits between
          within-capacity and overallocated, and the alert feed's own critical/warning balance.
          Nothing plotted here is computed anew; every figure is read from the fetch that already
          powers the section above it.
        </p>
        <div className="dashboard-home__analytics-grid">
          <AnalyticsSection
            title="Utilization Across Business Groups"
            description="Each Strategic Business Group's utilization, side by side — the same roll-up the hero stats summarize at the organization level."
          >
            {utilizationLoading && <LoadingState label="Loading utilization…" />}
            {!utilizationLoading && utilizationError && <ErrorState message={utilizationError} />}
            {!utilizationLoading && !utilizationError && (
              <LineTrendChart
                series={utilizationTrendSeries}
                valueFormatter={formatPercent}
                emptyTitle="No SBG utilization to chart"
                emptyDescription="Once Strategic Business Groups carry employees, their utilization will plot here."
              />
            )}
          </AnalyticsSection>

          <AnalyticsSection
            title="Pool Capacity Comparison"
            description="The busiest pools by average utilization — the same roster Pool Capacity tracks in full."
          >
            {poolsLoading && <LoadingState label="Loading pool capacity…" />}
            {!poolsLoading && poolsError && <ErrorState message={poolsError} />}
            {!poolsLoading && !poolsError && (
              <BarComparisonChart
                data={poolCapacityEntries}
                layout="horizontal"
                valueFormatter={formatPercent}
                emptyTitle="No pools to compare yet"
                emptyDescription="Once employee pools carry capacity figures, the busiest will rank here."
              />
            )}
          </AnalyticsSection>

          <AnalyticsSection
            title="Workforce Allocation Distribution"
            description="How the organization's people split between those within capacity and those carrying an overallocation flag — the same census the KPI above headlines."
          >
            {employeesLoading && <LoadingState label="Loading workforce allocation…" />}
            {!employeesLoading && employeesError && <ErrorState message={employeesError} />}
            {!employeesLoading && !employeesError && (
              <DonutChart
                data={workforceAllocationSlices}
                centerLabel="Employees"
                emptyTitle="No workforce allocation to chart"
                emptyDescription="Once employees carry allocation figures, their within-capacity / overallocated split will chart here."
              />
            )}
          </AnalyticsSection>

          <AnalyticsSection
            title="Executive Alert Severity"
            description="The same critical/warning split the alert feed above tallies — by severity, organization-wide."
          >
            {alertsLoading && <LoadingState label="Loading alert severity…" />}
            {!alertsLoading && alertsError && <ErrorState message={alertsError} />}
            {!alertsLoading && !alertsError && (
              <DonutChart
                data={alertSeveritySlices}
                centerLabel="Open alerts"
                emptyTitle="No open alerts to chart"
                emptyDescription="Once a pool meets a cross-domain alert condition, its severity split will chart here."
              />
            )}
          </AnalyticsSection>
        </div>
      </section>

      {/* --- Quick navigation — preserved from the original layout --- */}
      <section className="dashboard-home__section" aria-labelledby="dashboard-quick-nav">
        <h2 className="dashboard-home__section-title" id="dashboard-quick-nav">
          Quick Navigation
        </h2>
        <div className="dashboard-home__cards">
          {NAV_TILES.map((tile) => (
            <SummaryCard
              key={tile.to}
              label={tile.label}
              value="→"
              description={tile.description}
              onClick={() => navigate(tile.to)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

/**
 * PlanningOutlookPreview — the bounded "highest-pressure pools" / "most
 * promising opportunities" cut, rendered as two compact lists side by side.
 * A direct, narrowed restatement of `PlanningOutlookPage`'s own two ranked
 * sections — see that page for the full, unbounded breakdown; this preview
 * exists ONLY to give the dashboard's reviewer a reason to click through, the
 * same "headline here, full breakdown one click away" relationship
 * `TransferReportPage`'s aging-summary section documents for its own preview.
 */
function PlanningOutlookPreview({ outlook }: { outlook: PlanningOutlook }) {
  if (outlook.topPressurePools.length === 0 && outlook.topOpportunities.length === 0) {
    return (
      <EmptyState
        title="No planning signals to surface"
        description="Once pools carry workforce pressure or balancing opportunities exist, this preview will rank the ones needing attention soonest."
      />
    );
  }

  return (
    <div className="dashboard-home__outlook-grid">
      <div className="dashboard-home__outlook-column">
        <h3 className="dashboard-home__outlook-heading">Highest-Pressure Pools</h3>
        {outlook.topPressurePools.length === 0 ? (
          <EmptyState title="No pools under elevated pressure" />
        ) : (
          <ul className="dashboard-home__outlook-list">
            {outlook.topPressurePools.map((pool) => (
              <li key={pool.poolId} className="dashboard-home__outlook-row">
                <div>
                  <span className="dashboard-home__outlook-row-title">{pool.poolName}</span>
                  <span className="dashboard-home__outlook-row-meta">{pool.poolCode}</span>
                </div>
                <StatusBadge label={pool.pressure.replace(/_/g, ' ')} tone="warning" />
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="dashboard-home__outlook-column">
        <h3 className="dashboard-home__outlook-heading">Most Promising Balancing Opportunities</h3>
        {outlook.topOpportunities.length === 0 ? (
          <EmptyState title="No balancing opportunities identified" />
        ) : (
          <ul className="dashboard-home__outlook-list">
            {outlook.topOpportunities.map((opportunity, index) => (
              <li key={`${opportunity.sourcePoolId}-${opportunity.destinationPoolId}-${index}`} className="dashboard-home__outlook-row">
                <div className="dashboard-home__outlook-movement">
                  <span className="dashboard-home__outlook-row-title">{opportunity.sourcePoolName}</span>
                  <span className="dashboard-home__outlook-arrow" aria-hidden="true">→</span>
                  <span className="dashboard-home__outlook-row-title">{opportunity.destinationPoolName}</span>
                </div>
                <span className="dashboard-home__outlook-row-meta">
                  {opportunity.gapReductionPotential.toLocaleString()} gap-reduction potential
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default DashboardHome;
