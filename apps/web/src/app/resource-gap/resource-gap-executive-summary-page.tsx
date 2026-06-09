import { useMemo } from 'react';
import {
  AnalyticsSection,
  BarComparisonChart,
  DonutChart,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
  SummaryCard,
  toneForResourceGapStatus,
} from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { RESOURCE_GAP_STATUSES, ResourceGapStatus, useResourceGap } from './resource-gap-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-gap-page.css';

/**
 * ResourceGapExecutiveSummaryPage — `/resource-gap`
 * =============================================================================
 * Primary landing page for the Resource Gap module. Provides an
 * organization-wide workforce position overview:
 *
 *  KPI Row (6 cards):
 *    - Total Employees (supply.available + demand.required — all active headcount)
 *    - Allocated Employees (demand.requiredEmployees — currently on projects)
 *    - Available Employees (supply.availableEmployees — not on projects)
 *    - Surplus Pools (statusCounts.SURPLUS)
 *    - Deficit Pools (statusCounts.SHORTAGE + statusCounts.CRITICAL_SHORTAGE)
 *    - Critical Pools (statusCounts.CRITICAL_SHORTAGE)
 *
 *  Visuals:
 *    - Surplus vs Deficit bar chart (pool counts by status)
 *    - Pool distribution donut (all four status bands)
 *    - Top surplus pools table (from pools data, filtered to SURPLUS, top 5)
 *    - Top deficit pools table (from pools data, filtered to SHORTAGE/CRITICAL, top 5)
 * =============================================================================
 */

const STATUS_LABELS: Record<ResourceGapStatus, string> = {
  CRITICAL_SHORTAGE: 'Critical Shortage',
  SHORTAGE: 'Shortage',
  BALANCED: 'Balanced',
  SURPLUS: 'Surplus',
};

const STATUS_COLORS: Record<ResourceGapStatus, string> = {
  CRITICAL_SHORTAGE: '#ef4444',
  SHORTAGE: '#f97316',
  BALANCED: '#22c55e',
  SURPLUS: '#3b82f6',
};

function formatGap(value: number): string {
  if (value > 0) return `+${value.toLocaleString()} surplus`;
  if (value < 0) return `${Math.abs(value).toLocaleString()} shortfall`;
  return 'balanced';
}

