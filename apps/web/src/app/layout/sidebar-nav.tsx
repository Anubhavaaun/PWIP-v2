import { NavLink } from 'react-router-dom';
import { Can } from '../auth/can';
import './sidebar-nav.css';

/**
 * SidebarNav
 * =============================================================================
 * The **Sidebar Navigation** named in the Phase 1.4 spec — the primary
 * cross-page navigation surface for the application shell.
 *
 * Permission-aware by construction: every Organization Query page lives
 * behind the same `organization-query.read` permission its controller
 * enforces server-side (`@RequirePermissions('organization-query.read')` on
 * `OrganizationQueryController` — see Phase 1.3), so the entire "Organization"
 * group is wrapped in a single `<Can permission="organization-query.read">`.
 * This is exactly the guarantee `<Can>`'s header documents: hiding a link
 * here is a *convenience* (don't show a user a page their next click would
 * 401 on) — `PermissionsGuard` on the backend remains the actual enforcement
 * boundary, and both sides read the same permission code so they can never
 * silently drift apart.
 *
 * Phase 3.2 addition — a "Transfer Intelligence" group, the SAME shape one
 * permission level down: every one of its five routes is gated
 * `@RequirePermissions('transfer.read')` on `TransferIntelligenceQueryController`
 * (see that controller's header for why `transfer.read` — already universally
 * granted — is the correct, zero-new-surface choice), so the whole group is
 * wrapped in one `<Can permission="transfer.read">`, identically to how
 * "Organization" wraps its five routes in `organization-query.read`.
 *
 * Phase 4.1 addition — a "Resource Gap" group, three routes gated
 * `@RequirePermissions('organization-query.read')` on `ResourceGapController`
 * (see that controller's header for why reusing `organization-query.read` —
 * not a new `resource-gap.*` permission — is the correct, zero-new-surface
 * choice: every figure this engine surfaces is computed exclusively from rows
 * already readable by anyone holding it). Wrapped in the SAME
 * `<Can permission="organization-query.read">` "Organization" uses — two
 * sibling groups, gated by the identical permission code, because their
 * controllers enforce the identical permission code.
 *
 * Built on `<NavLink>` rather than plain `<Link>` so the active route gets a
 * distinct visual treatment for free (`isActive` → `--active` modifier
 * class) — the conventional "where am I" affordance for a persistent sidebar.
 * =============================================================================
 */

interface NavItem {
  to: string;
  label: string;
  /** `end`-match the route — otherwise `/` would stay highlighted on every page (it's a prefix of everything). */
  end?: boolean;
}

const PRIMARY_ITEMS: NavItem[] = [{ to: '/', label: 'Dashboard', end: true }];

const ORGANIZATION_ITEMS: NavItem[] = [
  { to: '/organization/tree', label: 'Organization Tree' },
  { to: '/organization/pool-capacity', label: 'Pool Capacity' },
  { to: '/organization/project-staffing', label: 'Project Staffing' },
  { to: '/organization/employee-utilization', label: 'Employee Utilization' },
  { to: '/organization/utilization', label: 'Utilization Summary' },
];

/**
 * Resource Gap — five sub-pages (executive summary as landing).
 * Gated by `organization-query.read` (same as ResourceGapController).
 */
const RESOURCE_GAP_ITEMS: NavItem[] = [
  { to: '/resource-gap', label: 'Executive Summary', end: true },
  { to: '/resource-gap/surplus-pools', label: 'Surplus Pools' },
  { to: '/resource-gap/deficit-pools', label: 'Deficit Pools' },
  { to: '/resource-gap/pool-analysis', label: 'Pool Analysis' },
  { to: '/resource-gap/critical', label: 'Critical Shortages' },
];

/**
 * Executive Intelligence — dashboard only (single command-center page).
 */
const RESOURCE_ALLOCATION_ITEMS: NavItem[] = [
  { to: '/resource-allocation', label: 'Overview', end: true },
  { to: '/resource-allocation/employees', label: 'Employees → Projects' },
  { to: '/resource-allocation/projects', label: 'Projects → Employees' },
  { to: '/resource-allocation/hierarchy', label: 'SBG / ZIC Hierarchy' },
  { to: '/resource-allocation/alerts', label: 'Allocation Alerts' },
];

const EXECUTIVE_INTELLIGENCE_ITEMS: NavItem[] = [
  { to: '/executive-intelligence', label: 'Dashboard', end: true },
];

const EXECUTIVE_REPORTING_ITEMS: NavItem[] = [
  { to: '/executive-reporting', label: 'Dashboard', end: true },
  { to: '/executive-reporting/executive-summary', label: 'Executive Summary' },
  { to: '/executive-reporting/workforce', label: 'Workforce Report' },
  { to: '/executive-reporting/transfers', label: 'Transfer Report' },
  { to: '/executive-reporting/portfolio', label: 'Portfolio Report' },
];

function renderItem(item: NavItem) {
  return (
    <li key={item.to} className="sidebar-nav__item">
      <NavLink
        to={item.to}
        end={item.end}
        className={({ isActive }) =>
          isActive ? 'sidebar-nav__link sidebar-nav__link--active' : 'sidebar-nav__link'
        }
      >
        {item.label}
      </NavLink>
    </li>
  );
}

export function SidebarNav() {
  return (
    <nav className="sidebar-nav" aria-label="Primary">
      <ul className="sidebar-nav__group">{PRIMARY_ITEMS.map(renderItem)}</ul>

      <Can permission="organization-query.read">
        <div className="sidebar-nav__section">
          <span className="sidebar-nav__heading">Organization</span>
          <ul className="sidebar-nav__group">{ORGANIZATION_ITEMS.map(renderItem)}</ul>
        </div>
      </Can>

      <Can permission="organization-query.read">
        <div className="sidebar-nav__section">
          <span className="sidebar-nav__heading">Resource Gap</span>
          <ul className="sidebar-nav__group">{RESOURCE_GAP_ITEMS.map(renderItem)}</ul>
        </div>
      </Can>

      <Can permission="organization-query.read">
        <div className="sidebar-nav__section">
          <span className="sidebar-nav__heading">Resource Allocation</span>
          <ul className="sidebar-nav__group">{RESOURCE_ALLOCATION_ITEMS.map(renderItem)}</ul>
        </div>
      </Can>

      <Can permission="organization-query.read">
        <div className="sidebar-nav__section">
          <span className="sidebar-nav__heading">Executive Intelligence</span>
          <ul className="sidebar-nav__group">{EXECUTIVE_INTELLIGENCE_ITEMS.map(renderItem)}</ul>
        </div>
      </Can>

      <Can permission="organization-query.read">
        <div className="sidebar-nav__section">
          <span className="sidebar-nav__heading">Executive Reporting</span>
          <ul className="sidebar-nav__group">{EXECUTIVE_REPORTING_ITEMS.map(renderItem)}</ul>
        </div>
      </Can>
    </nav>
  );
}

export default SidebarNav;
