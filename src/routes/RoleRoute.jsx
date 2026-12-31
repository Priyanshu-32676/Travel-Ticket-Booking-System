import { Navigate, Outlet } from 'react-router-dom';
import StaffGate from '../components/admin/StaffGate';
import LoadingState from '../components/common/LoadingState';
import { useAuth } from '../hooks/useAuth';

export default function RoleRoute({ allowedRoles }) {
  const { role, roleError, retryRole, signOut, loading, isAuthenticated } =
    useAuth();

  if (loading) {
    return <LoadingState label="Verifying access..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (roleError || !role) {
    return (
      <div className="container-page max-w-md py-16">
        <div
          role="alert"
          className="card-surface space-y-4 border-red-200 bg-red-50 p-6 text-red-900"
        >
          <h1 className="text-lg font-semibold">Access unavailable</h1>
          <p className="text-sm text-red-800">
            {roleError ||
              'Unable to verify your account permissions. Please try again.'}
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={retryRole} className="btn-secondary">
              Retry
            </button>
            <button type="button" onClick={signOut} className="btn-primary">
              Log out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!allowedRoles.includes(role)) {
    return <Navigate to="/" replace />;
  }

  return role === 'admin' ? <StaffGate><Outlet /></StaffGate> : <Outlet />;
}
