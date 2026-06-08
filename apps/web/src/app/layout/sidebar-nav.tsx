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
 * Phase 3.2 addition — the five Transfer Intelligence routes, gated by the
 * SAME `transfer.read` permission `TransferIntelligenceQueryController`
 * enforces on every one of its routes (see `App`'s header for the full "two
 * layers reading the same permission code" rationale this group's `<Can>`
 * wrapper below restates). `end: true` on the dashboard entry only — the same
 * "don't let a prefix route stay highlighted on every child page" reasoning
 * `PRIMARY_ITEMS`'s `Dashboard` entry documents, needed here because
 * `/transfer-intelligence` is a literal prefix of every other route in this group.
 */
const TRANSFER_INTELLIGENCE_ITEMS: NavItem[] = [
  { to: '/transfer-intelligence', label: 'Dashboard', end: true },
  { to: '/transfer-intelligence/pipeline', label: 'Pipeline' },
  { to: '/transfer-intelligence/aging', label: 'Aging' },
  { to: '/transfer-intelligence/source-destination', label: 'Source / Destination' },
  { to: '/transfer-intelligence/employees', label: 'Employee History' },
];

/**
 * Phase 4.1 addition — the three Resource Gap routes, gated by the SAME
 * `organization-query.read` permission `ResourceGapController` enforces on
 * every one of its routes (see `App`'s header for the full "two layers
 * reading the same permission code" rationale this group's `<Can>` wrapper
 * below restates — generalized here from `transfer.read` one domain over to
 * `organization-query.read`, the permission this engine's own controller
 * actually carries). `end: true` on the dashboard entry only — the same
 * "don't let a prefix route stay highlighted on every child page" reasoning
 * `TRANSFER_INTELLIGENCE_ITEMS`'s `Dashboard` entry documents, needed here
 * because `/resource-gap` is a literal prefix of every other route in this group.
 */
const RESOURCE_GAP_ITEMS: NavItem[] = [
  { to: '/resource-gap', label: 'Dashboard', end: true },
  { to: '/resource-gap/pools', label: 'Pool Gap Analysis' },
  { to: '/resource-gap/critical', label: 'Critical Shortages' },
];

/**
 * Phase 4.2 addition — the four Resource Planning Intelligence routes, gated
 * by the SAME `organization-query.read` permission `ResourcePlanningController`
 * enforces on every one of its routes (see `App`'s header for the full "two
 * layers reading the same permission code" rationale this group's `<Can>`
 * wrapper below restates — generalized here, one composition further out, from
 * `ResourceGapController`'s own `organization-query.read` carriage: this layer
 * composes over `ResourceGapService` and therefore carries the identical
 * permission its source engine does). `end: true` on the dashboard entry
 * only — the same "don't let a prefix route stay highlighted on every child
 * page" reasoning `RESOURCE_GAP_ITEMS`'s `Dashboard` entry documents, needed
 * here because `/resource-planning` is a literal prefix of every other route
 * in this group.
 */
const RESOURCE_PLANNING_ITEMS: NavItem[] = [
  { to: '/resource-planning', label: 'Dashboard', end: true },
  { to: '/resource-planning/pressure', label: 'Workforce Pressure' },
  { to: '/resource-planning/planning-focus-risk', label: 'Planning-Focus Risk' },
  { to: '/resource-planning/balancing-opportunities', label: 'Balancing Opportunities' },
];

/**
 * Phase 5.1 addition — the four Executive Intelligence & Reporting routes,
 * gated by the SAME `organization-query.read` permission
 * `ExecutiveIntelligenceController` enforces on every one of its routes (see
 * `App`'s header for the full "two layers reading the same permission code"
 * rationale this group's `<Can>` wrapper below restates — generalized here,
 * one composition layer further out still, from `ResourcePlanningController`'s
 * own `organization-query.read` carriage: this layer composes over all four
 * read engines above and therefore carries the identical permission every one
 * of them already does — a caller who can already see each domain separately
 * gains no new visibility from seeing them composed into one). `end: true` on
 * the dashboard entry only — the same "don't let a prefix route stay
 * highlighted on every child page" reasoning `RESOURCE_PLANNING_ITEMS`'s
 * `Dashboard` entry documents, needed here because `/executive-intelligence`
 * is a literal prefix of every other route in this group.
 */
const EXECUTIVE_INTELLIGENCE_ITEMS: NavItem[] = [
  { to: '/executive-intelligence', label: 'Dashboard', end: true },
  { to: '/executive-intelligence/alerts', label: 'Cross-Domain Alerts' },
  { to: '/executive-intelligence/organization-health', label: 'Organization Health' },
  { to: '/executive-intelligence/planning-outlook', label: 'Planning Outlook' },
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

      <Can permission="transfer.read">
        <div className="sidebar-nav__section">
          <span className="sidebar-nav__heading">Transfer Intelligence</span>
          <ul className="sidebar-nav__group">{TRANSFER_INTELLIGENCE_ITEMS.map(renderItem)}</ul>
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
          <span className="sidebar-nav__heading">Resource Planning</span>
          <ul className="sidebar-nav__group">{RESOURCE_PLANNING_ITEMS.map(renderItem)}</ul>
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
