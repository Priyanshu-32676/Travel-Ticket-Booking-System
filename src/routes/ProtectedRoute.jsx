import { useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import LoadingState from '../components/common/LoadingState';
import { useAuth } from '../hooks/useAuth';

export default function ProtectedRoute() {
  const { isAuthenticated, loading, signedOut } = useAuth();
  const location = useLocation();
  const [wasHere, setWasHere] = useState(false);
  if (isAuthenticated && !wasHere) setWasHere(true);

  if (loading) {
    return <LoadingState label="Checking session..." />;
  }

  if (!isAuthenticated) {
    // Who logs out on a page of the account goes back to the website. Who only followed a link is asked to log in.
    if (signedOut && wasHere) return <Navigate to="/" replace />;
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}
