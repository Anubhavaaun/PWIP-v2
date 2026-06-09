import { useMemo, useState } from 'react';
import { DataTable, DataTableColumn, EmptyState, ErrorState, LoadingState } from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { EmployeeAllocationDetail, useResourceAllocation } from './resource-allocation-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-allocation-page.css';

/**
 * ResourceAllocationEmployeesPage — `/resource-allocation/employees`
 * =============================================================================
 * Employee → Projects view. For every active employee:
 *   Employee Code, Name, Designation, Grade, SBG, ZIC, Project Count,
 *   Total Allocation %, flags for multi-project / overallocated / underutilized.
 *
 * Row drill-down: hovering shows projects inline (listed under the name cell).
 * Searchable by name, code, SBG, ZIC, designation.
 * =============================================================================
 */

function allocationClass(emp: EmployeeAllocationDetail): string {
  if (emp.isOverallocated) return 'ra-alloc ra-alloc--over';
  if (emp.isUnderutilized) return 'ra-alloc ra-alloc--under';
  return 'ra-alloc ra-alloc--ok';
}

const COLUMNS: DataTableColumn<EmployeeAllocationDetail>[] = [
  {
    key: 'employeeCode',
    header: 'Emp Code',
  
    render: (row) => <span style={{ fontFamily: 'monospace', fontSize: '0.8em' }}>{row.employeeCode}</span>,
  },
  {
    key: 'name',
    header: 'Name',
  
    render: (row) => (
      <div>
        <div style={{ fontWeight: 600 }}>{row.name}</div>
        {row.designation && (
          <div style={{ fontSize: '0.75em', color: 'var(--color-text-secondary)' }}>
            {row.designation}
          </div>
        )}
        {row.projects.length > 0 && (
          <div className="ra-project-list" style={{ marginTop: 4 }}>
            {row.projects.slice(0, 3).map((p) => (
              <div key={p.projectId} className="ra-project-list__item">
                {p.projectCode}: {p.projectName}
              </div>
            ))}
            {row.projects.length > 3 && (
              <div className="ra-project-list__item">
                +{row.projects.length - 3} more
              </div>
            )}
          </div>
        )}
      </div>
    ),
  },
  {
    key: 'gradeCode',
    header: 'Grade',
  
    render: (row) => row.gradeCode,
  },
  {
    key: 'sbgName',
    header: 'SBG',
  
    render: (row) => row.sbgName || '—',
  },
  {
    key: 'zicName',
    header: 'ZIC',
  
    render: (row) => row.zicName || (row.isSharedPool ? <em style={{ color: 'var(--color-info)' }}>Shared</em> : '—'),
  },
  {
    key: 'projectCount',
    header: 'Projects',
  
    render: (row) => (
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>
        {row.projectCount}
        {row.isMultiProject && (
          <span className="ra-alert-chip ra-alert-chip--multi" style={{ marginLeft: 6 }}>
            multi
          </span>
        )}
      </span>
    ),
  },
  {
    key: 'totalAllocationPercent',
    header: 'Total Alloc %',
  
    render: (row) => (
      <span className={allocationClass(row)}>
        {row.totalAllocationPercent}%
        {row.isOverallocated && (
          <span className="ra-alert-chip ra-alert-chip--over" style={{ marginLeft: 6 }}>
            over
          </span>
        )}
        {row.isUnderutilized && !row.isOverallocated && (
          <span className="ra-alert-chip ra-alert-chip--under" style={{ marginLeft: 6 }}>
            under
          </span>
        )}
      </span>
    ),
  },
];

export function ResourceAllocationEmployeesPage() {
  const { fetchOverview } = useResourceAllocation();
  const { data, isLoading, error } = useQueryResource(
    fetchOverview,
    'Unable to load employee allocation data.',
  );
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.toLowerCase().trim();
    if (!q) return data.employees;
    return data.employees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.sbgName.toLowerCase().includes(q) ||
        (e.zicName ?? '').toLowerCase().includes(q) ||
        (e.designation ?? '').toLowerCase().includes(q) ||
        e.gradeCode.toLowerCase().includes(q),
    );
  }, [data, search]);

  function handleExport(): void {
    downloadCsv(
      'employees-allocation.csv',
      filtered.map((e) => ({
        'Employee Code': e.employeeCode,
        'Name': e.name,
        'Designation': e.designation ?? '',
        'Grade': e.gradeCode,
        'SBG': e.sbgName,
        'ZIC': e.zicName ?? (e.isSharedPool ? 'Shared' : ''),
        'Shared Pool': e.isSharedPool ? 'Yes' : 'No',
        'Project Count': e.projectCount,
        'Total Allocation %': e.totalAllocationPercent,
        'Multi-Project': e.isMultiProject ? 'Yes' : 'No',
        'Overallocated': e.isOverallocated ? 'Yes' : 'No',
        'Underutilized': e.isUnderutilized ? 'Yes' : 'No',
        'Projects': e.projects.map((p) => `${p.projectCode}(${p.allocationPercent}%)`).join('; '),
      })),
    );
  }

  if (isLoading) return <LoadingState label="Loading employee allocations…" />;
  if (error) return <ErrorState message={error} />;
  if (!data) return <EmptyState title="No employee data available." />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Employees → Projects</h1>
          <p className="page-subtitle">
            {data.employees.length.toLocaleString()} employees · allocation by project
          </p>
        </div>
        <ExportActions label="Employee Allocations" onExportCsv={handleExport} />
      </div>

      <div className="ra-search">
        <input
          type="search"
          className="ra-search__input"
          placeholder="Search by name, code, SBG, ZIC, grade or designation…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search employees"
        />
        <span className="ra-search__count">
          {filtered.length.toLocaleString()} of {data.employees.length.toLocaleString()} employees
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No employees match your search." />
      ) : (
        <DataTable<EmployeeAllocationDetail>
          caption="Employee Allocations"
          columns={COLUMNS}
          rows={filtered}
          getRowKey={(row) => row.employeeId}
          initialSortKey="name"
          initialSortDirection="asc"
        />
      )}
    </div>
  );
}

export default ResourceAllocationEmployeesPage;
