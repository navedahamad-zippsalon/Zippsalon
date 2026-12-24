import PermissionGate from '../PermissionGate'
import { useAuth } from '../../context API/AuthContext'
import { useLocation, useNavigate } from 'react-router'
import { useNotifications } from '../../context API/NotificationContext'
import GlobalSearch from '../GlobalSearch'

/**
 * No inputs; reads the signed-in user, permissions, and navigation helper.
 * Displays shared search/actions and opens the lead creation URL from New Lead.
 * Returns the top header to Dashboard.
 */
function Header({ sidebarOpen, onToggleSidebar, toggleRef }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { unreadCount, countError } = useNotifications()
  return (
   <header className="crm-header">
  <button type="button" ref={toggleRef} className="crm-header-brand" onClick={onToggleSidebar}
    aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'} aria-expanded={sidebarOpen}
    aria-controls="crm-sidebar" title={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}>
    <span className="sidebar-logo" aria-hidden="true">z</span>
    <span className="crm-header-brand-name">ZippSalon</span>
  </button>
  <h1 className="crm-header-title">
    Sales command center
  </h1>
  <GlobalSearch key={location.key} />
 <div className="crm-header-actions">

        <PermissionGate permission="leads.read">
        <PermissionGate permission="leads.create">
        <button
          type="button"
          onClick={/* Receives no arguments; selects the navigation item and opens its page. Returns no data to onClick. */ () => navigate('/dashboard/leads?create=true')}
          className="crm-header-new-lead"
        >
          <svg
            aria-hidden="true"
            className="crm-header-plus-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
          >
            <path d="M12 5V19M5 12H19" />
          </svg>

          New Lead
        </button>
        </PermissionGate>
        </PermissionGate>

        <PermissionGate permission="notifications.read"><button
          type="button"
          aria-label={`Notifications${unreadCount != null ? `, ${unreadCount} unread` : ''}`}
          title={countError || 'Open notifications'}
          onClick={() => navigate('/dashboard/notifications')}
          className="crm-header-notifications"
        >
          {!countError && unreadCount > 0 && <span aria-hidden="true" className="crm-header-notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
          {countError && <span className="crm-header-notification-count" aria-label="Unread count unavailable">!</span>}

          <svg
            aria-hidden="true"
            className="crm-header-bell-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <path d="M6 9.5C6 6 8.5 3.5 12 3.5C15.5 3.5 18 6 18 9.5C18 14 19.5 15 19.5 16.5H4.5C4.5 15 6 14 6 9.5Z" />
            <path d="M10 19.5C10.4 20.4 11.1 21 12 21C12.9 21 13.6 20.4 14 19.5" />
          </svg>
        </button></PermissionGate>

        <button
          type="button"
          aria-label="User profile"
          className="crm-header-profile-button"
          title="My Profile"
          onClick={() => navigate('/dashboard/profile')}
        >
          <span
            aria-hidden="true"
            className="crm-header-avatar"
          >
            {user?.name?.charAt(0).toUpperCase() || '?'}
          </span>
        </button>
      </div>

</header>
  )
}

export default Header
