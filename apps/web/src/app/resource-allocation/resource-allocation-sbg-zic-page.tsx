import { useMemo, useState } from 'react';
import { EmptyState, ErrorState, LoadingState } from '@pwip/command-components';
import { ExportActions, downloadCsv } from '../layout/export-actions';
import { EmployeeAllocationDetail, useResourceAllocation } from './resource-allocation-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './resource-allocation-page.css';

/**
 * ResourceAllocationSbgZicPage — `/resource-allocation/hierarchy`
 * =============================================================================
 * Two-level accordion: SBG → ZIC → employee table.
 * Also shows shared (zicId = null) employees at the SBG level.
 * =============================================================================
 */

interface ZicGroup {
  zicCode: string | null;
  zicName: string | null;
  isShared: boolean;
  employees: EmployeeAllocationDetail[];
}

interface SbgGroup {
  sbgCode: string;
  sbgName: string;
  zics: ZicGroup[];
  totalEmployees: number;
}

function groupBySbgZic(employees: EmployeeAllocationDetail[]): SbgGroup[] {
  const sbgMap = new Map<string, Map<string, EmployeeAllocationDetail[]>>();

  for (const emp of employees) {
    const sbgKey = emp.sbgCode || '__unknown__';
    if (!sbgMap.has(sbgKey)) sbgMap.set(sbgKey, new Map());
    const zicKey = emp.zicCode ?? '__shared__';
    const zicMap = sbgMap.get(sbgKey) as Map<string, typeof employees>;
    if (!zicMap.has(zicKey)) zicMap.set(zicKey, []);
    (zicMap.get(zicKey) as typeof employees).push(emp);
  }

  const sbgMeta = new Map<string, { sbgName: string; zicNames: Map<string, string | null> }>();
  for (const emp of employees) {
    const sbgKey = emp.sbgCode || '__unknown__';
    if (!sbgMeta.has(sbgKey)) sbgMeta.set(sbgKey, { sbgName: emp.sbgName, zicNames: new Map() });
    const zicKey = emp.zicCode ?? '__shared__';
    (sbgMeta.get(sbgKey) as { sbgName: string; zicNames: Map<string, string | null> }).zicNames.set(zicKey, emp.zicName);
  }

  return [...sbgMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([sbgCode, zicMap]) => {
      const meta = sbgMeta.get(sbgCode);
      const zics: ZicGroup[] = [...zicMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([zicKey, emps]) => ({
          zicCode: zicKey === '__shared__' ? null : zicKey,
          zicName: meta?.zicNames.get(zicKey) ?? null,
          isShared: zicKey === '__shared__',
          employees: emps.sort((a, b) => a.name.localeCompare(b.name)),
        }));
      const totalEmployees = zics.reduce((s, z) => s + z.employees.length, 0);
      return {
        sbgCode: sbgCode === '__unknown__' ? '' : sbgCode,
        sbgName: meta?.sbgName ?? sbgCode,
        zics,
        totalEmployees,
      };
    });
}

function EmployeeRow({ emp }: { emp: EmployeeAllocationDetail }) {
  const allocClass = emp.isOverallocated
    ? 'ra-alloc ra-alloc--over'
    : emp.isUnderutilized
      ? 'ra-alloc ra-alloc--under'
      : 'ra-alloc ra-alloc--ok';

  return (
    <tr>
      <td style={{ fontFamily: 'monospace', fontSize: '0.8em' }}>{emp.employeeCode}</td>
      <td>
        {emp.name}
        {emp.designation && (
          <div style={{ fontSize: '0.75em', color: 'var(--color-text-secondary)' }}>
            {emp.designation}
          </div>
        )}
      </td>
      <td>{emp.gradeCode}</td>
      <td>{emp.projectCount}</td>
      <td>
        <span className={allocClass}>{emp.totalAllocationPercent}%</span>
      </td>
    </tr>
  );
}

