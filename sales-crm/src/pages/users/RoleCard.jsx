import { FiEdit2 } from 'react-icons/fi'

/**
 * Receives role, canEdit, and onOpen from RolesPermissions.
 * Shows the role name, permissions summary, and allowed open action.
 * Returns a role card to roles.map() in RolesPermissions.
 */
function RoleCard({ role, canEdit, onOpen }) {
  const isProtected = role.name === 'FOUNDER'
  const roleName = role.name.toLowerCase().split('_')
    .map(/* Receives one role-name word; returns its capitalized text to map(). join() combines the words into the role label. */ (word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')

  return (
    <article className="role-card">
      <div className="role-card-top">
        <span className="role-card-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
            <path d="M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" />
            <path d="m8 12 3 3 5-6" />
          </svg>
        </span>
        <span className={`role-card-badge ${isProtected ? 'role-card-badge-protected' : ''}`}>
          {isProtected ? 'Protected' : 'Workspace role'}
        </span>
      </div>

      <h3 className="role-card-title">{roleName}</h3>
      <p className="role-card-description">
        {isProtected ? 'Founder permissions are protected from changes.' : 'Access is defined by the permissions assigned to this role.'}
      </p>

      <div className="role-card-permissions">
        <b>{role.permissions.length}</b> permissions assigned
      </div>

      <button
        type="button"
        className="role-card-button ui-action-edit"
        aria-label={`${canEdit && !isProtected ? 'Edit role' : 'View permissions'}: ${roleName}`}
        onClick={onOpen}
      >{canEdit && !isProtected && <FiEdit2 className="action-icon" aria-hidden="true" />}
        {canEdit && !isProtected ? 'Edit role' : 'View permissions'}
        <span aria-hidden="true">&rarr;</span>
      </button>
    </article>
  )
}

export default RoleCard
