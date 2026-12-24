import toast from 'react-hot-toast'

import { useState } from 'react'
import { useUsers } from '../../context API/UserContext'
import { useAuth } from '../../context API/AuthContext'
import RoleCard from './RoleCard'
import RolePermissionsModal from './RolePermissionsModal'
import LoadingSkeleton from '../../component/LoadingSkeleton'

/**
 * No inputs; reads role data from useUsers() and access from useAuth().
 * Displays role cards and opens the selected permission form.
 * Returns the roles section to UsersRoles.
 */
function RolesPermissions() {
  const { hasPermission } = useAuth()
  const { roles, scopes, rolesLoading, rolesError, saveRolePermissions, isUserSaving } = useUsers()
  const [selectedRoleId, setSelectedRoleId] = useState('')

  const canManageRoles = hasPermission('permissions.manage')
  const selectedRole = roles.find(/* Receives role; returns true or false to find() to choose the first matching item for selectedRole. */ (role) => role.id === selectedRoleId)

  /**
   * Receives a role id from RoleCard through onOpen.
   * Clears the previous message and stores the id in selectedRoleId.
   * Returns nothing; selectedRole is used to open RolePermissionsModal.
   */
  function handleOpenRole(id) {

    setSelectedRoleId(id)
  }

  /**
   * Receives the complete permissions list from RolePermissionsModal.
   * Waits for saveRolePermissions(), closes the form, and shows a success message.
   * Returns no data; the form awaits it and handles any error.
   */
  async function handleSave(permissions) {
    await saveRolePermissions(selectedRoleId, permissions)
    toast.success('Role permissions updated successfully.')
  }

  if (!hasPermission('permissions.read')) {
    return <p className="roles-state">You do not have permission to view roles.</p>
  }

  if (rolesLoading) {
    return <LoadingSkeleton variant="cards" label="Loading roles" />
  }

  if (rolesError) {
    return <p className="roles-state roles-state-error" role="alert">{rolesError}</p>
  }

  return (
    <section className="roles-section" aria-label="Roles and permissions">
      <div className="roles-section-heading">
        <div>
          <h2>Workspace roles</h2>
          <p>Choose a role to view or manage its access permissions.</p>
        </div>
        <span className="roles-count">{roles.length} roles</span>
      </div>

      {roles.length === 0 ? (
        <p className="roles-state">No roles found.</p>
      ) : (
        <div className="roles-card-grid">
          {roles.map( /* Receives role; returns one RoleCard element to map() to build the displayed list. */ (role) => (
            <RoleCard
              key={role.id}
              role={role}
              canEdit={canManageRoles}
              onOpen={ /* Receives no arguments; calls handleOpenRole(). Returns no data to onOpen. */ () => handleOpenRole(role.id)}
            />
          ))}
        </div>
      )}

      {selectedRole && (
        <RolePermissionsModal
          key={selectedRole.id}
          role={selectedRole}
          scopes={scopes}
          canEdit={canManageRoles}
          onClose={ /* Receives no arguments; updates selectedRoleId. Returns no data to onClose. */ () => setSelectedRoleId('')}
          onSave={handleSave}
          pending={isUserSaving(`role:${selectedRole.id}`)}
        />
      )}
    </section>
  )
}

export default RolesPermissions
