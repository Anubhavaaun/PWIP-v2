import { useMemo, useState } from 'react';
import { DataTable, DataTableColumn, EmptyState, ErrorState, LoadingState } from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { EmployeeAllocationDetail, useResourceAllocation } from './resource-allocation-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-allocation-page.css';

/**
 * ResourceAllocationAlertsPage — `/resource-allocation/alerts`
 * =============================================================================
 * Four alert categories rendered as tabs:
 *   1. Overallocated — total allocation > 100%
 *   2. Underutilized — total allocation < 50%
 *   3. Shared Resources — employees in org-wide shared pools
 *   4. Multi-Project — employees assigned to 2+ projects
 *
 * Each tab shows a searchable DataTable of the relevant employee subset.
 * =============================================================================
 */

type AlertTab = 'over' | 'under' | 'shared' | 'multi';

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
  
    render: (row) => row.projectCount,
  },
  {
    key: 'totalAllocationPercent',
    header: 'Total Alloc %',
  
    render: (row) => (
      <span className={allocationClass(row)}>{row.totalAllocationPercent}%</span>
    ),
  },
];

const TAB_LABELS: Record<AlertTab, string> = {
  over: 'Overallocated',
  under: 'Underutilized',
  shared: 'Shared Resources',
  multi: 'Multi-Project',
};

const TAB_DESC: Record<AlertTab, string> = {
  over: 'Employees whose combined project allocation exceeds 100%.',
  under: 'Employees whose combined project allocation is below 50% (or unassigned).',
  shared: 'Employees in organisation-wide shared pools — not ZIC-scoped.',
  multi: 'Employees assigned to two or more projects simultaneously.',
};

export function ResourceAllocationAlertsPage() {
  const { fetchOverview } = useResourceAllocation();
  const { data, isLoading, error } = useQueryResource(
    fetchOverview,
    'Unable to load alert data.',
  );
  const [activeTab, setActiveTab] = useState<AlertTab>('over');
  const [search, setSearch] = useState('');

  const tabSets = useMemo(() => {
    if (!data) return { over: [], under: [], shared: [], multi: [] };
    return {
      over: data.employees.filter((e) => e.isOverallocated),
      under: data.employees.filter((e) => e.isUnderutilized),
      shared: data.employees.filter((e) => e.isSharedPool),
      multi: data.employees.filter((e) => e.isMultiProject),
    };
  }, [data]);

  const filtered = useMemo(() => {
    const rows = tabSets[activeTab];
    const q = search.toLowerCase().trim();
    if (!q) return rows;
    return rows.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.sbgName.toLowerCase().includes(q) ||
        (e.zicName ?? '').toLowerCase().includes(q) ||
        (e.designation ?? '').toLowerCase().includes(q),
    );
  }, [tabSets, activeTab, search]);

  function handleExport(): void {
    downloadCsv(
      `allocation-alerts-${activeTab}.csv`,
      filtered.map((e) => ({
        Category: TAB_LABELS[activeTab],
        'Employee Code': e.employeeCode,
        Name: e.name,
        Designation: e.designation ?? '',
        Grade: e.gradeCode,
        SBG: e.sbgName,
        ZIC: e.zicName ?? (e.isSharedPool ? 'Shared' : ''),
        'Project Count': e.projectCount,
        'Total Allocation %': e.totalAllocationPercent,
      })),
    );
  }

  if (isLoading) return <LoadingState label="Loading allocation alerts…" />;
  if (error) return <ErrorState message={error} />;
  if (!data) return <EmptyState title="No alert data available." />;

  const tabs: AlertTab[] = ['over', 'under', 'shared', 'multi'];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Allocation Alerts</h1>
          <p className="page-subtitle">
            {tabSets.over.length} overallocated · {tabSets.under.length} underutilized ·{' '}
            {tabSets.shared.length} shared · {tabSets.multi.length} multi-project
          </p>
        </div>
        <ExportActions label="Allocation Alerts" onExportCsv={handleExport} />
      </div>

      {/* Tab bar */}
      <div role="tablist" style={{ display: 'flex', gap: 8, marginBottom: 24, borderBottom: '1px solid var(--color-border)', paddingBottom: 0 }}>
        {tabs.map((tab) => (
          <button
            key={tab}
            role="tab"
            aria-selected={activeTab === tab}
            onClick={() => { setActiveTab(tab); setSearch(''); }}
            style={{
              padding: '8px 16px',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              fontWeight: activeTab === tab ? 700 : 400,
              color: activeTab === tab ? 'var(--color-brand-primary)' : 'var(--color-text-secondary)',
              borderBottom: activeTab === tab ? '2px solid var(--color-brand-primary)' : '2px solid transparent',
              fontSize: 'var(--text-sm)',
            }}
          >
            {TAB_LABELS[tab]}
            <span style={{ marginLeft: 6, fontSize: '0.8em', opacity: 0.75 }}>
              ({tabSets[tab].length})
            </span>
          </button>
        ))}
      </div>

      <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)', marginBottom: 16 }}>
        {TAB_DESC[activeTab]}
      </p>

      {tabSets[activeTab].length === 0 ? (
        <EmptyState title={`No ${TAB_LABELS[activeTab].toLowerCase()} employees.`} />
      ) : (
        <>
          <div className="ra-search">
            <input
              type="search"
              className="ra-search__input"
              placeholder="Search by name, code, SBG or ZIC…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search employees"
            />
            <span className="ra-search__count">
              {filtered.length.toLocaleString()} of {tabSets[activeTab].length.toLocaleString()} employees
            </span>
          </div>

          {filtered.length === 0 ? (
            <EmptyState title="No employees match your search." />
          ) : (
            <DataTable<EmployeeAllocationDetail>
              caption="Allocation Alerts"
              columns={COLUMNS}
              rows={filtered}
              getRowKey={(row) => row.employeeId}
              initialSortKey="totalAllocationPercent"
              initialSortDirection="desc"
            />
          )}
        </>
      )}
    </div>
  );
}

export default ResourceAllocationAlertsPage;
