import { ReactNode, useCallback, useState } from 'react';
import { EmptyState, ErrorState, LoadingState, StatusBadge, StatusBadgeTone, toneForActive } from '@pwip/command-components';
import { ExportActions } from '../layout/export-actions';
import {
  OrgTreeEmployee,
  OrgTreeEmployeePool,
  OrgTreeSbg,
  OrgTreeZic,
  useOrganizationQuery,
} from '../organization-query/organization-query-context';
import { useQueryResource } from '../organization-query/use-query-resource';
import './organization-page.css';
import './organization-tree-page.css';

/**
 * OrganizationTreePage — `/organization/tree`
 * =============================================================================
 * Renders `GET /organization-query/tree` (Phase 1.3 Query 1) as an
 * expand/collapse tree: SBG → ZIC → Pool → Employee, plus the
 * organization's shared employee pools (those with no single owning ZIC —
 * see `OrganizationQueryService.getOrganizationTree`'s header for why they're
 * surfaced as a separate top-level branch rather than forced under one).
 *
 * Expand/collapse state lives here, as a `Set<string>` of currently-expanded
 * node ids — a flat set rather than per-node `useState` because the tree's
 * shape is entirely server-driven and arbitrarily deep; one Set scales to any
 * depth without each `<TreeNode>` needing to know how to manage its own
 * mount/unmount lifecycle relative to its parent's.
 * =============================================================================
 */

type TreeNodeKind = 'sbg' | 'zic' | 'pool' | 'employee';

function nodeId(kind: TreeNodeKind, id: string): string {
  return `${kind}:${id}`;
}

interface ExpandableRowProps {
  nodeKey: string;
  expanded: boolean;
  onToggle: (key: string) => void;
  depth: number;
  badge?: { label: string; tone: StatusBadgeTone };
  label: string;
  meta?: string;
  hasChildren: boolean;
  children?: ReactNode;
}

function ExpandableRow({ nodeKey, expanded, onToggle, depth, badge, label, meta, hasChildren, children }: ExpandableRowProps) {
  return (
    <li className="org-tree__node" style={{ ['--org-tree-depth' as string]: depth }}>
      <div className="org-tree__row">
        {hasChildren ? (
          <button
            type="button"
            className="org-tree__toggle"
            onClick={() => onToggle(nodeKey)}
            aria-expanded={expanded}
          >
            <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
            <span className="sr-only">{expanded ? 'Collapse' : 'Expand'} {label}</span>
          </button>
        ) : (
          <span className="org-tree__toggle org-tree__toggle--leaf" aria-hidden="true" />
        )}
        <span className="org-tree__label">{label}</span>
        {meta && <span className="org-tree__meta">{meta}</span>}
        {badge && <StatusBadge label={badge.label} tone={badge.tone} />}
      </div>
      {hasChildren && expanded && <ul className="org-tree__children">{children}</ul>}
    </li>
  );
}

function EmployeeNode({ employee, depth, expanded, onToggle }: { employee: OrgTreeEmployee; depth: number; expanded: Set<string>; onToggle: (key: string) => void }) {
  const key = nodeId('employee', employee.id);
  return (
    <ExpandableRow
      nodeKey={key}
      expanded={expanded.has(key)}
      onToggle={onToggle}
      depth={depth}
      label={`${employee.name} (${employee.employeeCode})`}
      hasChildren={false}
      badge={{ label: employee.isActive ? 'Active' : 'Inactive', tone: toneForActive(employee.isActive) }}
    />
  );
}

function PoolNode({ pool, depth, expanded, onToggle }: { pool: OrgTreeEmployeePool; depth: number; expanded: Set<string>; onToggle: (key: string) => void }) {
  const key = nodeId('pool', pool.id);
  return (
    <ExpandableRow
      nodeKey={key}
      expanded={expanded.has(key)}
      onToggle={onToggle}
      depth={depth}
      label={`${pool.name} (${pool.code})`}
      meta={`${pool.employees.length} employee${pool.employees.length === 1 ? '' : 's'}`}
      hasChildren={pool.employees.length > 0}
      badge={{ label: pool.isActive ? 'Active' : 'Inactive', tone: toneForActive(pool.isActive) }}
    >
      {pool.employees.map((employee) => (
        <EmployeeNode key={employee.id} employee={employee} depth={depth + 1} expanded={expanded} onToggle={onToggle} />
      ))}
    </ExpandableRow>
  );
}

