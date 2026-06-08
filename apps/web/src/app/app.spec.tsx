import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';

import App from './app';
import { AuditProvider } from './audit/audit-context';
import { AuthProvider } from './auth/auth-context';
import { PermissionProvider } from './auth/permission-context';
import { FeatureFlagProvider } from './feature-flags/feature-flag-context';
import { OrganizationQueryProvider } from './organization-query/organization-query-context';
import { ProjectIntelligenceProvider } from './project-intelligence/project-intelligence-context';

/**
 * App.spec
 * =============================================================================
 * Phase 1.4 rewrote `App` from the Nx placeholder (which this spec used to
 * assert a "Welcome @pwip/web" greeting against) into the real route table —
 * so this spec is rewritten to match: a smoke test that the full provider
 * tree + router renders, and a behavioural assertion that an unauthenticated
 * visitor is funnelled to the **Login Page** (Phase 1.4's Authentication
 * Experience), exactly as `<ProtectedRoute>` (Phase 0.2, unchanged) is
 * specified to behave.
 *
 * (Phase 2.5 added `ProjectIntelligenceProvider` to that nesting — innermost,
 * alongside `OrganizationQueryProvider` — so it is included here too; this
 * spec wraps `<App />` in the *exact* tree `main.tsx` renders, full stop, not
 * an approximation of it.)
 *
 * Wraps `<App />` in the *same* provider nesting `main.tsx` uses — a fresh
 * `localStorage` (no persisted token; jsdom starts empty) means
 * `AuthProvider` resolves to `status: 'unauthenticated'` once it finishes
 * bootstrapping, which is exactly the path that exercises `<ProtectedRoute>`'s
 * redirect-to-`/login` behaviour and proves the route table is wired
 * correctly end to end — not just that *some* element renders.
 * =============================================================================
 */

function renderApp() {
  return render(
    <BrowserRouter>
      <AuthProvider>
        <PermissionProvider>
          <FeatureFlagProvider>
            <AuditProvider>
              <OrganizationQueryProvider>
                <ProjectIntelligenceProvider>
                  <App />
                </ProjectIntelligenceProvider>
              </OrganizationQueryProvider>
            </AuditProvider>
          </FeatureFlagProvider>
        </PermissionProvider>
      </AuthProvider>
    </BrowserRouter>,
  );
}

describe('App', () => {
  it('should render successfully', () => {
    const { baseElement } = renderApp();
    expect(baseElement).toBeTruthy();
  });

  it('redirects an unauthenticated visitor to the login page', async () => {
    renderApp();

    expect(await screen.findByRole('heading', { name: 'PWIP' })).toBeTruthy();
    expect(screen.getByLabelText('Username')).toBeTruthy();
    expect(screen.getByLabelText('Password')).toBeTruthy();
  });
});
