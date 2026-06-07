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
    </nav>
  );
}

export default SidebarNav;
