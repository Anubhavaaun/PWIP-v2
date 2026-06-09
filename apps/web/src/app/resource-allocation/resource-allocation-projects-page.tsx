import { useMemo, useState } from 'react';
import { DataTable, DataTableColumn, EmptyState, ErrorState, LoadingState } from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { ProjectAllocationDetail, useResourceAllocation } from './resource-allocation-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-allocation-page.css';

/**
 * ResourceAllocationProjectsPage — `/resource-allocation/projects`
 * =============================================================================
 * Project → Employees view. Per project: value, SBG, ZIC, staffing-slab
 * required engineers, allocated count, resource gap.
 *
 * Required engineers derived server-side via the approved staffing slab model.
 * Only projects with projectValueCr > 0 show a required figure; others show —.
 *
 * A notice is shown explaining that PNS/MU/Portfolio Allocation formulas
 * cannot be calculated (MIS lacks duration, complexity, CPI, VWD inputs).
 * =============================================================================
 */

function gapClass(gap: number | null): string {
  if (gap === null) return 'ra-num--neutral';
  if (gap < 0) return 'ra-num--negative';
  if (gap > 0) return 'ra-num--positive';
  return 'ra-num--neutral';
}

function formatGap(gap: number | null): string {
  if (gap === null) return '—';
  if (gap > 0) return `+${gap} surplus`;
  if (gap < 0) return `${Math.abs(gap)} deficit`;
  return 'met';
}

function formatCost(cr: number): string {
  if (cr <= 0) return '—';
  if (cr >= 1000) return `₹${(cr / 1000).toFixed(1)}K Cr`;
  return `₹${cr.toLocaleString(undefined, { maximumFractionDigits: 1 })} Cr`;
}

const COLUMNS: DataTableColumn<ProjectAllocationDetail>[] = [
  {
    key: 'projectCode',
    header: 'Project Code',
  
    render: (row) => <span style={{ fontFamily: 'monospace', fontSize: '0.8em' }}>{row.projectCode}</span>,
  },
  {
    key: 'projectName',
    header: 'Project Name',
  
    render: (row) => (
      <div>
        <div style={{ fontWeight: 600 }}>{row.projectName}</div>
        <div style={{ fontSize: '0.75em', color: 'var(--color-text-secondary)' }}>
          {row.sbgName} · {row.zicName}
        </div>
        {row.employees.length > 0 && (
          <div className="ra-project-list" style={{ marginTop: 4 }}>
            {row.employees.slice(0, 3).map((e) => (
              <div key={e.employeeId} className="ra-project-list__item">
                {e.employeeCode}: {e.name}
              </div>
            ))}
            {row.employees.length > 3 && (
              <div className="ra-project-list__item">+{row.employees.length - 3} more</div>
            )}
          </div>
        )}
      </div>
    ),
  },
  {
    key: 'projectValueCr',
    header: 'Value',
  
    render: (row) => formatCost(row.projectValueCr),
  },
  {
    key: 'status',
    header: 'Status',
  
    render: (row) => row.status,
  },
  {
    key: 'requiredEngineers',
    header: 'Required (Slab)',
  
    render: (row) =>
      row.requiredEngineers !== null ? row.requiredEngineers.toLocaleString() : '—',
  },
  {
    key: 'allocatedCount',
    header: 'Allocated',
  
    render: (row) => row.allocatedCount.toLocaleString(),
  },
  {
    key: 'resourceGap',
    header: 'Gap',
  
    render: (row) => (
      <span className={gapClass(row.resourceGap)}>{formatGap(row.resourceGap)}</span>
    ),
  },
];

export function ResourceAllocationProjectsPage() {
  const { fetchOverview } = useResourceAllocation();
  const { data, isLoading, error } = useQueryResource(
    fetchOverview,
    'Unable to load project allocation data.',
  );
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.toLowerCase().trim();
    if (!q) return data.projects;
    return data.projects.filter(
      (p) =>
        p.projectCode.toLowerCase().includes(q) ||
        p.projectName.toLowerCase().includes(q) ||
        p.sbgName.toLowerCase().includes(q) ||
        p.zicName.toLowerCase().includes(q) ||
        p.status.toLowerCase().includes(q),
    );
  }, [data, search]);

  function handleExport(): void {
    downloadCsv(
      'projects-allocation.csv',
      filtered.map((p) => ({
        'Project Code': p.projectCode,
        'Project Name': p.projectName,
        'SBG': p.sbgName,
        'ZIC': p.zicName,
        'Value (Cr)': p.projectValueCr > 0 ? p.projectValueCr : '',
        'Status': p.status,
        'Required Engineers (Slab)': p.requiredEngineers ?? '',
        'Allocated Engineers': p.allocatedCount,
        'Resource Gap': p.resourceGap ?? '',
        'Employees': p.employees.map((e) => `${e.employeeCode}(${e.allocationPercent}%)`).join('; '),
      })),
    );
  }

  if (isLoading) return <LoadingState label="Loading project allocations…" />;
  if (error) return <ErrorState message={error} />;
  if (!data) return <EmptyState title="No project data available." />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Projects → Employees</h1>
          <p className="page-subtitle">
            {data.projects.length.toLocaleString()} projects · staffing slab model
          </p>
        </div>
        <ExportActions label="Project Allocations" onExportCsv={handleExport} />
      </div>

      <div className="ra-notice">
        Required engineers computed via the approved staffing slab model (by project cost band).
        Projects without cost data show — for required/gap. PNS, MU, Portfolio Allocation, and RHS
        formulas are not calculable from MIS data (duration, complexity, CPI, and VWD inputs absent).
      </div>

      <div className="ra-search">
        <input
          type="search"
          className="ra-search__input"
          placeholder="Search by project code, name, SBG or ZIC…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search projects"
        />
        <span className="ra-search__count">
          {filtered.length.toLocaleString()} of {data.projects.length.toLocaleString()} projects
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No projects match your search." />
      ) : (
        <DataTable<ProjectAllocationDetail>
          caption="Project Allocations"
          columns={COLUMNS}
          rows={filtered}
          getRowKey={(row) => row.projectId}
          initialSortKey="projectCode"
          initialSortDirection="asc"
        />
      )}
    </div>
  );
}

export default ResourceAllocationProjectsPage;
