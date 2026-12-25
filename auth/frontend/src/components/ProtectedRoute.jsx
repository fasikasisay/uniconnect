import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * <Route element={<ProtectedRoute />}>                       any logged-in user
 * <Route element={<ProtectedRoute roles={['admin']} />}>     only these roles
 * The server enforces the same rules; this only avoids showing pages users can't use.
 */
export default function ProtectedRoute({ roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <p className="center muted">Loading…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/unauthorized" replace />;
  return <Outlet />;
}

/** For /login and /register: logged-in users are sent to the app instead. */
export function PublicOnlyRoute() {
  const { user, loading } = useAuth();
  if (loading) return <p className="center muted">Loading…</p>;
  return user ? <Navigate to="/" replace /> : <Outlet />;
}
