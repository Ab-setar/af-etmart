import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthProvider.jsx';

// Wraps pages that need a login. Pass roles to also require one of them.
export default function RequireAuth({ roles }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading' || (status === 'authenticated' && !user)) {
    return <p role="status">Loading…</p>;
  }
  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (roles && !roles.includes(user.role)) {
    return <h1 className="text-2xl font-bold">You are not allowed to open this page</h1>;
  }
  return <Outlet />;
}
