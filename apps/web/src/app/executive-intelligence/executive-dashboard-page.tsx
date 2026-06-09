import { useMemo } from 'react';
import { EmptyState, ErrorState, LoadingState, StatusBadge, SummaryCard, toneForResourceGapStatus } from '@pwip/command-components';
import { ExportActions } from '../layout/export-actions';
import { ResourceGapStatus, useResourceGap } from '../resource-gap/resource-gap-context';
import { useOrganizationQuery } from '../organization-query/organization-query-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './executive-intelligence-page.css';

const RG_STATUS_LABELS: Record<ResourceGapStatus, string> = {
  CRITICAL_SHORTAGE: 'Critical Shortage',
  SHORTAGE: 'Shortage',
  BALANCED: 'Balanced',
  SURPLUS: 'Surplus',
};

const PROJECT_STATUS_ORDER = ['ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const;
type ProjectStatusKey = (typeof PROJECT_STATUS_ORDER)[number];

const PROJECT_STATUS_LABELS: Record<ProjectStatusKey, string> = {
  ACTIVE: 'Active',
  ON_HOLD: 'On Hold',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

const PROJECT_STATUS_TONES: Record<ProjectStatusKey, 'positive' | 'warning' | 'info' | 'danger'> = {
  ACTIVE: 'positive',
  ON_HOLD: 'warning',
  COMPLETED: 'info',
  CANCELLED: 'danger',
};

const RG_STATUSES: ResourceGapStatus[] = ['CRITICAL_SHORTAGE', 'SHORTAGE', 'BALANCED', 'SURPLUS'];

export function ExecutiveDashboardPage() {
  const { fetchResourceGapSummary } = useResourceGap();
  const { fetchProjectStaffing } = useOrganizationQuery();

  const rgResult = useQueryResource(fetchResourceGapSummary, 'Unable to load resource gap summary right now.');
  const projectsResult = useQueryResource(fetchProjectStaffing, 'Unable to load project data right now.');

  const rg = rgResult.data;
  const projects = useMemo(() => projectsResult.data ?? [], [projectsResult.data]);

  const isLoading = rgResult.isLoading || projectsResult.isLoading;
  const error = rgResult.error ?? projectsResult.error;

  /* ---- Derived values ---- */
  const totalProjects = projects.length;
  const totalEngineers = useMemo(
    () => (rg ? rg.organization.supply.availableEmployees + rg.organization.demand.requiredEmployees : 0),
    [rg],
  );
  const availableEngineers = rg?.organization.supply.availableEmployees ?? 0;
  const requiredEngineers = rg?.organization.demand.requiredEmployees ?? 0;
  const surplusPools = rg?.statusCounts.SURPLUS ?? 0;
  const deficitPools = useMemo(
    () => (rg ? rg.statusCounts.SHORTAGE + rg.statusCounts.CRITICAL_SHORTAGE : 0),
    [rg],
  );
  const criticalProjects = useMemo(
    () => projects.filter((p) => p.status === 'ON_HOLD').length,
    [projects],
  );
  const criticalUnits = rg?.statusCounts.CRITICAL_SHORTAGE ?? 0;

  /* ---- Project counts by status ---- */
  const projectCountByStatus = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of projects) {
      counts[p.status] = (counts[p.status] ?? 0) + 1;
    }
    return counts;
  }, [projects]);

  const isEmpty = !isLoading && !error && totalProjects === 0 && (rg?.totalPools ?? 0) === 0;

  return (
    <div className="ei-page">
      <header className="ei-page__header">
        <div className="ei-page__header-row">
          <div>
            <h1 className="ei-page__title">Executive Dashboard</h1>
            <p className="ei-page__subtitle">
              Leadership summary — workforce position, project pipeline, and critical gaps at a glance.
            </p>
          </div>
          <ExportActions label="Executive Dashboard" />
        </div>
      </header>

      {isLoading && <LoadingState label="Loading executive dashboard…" />}
      {!isLoading && error && <ErrorState message={error} />}
      {isEmpty && (
        <EmptyState
          title="No data available"
          description="Once projects, employees, and allocations exist, this dashboard will summarize the organization's executive position."
        />
      )}

      {!isLoading && !error && !isEmpty && (
        <>
          {/* --- 8 KPI Cards --- */}
          <section className="ei-kpi-grid" aria-label="Key performance indicators">
            <SummaryCard
              label="Total Projects"
              value={totalProjects.toLocaleString()}
              description="All projects in the organization"
            />
            <SummaryCard
              label="Total Engineers"
              value={totalEngineers.toLocaleString()}
              description="Active headcount across all pools"
            />
            <SummaryCard
              label="Available Engineers"
              value={availableEngineers.toLocaleString()}
              description="Not on active project allocations"
            />
            <SummaryCard
              label="Required Engineers"
              value={requiredEngineers.toLocaleString()}
              description="Currently demanded by active projects"
            />
            <SummaryCard
              label="Surplus Pools"
              value={surplusPools.toLocaleString()}
              description="Pools with supply exceeding demand"
            />
            <SummaryCard
              label="Deficit Pools"
              value={deficitPools.toLocaleString()}
              description="Pools with unmet project demand"
            />
            <SummaryCard
              label="Critical Projects"
              value={criticalProjects.toLocaleString()}
              description="Projects currently on hold — needs attention"
            />
            <SummaryCard
              label="Critical Units"
              value={criticalUnits.toLocaleString()}
              description="Pools in critical shortage — immediate action needed"
            />
          </section>

          {/* --- Resource Gap Overview --- */}
          {rg && (
            <section className="ei-card" aria-label="Resource gap overview">
              <h2 className="ei-card__title">Resource Gap Overview</h2>
              <p className="ei-card__note">
                Organization status:{' '}
                <strong>{RG_STATUS_LABELS[rg.organization.status]}</strong> — pool distribution across all resource gap
                bands.
              </p>
              <div className="ei-status-bands">
                {RG_STATUSES.map((status) => {
                  const count = rg.statusCounts[status];
                  return (
                    <div key={status} className="ei-status-band">
                      <StatusBadge label={RG_STATUS_LABELS[status]} tone={toneForResourceGapStatus(status)} />
                      <span className="ei-status-band__count">{count.toLocaleString()} {count === 1 ? 'pool' : 'pools'}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* --- Project Status Overview --- */}
          {totalProjects > 0 && (
            <section className="ei-card" aria-label="Project status overview">
              <h2 className="ei-card__title">Project Status Overview</h2>
              <p className="ei-card__note">Distribution of {totalProjects} projects across lifecycle statuses.</p>
              <div className="ei-status-bands">
                {PROJECT_STATUS_ORDER.map((status) => {
                  const count = projectCountByStatus[status] ?? 0;
                  if (count === 0) return null;
                  return (
                    <div key={status} className="ei-status-band">
                      <StatusBadge label={PROJECT_STATUS_LABELS[status]} tone={PROJECT_STATUS_TONES[status]} />
                      <span className="ei-status-band__count">{count.toLocaleString()} {count === 1 ? 'project' : 'projects'}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* --- Workforce Summary --- */}
          {rg && (
            <section className="ei-card" aria-label="Workforce summary">
              <h2 className="ei-card__title">Workforce Summary</h2>
              <div className="ei-workforce-grid">
                <div className="ei-workforce-stat">
                  <span className="ei-workforce-stat__label">Total Pools</span>
                  <span className="ei-workforce-stat__value">{rg.totalPools.toLocaleString()}</span>
                </div>
                <div className="ei-workforce-stat">
                  <span className="ei-workforce-stat__label">Available Capacity</span>
                  <span className="ei-workforce-stat__value">{availableEngineers.toLocaleString()}</span>
                </div>
                <div className="ei-workforce-stat">
                  <span className="ei-workforce-stat__label">Allocated Demand</span>
                  <span className="ei-workforce-stat__value">{requiredEngineers.toLocaleString()}</span>
                </div>
                <div className="ei-workforce-stat">
                  <span className="ei-workforce-stat__label">Net Position</span>
                  <span className={`ei-workforce-stat__value ${rg.organization.gap.headcountGap > 0 ? 'ei-num--positive' : rg.organization.gap.headcountGap < 0 ? 'ei-num--negative' : ''}`}>
                    {rg.organization.gap.headcountGap > 0
                      ? `+${rg.organization.gap.headcountGap.toLocaleString()} surplus`
                      : rg.organization.gap.headcountGap < 0
                        ? `${Math.abs(rg.organization.gap.headcountGap).toLocaleString()} shortfall`
                        : 'Balanced'}
                  </span>
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default ExecutiveDashboardPage;
