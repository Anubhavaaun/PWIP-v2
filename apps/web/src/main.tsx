import { StrictMode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import * as ReactDOM from 'react-dom/client';
import App from './app/app';
import { AuthProvider } from './app/auth/auth-context';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement,
);

root.render(
  <StrictMode>
    <BrowserRouter>
      {/*
        AuthProvider wraps the whole router tree so that every route — and
        every future module's screens — can call `useAuth()` for the current
        session, and so `<ProtectedRoute>` (see ./app/auth/protected-route)
        has a context to read from. This is the Phase 0.2 "Auth Context"
        foundation; it intentionally renders no UI of its own.
      */}
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