function ZicNode({ zic, depth, expanded, onToggle }: { zic: OrgTreeZic; depth: number; expanded: Set<string>; onToggle: (key: string) => void }) {
  const key = nodeId('zic', zic.id);
  return (
    <ExpandableRow
      nodeKey={key}
      expanded={expanded.has(key)}
      onToggle={onToggle}
      depth={depth}
      label={`${zic.name} (${zic.code})`}
      meta={`${zic.employeePools.length} pool${zic.employeePools.length === 1 ? '' : 's'}`}
      hasChildren={zic.employeePools.length > 0}
      badge={{ label: zic.isActive ? 'Active' : 'Inactive', tone: toneForActive(zic.isActive) }}
    >
      {zic.employeePools.map((pool) => (
        <PoolNode key={pool.id} pool={pool} depth={depth + 1} expanded={expanded} onToggle={onToggle} />
      ))}
    </ExpandableRow>
  );
}

function SbgNode({ sbg, depth, expanded, onToggle }: { sbg: OrgTreeSbg; depth: number; expanded: Set<string>; onToggle: (key: string) => void }) {
  const key = nodeId('sbg', sbg.id);
  return (
    <ExpandableRow
      nodeKey={key}
      expanded={expanded.has(key)}
      onToggle={onToggle}
      depth={depth}
      label={`${sbg.name} (${sbg.code})`}
      meta={`${sbg.zics.length} ZIC${sbg.zics.length === 1 ? '' : 's'}`}
      hasChildren={sbg.zics.length > 0}
      badge={{ label: sbg.isActive ? 'Active' : 'Inactive', tone: toneForActive(sbg.isActive) }}
    >
      {sbg.zics.map((zic) => (
        <ZicNode key={zic.id} zic={zic} depth={depth + 1} expanded={expanded} onToggle={onToggle} />
      ))}
    </ExpandableRow>
  );
}

export function OrganizationTreePage() {
  const { fetchOrganizationTree } = useOrganizationQuery();
  const { data, isLoading, error } = useQueryResource(
    fetchOrganizationTree,
    'Unable to load the organization tree right now.',
  );
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = useCallback((key: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const isEmpty = !!data && data.sbgs.length === 0 && data.sharedEmployeePools.length === 0;

  return (
    <div className="organization-page">
      <header className="organization-page__header">
        <div className="organization-page__header-row">
          <div>
            <h1 className="organization-page__title">Organization Tree</h1>
            <p className="organization-page__subtitle">
              SBGs, ZICs, employee pools, and employees — expand a node to see what it contains.
            </p>
          </div>
          <ExportActions label="Organization Tree" />
        </div>
      </header>

      <div className="organization-page__body">
        {isLoading && <LoadingState label="Loading organization tree…" />}
        {!isLoading && error && <ErrorState message={error} />}
        {!isLoading && !error && isEmpty && (
          <EmptyState title="No organization data found" description="There are no SBGs or shared pools to display yet." />
        )}
        {!isLoading && !error && data && !isEmpty && (
          <ul className="org-tree" aria-label="Organization tree">
            {data.sbgs.map((sbg) => (
              <SbgNode key={sbg.id} sbg={sbg} depth={0} expanded={expanded} onToggle={toggle} />
            ))}
            {data.sharedEmployeePools.length > 0 && (
              <li className="org-tree__node" style={{ ['--org-tree-depth' as string]: 0 }}>
                <div className="org-tree__row org-tree__row--section">
                  <span className="org-tree__toggle org-tree__toggle--leaf" aria-hidden="true" />
                  <span className="org-tree__label">Shared Employee Pools</span>
                  <span className="org-tree__meta">
                    {data.sharedEmployeePools.length} pool{data.sharedEmployeePools.length === 1 ? '' : 's'}
                  </span>
                </div>
                <ul className="org-tree__children">
                  {data.sharedEmployeePools.map((pool) => (
                    <PoolNode key={pool.id} pool={pool} depth={1} expanded={expanded} onToggle={toggle} />
                  ))}
                </ul>
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

export default OrganizationTreePage;
