import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../context API/AuthContext'
import LoadingSkeleton from './LoadingSkeleton'

// Wait for backend session verification before opening any protected page.
// This is a frontend navigation check. Backend authentication and permissions still govern API access.
function ProtectedRoute() {
  const { isAuthenticated, sessionStatus, sessionError, retrySessionCheck, clearSession } = useAuth()

  if (sessionStatus === 'checking') {
    return <LoadingSkeleton variant="page" label="Checking your session" />
  }

  if (sessionStatus === 'error') {
    return <section className="founder-panel" aria-label="Session verification">
      <h1>Unable to verify your session</h1>
      <p role="alert">{sessionError}</p>
      <div className="founder-filters">
        <button type="button" onClick={retrySessionCheck}>Try again</button>
        <button type="button" onClick={() => clearSession()}>Go to login</button>
      </div>
    </section>
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}

export default ProtectedRoute
