import { FormEvent, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './auth-context';
import './login-page.css';

/**
 * LoginPage
 * =============================================================================
 * The **Login Page** named in the Phase 1.4 spec's Authentication Experience —
 * the sole unauthenticated entry point into the application shell.
 *
 * Pure presentation + form-state wrapper around `useAuth().login(username,
 * password)` (Phase 0.2's `AuthContext`, unchanged) — this page adds no new
 * session machinery of its own, it is simply the first UI to call the
 * capability that foundation already exposes.
 *
 * Two redirect behaviours worth calling out:
 *  - Already-authenticated visitors are bounced straight past the form to
 *    wherever they were headed (or `/`) — `<ProtectedRoute>` redirects
 *    *unauthenticated* users to here with `state.from`; this page completes
 *    that round trip by honouring the same `state.from` on the way back, and
 *    independently guards against an authenticated user landing on `/login`
 *    directly (e.g. via a stale bookmark).
 *  - A successful submit navigates to `state.from`, replacing history so the
 *    login page doesn't linger in the back-button stack.
 *
 * Owns its own `username`/`password`/`isSubmitting`/`error` state — a small,
 * single-purpose form has no business reaching for shared state machinery.
 * =============================================================================
 */
export function LoginPage() {
  const { isAuthenticated, isLoading, login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const from = (location.state as { from?: { pathname: string } } | null)?.from?.pathname ?? '/';

  if (!isLoading && isAuthenticated) {
    return <Navigate to={from} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      await login(username, password);
      navigate(from, { replace: true });
    } catch {
      setError('Invalid username or password. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-page__panel">
        <h1 className="login-page__title">PWIP</h1>
        <p className="login-page__subtitle">Pool Workforce Intelligence Platform</p>

        <form className="login-page__form" onSubmit={handleSubmit} noValidate>
          <label className="login-page__field">
            <span className="login-page__label">Username</span>
            <input
              className="login-page__input"
              type="text"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
          </label>

          <label className="login-page__field">
            <span className="login-page__label">Password</span>
            <input
              className="login-page__input"
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>

          {error && (
            <p className="login-page__error" role="alert">
              {error}
            </p>
          )}

          <button className="login-page__submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default LoginPage;
