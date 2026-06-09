import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/auth-context';
import { GlobalSearchBar } from './global-search-bar';
import './header-bar.css';

/**
 * HeaderBar
 * =============================================================================
 * The **Header Bar** + **User Profile Menu** named in the Phase 1.4 spec.
 *
 * Two responsibilities, deliberately kept in one small component because
 * they share a single piece of state (the menu's open/closed flag):
 *
 *  - A persistent top bar identifying the application and (on narrow
 *    viewports) toggling the sidebar — see `AppShell` for how `onToggleNav`
 *    plumbs through to the responsive layout.
 *  - A profile menu — the **Logout flow** named in the spec's Authentication
 *    Experience lives here: `useAuth().logout()` clears the session and
 *    `<ProtectedRoute>` (already wrapping every shell route) takes over,
 *    redirecting to `/login` the moment `isAuthenticated` flips to `false`.
 *    No imperative navigation is needed for the redirect itself — only for
 *    closing the menu and landing the user somewhere sensible afterwards.
 *
 * Owns its own open/closed `useState` and a click-outside listener — the
 * standard shape for a small disclosure menu; no shared "menu context" is
 * warranted for a single instance that only ever exists once, in the shell.
 * =============================================================================
 */

export interface HeaderBarProps {
  /** Toggles the sidebar's visibility on narrow viewports — see `AppShell`. */
  onToggleNav: () => void;
}

function initialsFor(label: string): string {
  const trimmed = label.trim();
  if (trimmed === '') return '?';
  const parts = trimmed.split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function HeaderBar({ onToggleNav }: HeaderBarProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return undefined;

    function handlePointerDown(event: MouseEvent): void {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  function handleLogout(): void {
    setMenuOpen(false);
    logout();
    navigate('/login', { replace: true });
  }

  const displayName = user?.username ?? 'Account';

  return (
    <header className="header-bar">
      <button
        type="button"
        className="header-bar__nav-toggle"
        onClick={onToggleNav}
        aria-label="Toggle navigation"
      >
        <span aria-hidden="true">☰</span>
      </button>

      <span className="header-bar__title">PWIP — Pool Workforce Intelligence Platform</span>

      <GlobalSearchBar />

      <div className="header-bar__profile" ref={menuRef}>
        <button
          type="button"
          className="header-bar__profile-trigger"
          onClick={() => setMenuOpen((open) => !open)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <span className="header-bar__avatar" aria-hidden="true">
            {initialsFor(displayName)}
          </span>
          <span className="header-bar__username">{displayName}</span>
          <span className="header-bar__chevron" aria-hidden="true">
            ▾
          </span>
        </button>

        {menuOpen && (
          <div className="header-bar__menu" role="menu" aria-label="User profile menu">
            <div className="header-bar__menu-header">
              <span className="header-bar__menu-name">{user?.username}</span>
              <span className="header-bar__menu-email">{user?.email}</span>
            </div>
            {user && user.roles.length > 0 && (
              <div className="header-bar__menu-roles">
                {user.roles.map((role) => (
                  <span key={role} className="header-bar__role-chip">
                    {role}
                  </span>
                ))}
              </div>
            )}
            <button type="button" className="header-bar__menu-action" role="menuitem" onClick={handleLogout}>
              Log out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

export default HeaderBar;
