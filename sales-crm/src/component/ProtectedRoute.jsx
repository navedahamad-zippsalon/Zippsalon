import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../context API/AuthContext'
import Loader from './Loader'

/**
 * No inputs; reads authentication and permission-loading state from useAuth().
 * Redirects signed-out users, shows loading/errors, or allows the requested protected page.
 * Returns a redirect, loader, error controls, or Outlet to the routes in App.jsx.
 */
function ProtectedRoute() {
  const {
    isAuthenticated, permissionsError, permissionsLoading, reloadPermissions,
  } = useAuth()

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  if (permissionsLoading) {
    return <Loader variant="screen" label="Loading workspace permissions" />
  }

  if (permissionsError) {
    return (
      <div>
        <p role="alert">{permissionsError}</p>
        <button type="button" onClick={reloadPermissions}>Try again</button>
      </div>
    )
  }

  return <Outlet />
}

export default ProtectedRoute