function ZicAccordion({ zic, open, onToggle }: {
  zic: ZicGroup;
  open: boolean;
  onToggle: () => void;
}) {
  const label = zic.isShared
    ? 'Shared Pool (no Zonal Incharge)'
    : (zic.zicName ?? zic.zicCode ?? 'Unknown ZIC');

  const overCount = zic.employees.filter((e) => e.isOverallocated).length;
  const underCount = zic.employees.filter((e) => e.isUnderutilized).length;

  return (
    <div className="ra-accordion-item" style={{ marginTop: 8 }}>
      <div
        className="ra-accordion-header"
        onClick={onToggle}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onToggle()}
      >
        <span className="ra-accordion-title">
          {zic.isShared ? <em>{label}</em> : label}
        </span>
        <span className="ra-accordion-meta">
          {zic.employees.length} employee{zic.employees.length !== 1 ? 's' : ''}
          {overCount > 0 && (
            <span className="ra-alert-chip ra-alert-chip--over" style={{ marginLeft: 8 }}>
              {overCount} over
            </span>
          )}
          {underCount > 0 && (
            <span className="ra-alert-chip ra-alert-chip--under" style={{ marginLeft: 8 }}>
              {underCount} under
            </span>
          )}
          <span style={{ marginLeft: 12 }}>{open ? '▲' : '▼'}</span>
        </span>
      </div>
      {open && (
        <div className="ra-accordion-body">
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85em' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                <th style={{ textAlign: 'left', padding: '4px 8px' }}>Code</th>
                <th style={{ textAlign: 'left', padding: '4px 8px' }}>Name / Designation</th>
                <th style={{ textAlign: 'left', padding: '4px 8px' }}>Grade</th>
                <th style={{ textAlign: 'right', padding: '4px 8px' }}>Projects</th>
                <th style={{ textAlign: 'right', padding: '4px 8px' }}>Total %</th>
              </tr>
            </thead>
            <tbody>
              {zic.employees.map((emp) => (
                <EmployeeRow key={emp.employeeId} emp={emp} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SbgAccordion({ sbg, search }: { sbg: SbgGroup; search: string }) {
  const [expanded, setExpanded] = useState(false);
  const [openZics, setOpenZics] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    if (!search) return sbg;
    const q = search.toLowerCase();
    const zics = sbg.zics
      .map((z) => ({
        ...z,
        employees: z.employees.filter(
          (e) =>
            e.name.toLowerCase().includes(q) ||
            e.employeeCode.toLowerCase().includes(q) ||
            (e.designation ?? '').toLowerCase().includes(q) ||
            e.gradeCode.toLowerCase().includes(q),
        ),
      }))
      .filter((z) => z.employees.length > 0);
    return { ...sbg, zics, totalEmployees: zics.reduce((s, z) => s + z.employees.length, 0) };
  }, [sbg, search]);

  if (filtered.totalEmployees === 0) return null;

  function toggleZic(key: string) {
    setOpenZics((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div className="ra-accordion-item">
      <div
        className="ra-accordion-header"
        onClick={() => setExpanded((v) => !v)}
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setExpanded((v) => !v)}
      >
        <span className="ra-accordion-title">{filtered.sbgName}</span>
        <span className="ra-accordion-meta">
          {filtered.totalEmployees} employees · {filtered.zics.length} ZICs
          <span style={{ marginLeft: 12 }}>{expanded ? '▲' : '▼'}</span>
        </span>
      </div>
      {expanded && (
        <div className="ra-accordion-body">
          <div className="ra-accordion">
            {filtered.zics.map((zic) => {
              const key = zic.zicCode ?? '__shared__';
              return (
                <ZicAccordion
                  key={key}
                  zic={zic}
                  open={openZics.has(key)}
                  onToggle={() => toggleZic(key)}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function ResourceAllocationSbgZicPage() {
  const { fetchOverview } = useResourceAllocation();
  const { data, isLoading, error } = useQueryResource(
    fetchOverview,
    'Unable to load hierarchy data.',
  );
  const [search, setSearch] = useState('');

  const sbgGroups = useMemo(
    () => (data ? groupBySbgZic(data.employees) : []),
    [data],
  );

  function handleExport(): void {
    if (!data) return;
    downloadCsv(
      'hierarchy-allocation.csv',
      data.employees.map((e) => ({
        'SBG Code': e.sbgCode,
        'SBG Name': e.sbgName,
        'ZIC Code': e.zicCode ?? '',
        'ZIC Name': e.zicName ?? (e.isSharedPool ? 'Shared' : ''),
        'Employee Code': e.employeeCode,
        'Name': e.name,
        'Designation': e.designation ?? '',
        'Grade': e.gradeCode,
        'Projects': e.projectCount,
        'Total Allocation %': e.totalAllocationPercent,
      })),
    );
  }

  if (isLoading) return <LoadingState label="Loading hierarchy…" />;
  if (error) return <ErrorState message={error} />;
  if (!data) return <EmptyState title="No hierarchy data available." />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">SBG / ZIC Hierarchy</h1>
          <p className="page-subtitle">
            {sbgGroups.length} SBGs · {data.employees.length.toLocaleString()} employees
          </p>
        </div>
        <ExportActions label="Hierarchy" onExportCsv={handleExport} />
      </div>

      <div className="ra-search">
        <input
          type="search"
          className="ra-search__input"
          placeholder="Search employees within hierarchy…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search employees in hierarchy"
        />
      </div>

      <div className="ra-accordion">
        {sbgGroups.map((sbg) => (
          <SbgAccordion key={sbg.sbgCode || '__unknown__'} sbg={sbg} search={search} />
        ))}
      </div>
    </div>
  );
}

export default ResourceAllocationSbgZicPage;
