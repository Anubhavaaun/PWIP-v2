import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState, SummaryCard } from '@pwip/command-components';
import {
  EmployeeAllocationSummary,
  PoolCapacitySummary,
  UtilizationSummary,
  useOrganizationQuery,
} from '../organization-query/organization-query-context';
import './dashboard-home.css';

/**
 * DashboardHome
 * =============================================================================
 * The **Dashboard Home** named in the Phase 1.4 spec — the landing page once
 * inside the application shell, and the first place a user sees the
 * Organization Query Layer (Phase 1.3) brought to life:
 *
 *   - Organization summary cards   → from `GET /organization-query/utilization`
 *   - Pool utilization summary     → from `GET /organization-query/pool-capacity`
 *   - Employee utilization summary → from `GET /organization-query/employee-allocation`
 *   - Quick navigation tiles       → `<SummaryCard onClick=...>` to each
 *     Organization Query page (see `SummaryCard`'s header: "doubles as a
 *     navigation tile when given an `onClick`" — exactly this use)
 *
 * Three independent fetches, three independent loading/error lifecycles —
 * deliberately *not* combined into one `Promise.all` whose failure would
 * blank the entire page. A user whose `pool-capacity` call times out should
 * still see their organization roll-up and employee summary; each section
 * owns its own `(loading, error, data)` triplet, mirroring `AuditTimeline`'s
 * "own your own async state" convention — just three times, once per section.
 * =============================================================================
 */

const NAV_TILES = [
  { to: '/organization/tree', label: 'Organization Tree', description: 'Browse the SBG → ZIC → Pool → Employee hierarchy' },
  { to: '/organization/pool-capacity', label: 'Pool Capacity', description: 'Capacity and utilization by employee pool' },
  { to: '/organization/project-staffing', label: 'Project Staffing', description: 'Assigned headcount and allocation by project' },
  { to: '/organization/employee-utilization', label: 'Employee Utilization', description: 'Per-employee allocation and overallocation flags' },
  { to: '/organization/utilization', label: 'Utilization Summary', description: 'Organization, SBG, ZIC, and pool roll-ups' },
];

function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

export function DashboardHome() {
  const { fetchUtilizationSummary, fetchPoolCapacity, fetchEmployeeAllocation } = useOrganizationQuery();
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

  return (
    <div className="dashboard-home">
      <header className="dashboard-home__header">
        <h1 className="dashboard-home__title">Dashboard</h1>
        <p className="dashboard-home__subtitle">
          A live view of your organization, sourced from the Organization Query Layer.
        </p>
      </header>

      <section className="dashboard-home__section" aria-labelledby="dashboard-org-summary">
        <h2 className="dashboard-home__section-title" id="dashboard-org-summary">
          Organization Summary
        </h2>

        {utilizationLoading && <LoadingState label="Loading organization summary…" />}
        {!utilizationLoading && utilizationError && (
          <ErrorState message={utilizationError} />
        )}
        {!utilizationLoading && !utilizationError && utilization && (
          <div className="dashboard-home__cards">
            <SummaryCard
              label="Total Employees"
              value={utilization.organization.employeeCount}
              description="Across the entire organization"
            />
            <SummaryCard
              label="Allocated"
              value={utilization.organization.allocatedCount}
              description="Holding at least one active allocation"
            />
            <SummaryCard
              label="Available"
              value={utilization.organization.availableCount}
              description="Not currently allocated"
            />
            <SummaryCard
              label="Organization Utilization"
              value={formatPercent(utilization.organization.utilizationPercent)}
              description={`${utilization.sbgs.length} SBGs · ${utilization.zics.length} ZICs · ${utilization.employeePools.length} pools`}
            />
          </div>
        )}
        {!utilizationLoading && !utilizationError && !utilization && (
          <EmptyState title="No organization data available" description="There is no utilization summary to display yet." />
        )}
      </section>

      <section className="dashboard-home__section" aria-labelledby="dashboard-pool-summary">
        <h2 className="dashboard-home__section-title" id="dashboard-pool-summary">
          Pool Utilization Summary
        </h2>

        {poolsLoading && <LoadingState label="Loading pool utilization…" />}
        {!poolsLoading && poolsError && <ErrorState message={poolsError} />}
        {!poolsLoading && !poolsError && pools.length > 0 && (
          <div className="dashboard-home__cards">
            <SummaryCard label="Pools" value={pools.length} description="Employee pools across the organization" />
            <SummaryCard
              label="Average Utilization"
              value={formatPercent(averagePoolUtilization)}
              description="Mean of each pool's average utilization"
            />
            <SummaryCard label="Available Employees" value={totalAvailable} description="Summed across all pools" />
          </div>
        )}
        {!poolsLoading && !poolsError && pools.length === 0 && (
          <EmptyState title="No pools found" description="There are no employee pools to summarize yet." />
        )}
      </section>

      <section className="dashboard-home__section" aria-labelledby="dashboard-employee-summary">
        <h2 className="dashboard-home__section-title" id="dashboard-employee-summary">
          Employee Utilization Summary
        </h2>

        {employeesLoading && <LoadingState label="Loading employee utilization…" />}
        {!employeesLoading && employeesError && <ErrorState message={employeesError} />}
        {!employeesLoading && !employeesError && employees.length > 0 && (
          <div className="dashboard-home__cards">
            <SummaryCard label="Employees" value={employees.length} description="With at least one allocation record" />
            <SummaryCard
              label="Average Utilization"
              value={formatPercent(averageEmployeeUtilization)}
              description="Mean allocation percentage across employees"
            />
            <SummaryCard
              label="Overallocated"
              value={overallocatedCount}
              description="Employees flagged over 100% allocation"
            />
          </div>
        )}
        {!employeesLoading && !employeesError && employees.length === 0 && (
          <EmptyState title="No employees found" description="There is no employee allocation data to summarize yet." />
        )}
      </section>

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

export default DashboardHome;
