import { Navigate, Outlet } from 'react-router-dom';
import LoadingState from '../components/common/LoadingState';
import { useAuth } from '../hooks/useAuth';

export default function RoleRoute({ allowedRoles }) {
  const { role, loading, isAuthenticated } = useAuth();

  if (loading) {
    return <LoadingState label="Verifying access..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!role || !allowedRoles.includes(role)) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
