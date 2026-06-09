import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, DataTableColumn, ErrorState, LoadingState, StatusBadge, toneForProjectStatus } from '@pwip/command-components';
import { FeatureGate } from '../feature-flags/feature-gate';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { ProjectStaffingSummary, useOrganizationQuery } from '../organization-query/organization-query-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './organization-page.css';

/**
 * ProjectStaffingPage — `/organization/project-staffing`
 * =============================================================================
 * Renders `GET /organization-query/project-staffing` (Phase 1.3 Query 3) as a
 * sortable, filterable metrics table covering exactly what the spec names:
 * "Project, Assigned Employees, Allocation Count, Utilization Metrics".
 *
 * "Utilization Metrics" (plural, and not a single named field on the backend
 * type) is rendered as the three related figures
 * `OrganizationQueryService.computeProjectStaffingSummary` actually produces
 * — total / average / utilization-percent allocation — rather than picking
 * just one and discarding the rest; a staffing reviewer needs to see how a
 * project's total commitment splits across its assigned headcount, not just
 * the headline percentage.
 *
 * === The "Intelligence" column — Phase 2.5's drill-down entry point ===
 * A trailing, unsortable column rendering a `<FeatureGate flag="project-
 * intelligence">`-gated `<Link>` into `ProjectIntelligencePage`
 * (`/organization/projects/:projectId/intelligence`) — the discovery surface
 * for that page. It is deliberately NOT a static `<SidebarNav>` entry: that
 * page is project-SCOPED (`:projectId`-parameterized), so there is no single
 * link a sidebar could gate the way it gates the five flat Organization Query
 * routes. Drilling down from the row whose project you already care about is
 * the natural entry point — and gating the LINK (rather than the route, which
 * stays guarded only by `<RequirePermission permission="project.read">`,
 * mirroring the backend controller's own posture — see `App`'s header) keeps
 * feature-flag gating exactly where the rest of this codebase keeps it: a
 * frontend-rendering concern, never a backend-enforcement one (no controller
 * anywhere carries `@RequireFeatureFlag`; see that decorator's header).
 * =============================================================================
 */
export function ProjectStaffingPage() {
  const { fetchProjectStaffing } = useOrganizationQuery();
  const { data, isLoading, error } = useQueryResource(
    fetchProjectStaffing,
    'Unable to load project staffing right now.',
  );

  const columns = useMemo<DataTableColumn<ProjectStaffingSummary>[]>(
    () => [
      {
        key: 'project',
        header: 'Project',
        render: (row) => (
          <div>
            <div>{row.projectName}</div>
            <div className="organization-page__cell-meta">{row.projectCode}</div>
          </div>
        ),
        sortAccessor: (row) => row.projectName,
      },
      {
        key: 'status',
        header: 'Status',
        render: (row) => <StatusBadge label={row.status} tone={toneForProjectStatus(row.status)} />,
        sortAccessor: (row) => row.status,
        align: 'center',
      },
      {
        key: 'assigned',
        header: 'Assigned Employees',
        render: (row) => row.totalAssignedEmployees,
        sortAccessor: (row) => row.totalAssignedEmployees,
        align: 'right',
      },
      {
        key: 'allocations',
        header: 'Allocation Count',
        render: (row) => row.activeAllocations,
        sortAccessor: (row) => row.activeAllocations,
        align: 'right',
      },
      {
        key: 'totalAllocation',
        header: 'Total Allocation %',
        render: (row) => `${row.totalAllocationPercent.toFixed(2)}%`,
        sortAccessor: (row) => row.totalAllocationPercent,
        align: 'right',
      },
      {
        key: 'averageAllocation',
        header: 'Average Allocation %',
        render: (row) => `${row.averageAllocationPercent.toFixed(2)}%`,
        sortAccessor: (row) => row.averageAllocationPercent,
        align: 'right',
      },
      {
        key: 'utilization',
        header: 'Allocation Utilization %',
        render: (row) => `${row.allocationUtilizationPercent.toFixed(2)}%`,
        sortAccessor: (row) => row.allocationUtilizationPercent,
        align: 'right',
      },
      {
        key: 'intelligence',
        header: 'Intelligence',
        render: (row) => (
          <FeatureGate flag="project-intelligence">
            <Link to={`/organization/projects/${row.projectId}/intelligence`} className="organization-page__link">
              View intelligence →
            </Link>
          </FeatureGate>
        ),
        align: 'center',
      },
    ],
    [],
  );

  return (
    <div className="organization-page">
      <header className="organization-page__header">
        <div className="organization-page__header-row">
          <div>
            <h1 className="organization-page__title">Project Staffing</h1>
            <p className="organization-page__subtitle">
              Assigned headcount, allocation counts, and utilization metrics for every project.
            </p>
          </div>
          <ExportActions label="Project Staffing" onExportCsv={data ? () => downloadCsv('project-staffing.csv', data.map((r) => ({ Project: r.projectName, Code: r.projectCode, Status: r.status, 'Assigned Employees': r.totalAssignedEmployees, 'Active Allocations': r.activeAllocations, 'Total Allocation %': r.totalAllocationPercent, 'Avg Allocation %': r.averageAllocationPercent }))) : undefined} />
        </div>
      </header>

      <div className="organization-page__body">
        {isLoading && <LoadingState label="Loading project staffing…" />}
        {!isLoading && error && <ErrorState message={error} />}
        {!isLoading && !error && data && (
          <DataTable<ProjectStaffingSummary>
            caption="Project staffing summary"
            columns={columns}
            rows={data}
            getRowKey={(row) => row.projectId}
            filterAccessor={(row) => `${row.projectCode} ${row.projectName} ${row.status}`}
            filterPlaceholder="Filter by project code, name, or status…"
            initialSortKey="utilization"
            initialSortDirection="desc"
            emptyTitle="No projects found"
            emptyDescription="There are no staffed projects to display yet."
          />
        )}
      </div>
    </div>
  );
}

export default ProjectStaffingPage;
