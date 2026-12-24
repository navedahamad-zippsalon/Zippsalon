import { useAuth } from '../context API/AuthContext'

// Show children only when access is allowed by AuthContext.
// Usually fallback is empty; routes supply an access-denied message instead.
// An array means ANY listed permission, for example Users OR Roles access.
function PermissionGate({ permission, children, fallback = null }) {
  const { hasPermission } = useAuth()
  return hasPermission(permission) ? children : fallback
}

export default PermissionGate
