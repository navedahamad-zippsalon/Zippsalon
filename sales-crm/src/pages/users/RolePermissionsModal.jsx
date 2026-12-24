import ButtonContent from '../../component/ButtonContent'
import Modal from '../../component/Modal'
import toast from 'react-hot-toast'

import { useRef, useState } from 'react'

/**
 * Receives role, available scopes, canEdit, and close/save callbacks.
 * Displays permission checkboxes and keeps a draft in selectedPermissions.
 * Returns the permission dialog to RolesPermissions; onSave sends the complete draft back.
 */
function RolePermissionsModal({ role, scopes, canEdit, onClose, onSave, pending = false }) {
  const dialogRef = useRef(null)
  const [selectedPermissions, setSelectedPermissions] = useState([...role.permissions])
  const [isSaving, setIsSaving] = useState(false)

  const isReadOnly = !canEdit || role.name === 'FOUNDER'
  const roleName = role.name.toLowerCase().split('_')
    .map(/* Receives one role-name word; returns its capitalized text to map(). join() combines the words into the role label. */ (word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')

  // Use the backend's modules to group related permission checkboxes.
  const modules = []
  for (const scope of scopes) {
    const moduleName = scope.module || 'Other'
    if (!modules.includes(moduleName)) modules.push(moduleName)
  }

  /**
   * Receives the permission key and whether its checkbox is checked.
   * Adds or removes the key in selectedPermissions.
   * Returns nothing; the updated draft controls the displayed checkboxes.
   */
  function handlePermissionChange(key, checked) {
    setSelectedPermissions( /* Receives currentPermissions, the previous state; returns the updated list to setSelectedPermissions(). */ (currentPermissions) => {
      if (checked) return [...currentPermissions, key]
      return currentPermissions.filter( /* Receives permission; returns true or false to filter() to keep matching items. */ (permission) => permission !== key)
    })
  }

  /**
   * Receives the form submit event.
   * Waits for onSave(selectedPermissions) when editing is allowed, and shows errors if saving fails.
   * Returns no data; RolesPermissions.handleSave() closes the form on success.
   */
  async function handleSubmit(event) {
    event.preventDefault()
    if (isReadOnly || isSaving || pending) return
    setIsSaving(true)

    try {
      await onSave(selectedPermissions)
      if (dialogRef.current) onClose()
    } catch (error) {
      console.log("[RolePermissionsModal.jsx.handleSubmit] Error", {
        message: error.message,
        serverMessage: error.response?.data?.message,
        status: error.response?.status,
        code: error.code,
        method: error.config?.method,
        path: error.config?.url?.split('?')[0],
      })
      toast.error(error.response?.data?.message || error.message || 'Unable to save permissions.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal title={roleName} eyebrow="Workspace access"
      description={role.name === 'FOUNDER'
        ? 'Founder permissions are protected and cannot be edited.'
        : isReadOnly ? 'You have read-only access to this role.'
          : 'Choose what team members with this role can access.'}
      size="wide" padded={false} className="role-permissions-dialog" dialogRef={dialogRef} onClose={onClose}>
      <form noValidate className="role-permissions-layout" onSubmit={handleSubmit}>
        <div className="role-permissions-body">
          {scopes.length === 0 && <p className="role-permissions-empty">No permissions available.</p>}

          {modules.map( /* Receives moduleName; returns one fieldset element to map() to build the displayed list. */ (moduleName) => (
            <fieldset key={moduleName} className="role-permission-group" disabled={isReadOnly}>
              <legend>{moduleName.replaceAll('_', ' ')}</legend>
              <div className="role-permission-options">
                {scopes.filter( /* Receives scope; returns true or false to filter() to keep matching items. */ (scope) => (scope.module || 'Other') === moduleName).map( /* Receives scope; returns one label element to map() to build the displayed list. */ (scope) => (
                  <label
                    key={scope.key}
                    className={`role-permission-option ${selectedPermissions.includes(scope.key) ? 'role-permission-option-selected' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedPermissions.includes(scope.key)}
                      onChange={ /* Receives event; calls handlePermissionChange(). Returns no data to onChange. */ (event) => handlePermissionChange(scope.key, event.target.checked)}
                    />
                    <span>
                      <b>{scope.description || scope.action || scope.key}</b>
                      <small>{scope.key}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}

        </div>

        <footer className="role-permissions-footer">
          <span>{selectedPermissions.length} permissions selected</span>
          <div className="role-permissions-actions">
            <button type="button" className="users-button users-button-secondary" onClick={onClose}>
              {isReadOnly ? 'Close' : 'Cancel'}
            </button>
            {!isReadOnly && (
              <button type="submit" className="users-button users-button-primary" disabled={isSaving || pending} aria-busy={Boolean(isSaving)}>
                <ButtonContent loading={isSaving} label="Saving">Save permissions</ButtonContent>
              </button>
            )}
          </div>
        </footer>
      </form>
    </Modal>
  )
}

export default RolePermissionsModal
