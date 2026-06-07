import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { HeaderBar } from './header-bar';
import { SidebarNav } from './sidebar-nav';
import './app-shell.css';

/**
 * AppShell
 * =============================================================================
 * The **Application Shell** named in the Phase 1.4 spec — the persistent
 * frame (responsive layout, sidebar navigation, header bar) every
 * authenticated screen renders inside.
 *
 * Mounted once, as a layout route wrapping every protected page:
 *
 *   <Route element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
 *     <Route path="/" element={<DashboardHome />} />
 *     <Route path="/organization/tree" element={<OrganizationTreePage />} />
 *     ...
 *   </Route>
 *
 * `<ProtectedRoute>` (Phase 0.2) wraps the *shell*, not each individual page —
 * one guard, one redirect-to-`/login` story, for every route that needs it.
 * That is exactly the **Route Protection using existing Auth/RBAC foundation**
 * the spec calls for: reusing the foundation as-is rather than re-deriving it.
 *
 * Responsive behaviour: the sidebar is always visible at desktop widths and
 * becomes a collapsible off-canvas drawer below the breakpoint declared in
 * `app-shell.css` / `header-bar.css` (kept in sync — both reference
 * `64rem`). `HeaderBar`'s nav-toggle button flips `navOpen`; the same flag
 * also closes the drawer again on navigation-link clicks (via the
 * `onClick` passed down through `<SidebarNav>`'s wrapper) so a mobile user
 * isn't left staring at an open drawer after picking a destination.
 * =============================================================================
 */
export function AppShell() {
  const [navOpen, setNavOpen] = useState(false);

  return (
    <div className={navOpen ? 'app-shell app-shell--nav-open' : 'app-shell'}>
      <HeaderBar onToggleNav={() => setNavOpen((open) => !open)} />

      <div className="app-shell__body">
        {navOpen && (
          <button
            type="button"
            className="app-shell__scrim"
            aria-label="Close navigation"
            onClick={() => setNavOpen(false)}
          />
        )}

        <aside className="app-shell__sidebar" onClick={() => setNavOpen(false)}>
          <SidebarNav />
        </aside>

        <main className="app-shell__content" id="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default AppShell;