export function ResourceGapExecutiveSummaryPage() {
  const { fetchResourceGapSummary, fetchResourceGapPools } = useResourceGap();

  const summaryResult = useQueryResource(
    fetchResourceGapSummary,
    'Unable to load the resource gap summary right now.',
  );
  const poolsResult = useQueryResource(
    fetchResourceGapPools,
    'Unable to load pool data right now.',
  );

  const summary = summaryResult.data;
  const pools = useMemo(() => poolsResult.data?.pools ?? [], [poolsResult.data]);

  const isLoading = summaryResult.isLoading || poolsResult.isLoading;
  const error = summaryResult.error ?? poolsResult.error;

  /* ---- Derived values ---- */
  const totalEmployees = useMemo(() => {
    if (!summary) return 0;
    return summary.organization.supply.availableEmployees + summary.organization.demand.requiredEmployees;
  }, [summary]);

  const allocatedEmployees = useMemo(() => summary?.organization.demand.requiredEmployees ?? 0, [summary]);
  const availableEmployees = useMemo(() => summary?.organization.supply.availableEmployees ?? 0, [summary]);

  const surplusCount = useMemo(() => summary?.statusCounts.SURPLUS ?? 0, [summary]);
  const deficitCount = useMemo(
    () => (summary ? summary.statusCounts.SHORTAGE + summary.statusCounts.CRITICAL_SHORTAGE : 0),
    [summary],
  );
  const criticalCount = useMemo(() => summary?.statusCounts.CRITICAL_SHORTAGE ?? 0, [summary]);

  /* ---- Surplus vs Deficit bar chart data ---- */
  const surplusDeficitChartData = useMemo(() => {
    if (!summary) return [];
    return RESOURCE_GAP_STATUSES.map((status) => ({
      label: STATUS_LABELS[status],
      primary: summary.statusCounts[status],
      secondary: 0,
    }));
  }, [summary]);

  /* ---- Pool distribution donut data ---- */
  const donutData = useMemo(() => {
    if (!summary) return [];
    return RESOURCE_GAP_STATUSES.filter((s) => summary.statusCounts[s] > 0).map((status) => ({
      name: STATUS_LABELS[status],
      value: summary.statusCounts[status],
      color: STATUS_COLORS[status],
    }));
  }, [summary]);

  /* ---- Top surplus / deficit pools ---- */
  const surplusPools = useMemo(
    () =>
      pools
        .filter((p) => p.status === 'SURPLUS')
        .sort((a, b) => b.gap.headcountGap - a.gap.headcountGap)
        .slice(0, 5),
    [pools],
  );

  const deficitPools = useMemo(
    () =>
      pools
        .filter((p) => p.status === 'SHORTAGE' || p.status === 'CRITICAL_SHORTAGE')
        .sort((a, b) => a.gap.headcountGap - b.gap.headcountGap)
        .slice(0, 5),
    [pools],
  );

  /* ---- CSV export ---- */
  function handleExportCsv(): void {
    if (!summary) return;
    downloadCsv('resource-gap-executive-summary.csv', [
      { Metric: 'Total Employees', Value: totalEmployees },
      { Metric: 'Allocated Employees', Value: allocatedEmployees },
      { Metric: 'Available Employees', Value: availableEmployees },
      { Metric: 'Surplus Pools', Value: surplusCount },
      { Metric: 'Deficit Pools', Value: deficitCount },
      { Metric: 'Critical Pools', Value: criticalCount },
      { Metric: 'Organization Status', Value: STATUS_LABELS[summary.organization.status] },
    ]);
  }

  return (
    <div className="rg-page">
      <header className="rg-page__header">
        <div className="rg-page__header-row">
          <div>
            <h1 className="rg-page__title">Resource Gap — Executive Summary</h1>
            <p className="rg-page__subtitle">
              Organization-wide workforce position: total headcount, allocation status, and pool-level surplus / deficit
              distribution at a glance.
            </p>
          </div>
          <ExportActions label="Resource Gap Summary" onExportCsv={handleExportCsv} />
        </div>
      </header>

      {isLoading && <LoadingState label="Loading resource gap summary…" />}
      {!isLoading && error && <ErrorState message={error} />}

      {!isLoading && !error && summary && summary.totalPools === 0 && (
        <EmptyState
          title="No employee pools to analyze"
          description="Once employee pools and active allocations exist, this page will summarize the organization's workforce position."
        />
      )}

      {!isLoading && !error && summary && summary.totalPools > 0 && (
        <>
          {/* KPI Row */}
              <section className="rg-summary-grid rg-summary-grid--6col" aria-label="Workforce position KPIs">
                <SummaryCard
                  label="Total Employees"
                  value={totalEmployees.toLocaleString()}
                  description="Active headcount across all pools"
                />
                <SummaryCard
                  label="Allocated"
                  value={allocatedEmployees.toLocaleString()}
                  description="Currently assigned to projects"
                />
                <SummaryCard
                  label="Available"
                  value={availableEmployees.toLocaleString()}
                  description="Not on active project allocations"
                />
                <SummaryCard
                  label="Surplus Pools"
                  value={surplusCount.toLocaleString()}
                  description="Pools with more supply than demand"
                />
                <SummaryCard
                  label="Deficit Pools"
                  value={deficitCount.toLocaleString()}
                  description="Pools with unmet demand"
                />
                <SummaryCard
                  label="Critical Pools"
                  value={criticalCount.toLocaleString()}
                  description="Pools with critical shortage"
                />
              </section>

              {/* Visuals row */}
              <div className="rg-charts-row">
                <AnalyticsSection
                  title="Surplus vs Deficit"
                  description="Pool count by resource gap status — most severe first."
                >
                  <BarComparisonChart
                    data={surplusDeficitChartData}
                    primaryLabel="Pools"
                    height={220}
                  />
                </AnalyticsSection>

                <AnalyticsSection
                  title="Pool Distribution"
                  description="Share of pools in each resource gap band."
                >
                  <DonutChart
                    data={donutData}
                    height={220}
                    label={`${summary.totalPools} pools`}
                  />
                </AnalyticsSection>
              </div>

              {/* Top surplus and deficit pools */}
              {surplusPools.length > 0 && (
                <section className="rg-card" aria-label="Top surplus pools">
                  <h2 className="rg-card__title">Top Surplus Pools</h2>
                  <p className="rg-card__note">Pools with the largest employee surplus (available exceeds required).</p>
                  <table className="rg-mini-table">
                    <thead>
                      <tr>
                        <th>Pool</th>
                        <th>Code</th>
                        <th className="rg-mini-table__num">Available</th>
                        <th className="rg-mini-table__num">Required</th>
                        <th className="rg-mini-table__num">Gap</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {surplusPools.map((p) => (
                        <tr key={p.poolId}>
                          <td>{p.poolName}</td>
                          <td className="rg-mini-table__code">{p.poolCode}</td>
                          <td className="rg-mini-table__num">{p.supply.availableEmployees.toLocaleString()}</td>
                          <td className="rg-mini-table__num">{p.demand.requiredEmployees.toLocaleString()}</td>
                          <td className="rg-mini-table__num rg-mini-table__num--positive">
                            {formatGap(p.gap.headcountGap)}
                          </td>
                          <td>
                            <StatusBadge label={STATUS_LABELS[p.status]} tone={toneForResourceGapStatus(p.status)} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}

              {deficitPools.length > 0 && (
                <section className="rg-card" aria-label="Top deficit pools">
                  <h2 className="rg-card__title">Top Deficit Pools</h2>
                  <p className="rg-card__note">Pools with the largest shortfall (required exceeds available).</p>
                  <table className="rg-mini-table">
                    <thead>
                      <tr>
                        <th>Pool</th>
                        <th>Code</th>
                        <th className="rg-mini-table__num">Available</th>
                        <th className="rg-mini-table__num">Required</th>
                        <th className="rg-mini-table__num">Gap</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deficitPools.map((p) => (
                        <tr key={p.poolId}>
                          <td>{p.poolName}</td>
                          <td className="rg-mini-table__code">{p.poolCode}</td>
                          <td className="rg-mini-table__num">{p.supply.availableEmployees.toLocaleString()}</td>
                          <td className="rg-mini-table__num">{p.demand.requiredEmployees.toLocaleString()}</td>
                          <td className="rg-mini-table__num rg-mini-table__num--negative">
                            {formatGap(p.gap.headcountGap)}
                          </td>
                          <td>
                            <StatusBadge label={STATUS_LABELS[p.status]} tone={toneForResourceGapStatus(p.status)} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
        </>
      )}
    </div>
  );
}

export default ResourceGapExecutiveSummaryPage;
