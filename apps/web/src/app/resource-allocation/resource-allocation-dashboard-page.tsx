import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState, SummaryCard } from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { ResourceAllocationOverview, useResourceAllocation } from './resource-allocation-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-allocation-page.css';

/**
 * ResourceAllocationDashboardPage — `/resource-allocation`
 * =============================================================================
 * Front door: KPI cards from the org-wide summary + navigation tiles into
 * the five sub-views (Employees, Projects, Hierarchy, Alerts).
 * =============================================================================
 */

function buildCsvRows(data: ResourceAllocationOverview): Record<string, unknown>[] {
  return [
    { Metric: 'Total Employees', Value: data.summary.totalEmployees },
    { Metric: 'Total Projects', Value: data.summary.totalProjects },
    { Metric: 'Average Allocation %', Value: data.summary.averageAllocationPercent },
    { Metric: 'Overallocated Employees', Value: data.summary.overallocatedCount },
    { Metric: 'Underutilized Employees', Value: data.summary.underutilizedCount },
    { Metric: 'Multi-Project Employees', Value: data.summary.multiProjectCount },
    { Metric: 'Shared-Pool Employees', Value: data.summary.sharedResourceCount },
  ];
}

export function ResourceAllocationDashboardPage() {
  const { fetchOverview } = useResourceAllocation();
  const { data, isLoading, error } = useQueryResource(
    fetchOverview,
    'Unable to load resource allocation overview.',
  );

  if (isLoading) return <LoadingState label="Loading resource allocation overview…" />;
  if (error) return <ErrorState message={error} />;
  if (!data) return <EmptyState title="No allocation data available." />;

  const { summary } = data;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Resource Allocation Explorer</h1>
          <p className="page-subtitle">
            Workforce deployment across {summary.totalEmployees.toLocaleString()} employees
            and {summary.totalProjects.toLocaleString()} projects
          </p>
        </div>
        <ExportActions
          label="Resource Allocation Summary"
          onExportCsv={() => downloadCsv('resource-allocation-summary.csv', buildCsvRows(data))}
        />
      </div>

      <div className="ra-kpi-row">
        <SummaryCard
          label="Total Employees"
          value={summary.totalEmployees.toLocaleString()}
          description="Active, across all SBGs"
        />
        <SummaryCard
          label="Total Projects"
          value={summary.totalProjects.toLocaleString()}
          description="With at least one allocation"
        />
        <SummaryCard
          label="Avg. Allocation"
          value={`${summary.averageAllocationPercent}%`}
          description="Per employee"
        />
        <SummaryCard
          label="Overallocated"
          value={summary.overallocatedCount.toLocaleString()}
          description="> 100% combined allocation"
        />
        <SummaryCard
          label="Underutilized"
          value={summary.underutilizedCount.toLocaleString()}
          description="< 50% combined allocation"
        />
        <SummaryCard
          label="Multi-Project"
          value={summary.multiProjectCount.toLocaleString()}
          description="Assigned to 2+ projects"
        />
        <SummaryCard
          label="Shared Resources"
          value={summary.sharedResourceCount.toLocaleString()}
          description="In org-wide shared pools"
        />
      </div>

      <h2 className="section-heading">Explore Views</h2>

      <nav className="ra-nav-grid" aria-label="Resource allocation views">
        <Link to="/resource-allocation/employees" className="ra-nav-tile">
          <span className="ra-nav-tile__count">{summary.totalEmployees.toLocaleString()}</span>
          <span className="ra-nav-tile__label">Employees → Projects</span>
          <span className="ra-nav-tile__desc">
            For each employee: projects assigned, allocation %, overallocation flags
          </span>
        </Link>

        <Link to="/resource-allocation/projects" className="ra-nav-tile">
          <span className="ra-nav-tile__count">{summary.totalProjects.toLocaleString()}</span>
          <span className="ra-nav-tile__label">Projects → Employees</span>
          <span className="ra-nav-tile__desc">
            For each project: allocated headcount, required engineers, resource gap
          </span>
        </Link>

        <Link to="/resource-allocation/hierarchy" className="ra-nav-tile">
          <span className="ra-nav-tile__label">SBG / ZIC Hierarchy</span>
          <span className="ra-nav-tile__desc">
            Accordion view of employees grouped by SBG and Zonal Incharge
          </span>
        </Link>

        <Link to="/resource-allocation/alerts" className="ra-nav-tile">
          <span className="ra-nav-tile__count">
            {(summary.overallocatedCount + summary.underutilizedCount).toLocaleString()}
          </span>
          <span className="ra-nav-tile__label">Allocation Alerts</span>
          <span className="ra-nav-tile__desc">
            Overallocated, underutilized, shared resources, and multi-project assignments
          </span>
        </Link>
      </nav>
    </div>
  );
}

export default ResourceAllocationDashboardPage;
