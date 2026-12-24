import Loader from '../Loader'
import toast from 'react-hot-toast'
import {useState} from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../context API/AuthContext'

import SidebarButton from './SidebarButton'
import confirmAction from '../confirmAction'

// Set to true to show Integrations in the sidebar again.
const show = false

/**
 * No inputs; reads the signed-in user, logout helper, and permissions.
 * Displays navigation from the current URL and tracks logout progress.
 * Returns the sidebar to Dashboard.
 */
function Sidebar({ sidebarRef, open = true, mobile = false, onClose, onNavigate }) {
    const { user, logout, hasPermission } = useAuth()
    const [isLoggingOut, setIsLoggingOut] = useState(false)
    const location = useLocation()
    // The URL stays correct after refresh, Back/Forward, search and notification links.
    const pageNames = {
      '/dashboard': 'Dashboard',
      '/dashboard/leads': 'Leads',
      '/dashboard/quality': 'Quality',
      '/dashboard/meetings': 'Meetings',
      '/dashboard/tasks': 'Tasks',
      '/dashboard/proposals': 'Proposals',
      '/dashboard/reports': 'Reports',
      '/dashboard/leaderboard': 'Leaderboard',
      '/dashboard/notifications': 'Notifications',
      '/dashboard/users': 'Users & Roles',
      '/dashboard/masters': 'Masters',
      '/dashboard/integrations': 'Integrations',
    }
    const activePage = pageNames[location.pathname.toLowerCase().replace(/\/$/, '')] || ''

    // Keep menu details together. AuthContext decides which items are allowed.
    const groups = [
      {
        title: 'Overview',
        items: [
          { label: 'Dashboard', path: '/dashboard', permission: 'dashboard.read' },
          { label: 'Leads', path: '/dashboard/leads', permission: 'leads.read' },
          { label: 'Quality', path: '/dashboard/quality', permission: 'qc.read' },
          { label: 'Meetings', path: '/dashboard/meetings', permission: 'meetings.read' },
          { label: 'Tasks', path: '/dashboard/tasks', permission: 'tasks.read' },
          { label: 'Proposals', path: '/dashboard/proposals', permission: 'proposals.read' },
          { label: 'Reports', path: '/dashboard/reports', permission: 'reports.read' },
          { label: 'Leaderboard', path: '/dashboard/leaderboard', permission: 'leaderboard.read' },
        ],
      },
      {
        title: 'Engagement',
        items: [
          { label: 'Notifications', path: '/dashboard/notifications', permission: 'notifications.read' },
          { label: 'Zippy AI', future: true, disabled: true },
          { label: 'Mobile Sync', future: true, disabled: true },
        ],
      },
      {
        title: 'Administration',
        items: [
          { label: 'Users & Roles', path: '/dashboard/users', permission: ['users.read', 'permissions.read'] },
          { label: 'Masters', path: '/dashboard/masters', permission: 'masters.read' },
          { label: 'Integrations', path: '/dashboard/integrations', future: true },
          { label: 'Automation', future: true, disabled: true },
          { label: 'Communication', future: true, disabled: true },
          { label: 'Settings', future: true, disabled: true },
        ],
      },
    ]

    const userName = user?.name || 'Admin'
const userRole = user?.role || 'Admin'
const navigate = useNavigate()

function navigateTo(path) {
  navigate(path)
  onNavigate?.()
}

/**
 * No inputs.
 * Waits for logout(), then navigates to Login, including a warning if the server request failed.
 * Returns no data; the Logout button shows progress until navigation.
 */
async function handleLogout() {
  if (isLoggingOut) return
  // Cancel keeps the current session open without calling the logout API.
  if (!await confirmAction({ title: 'Logout?', text: 'Are you sure you want to log out?', confirmText: 'Logout' })) return
  setIsLoggingOut(true)

  try {
    await logout()
    toast.success('Logged out successfully.')
  } catch (error) {
    console.log('[Sidebar.handleLogout] Error', {
      message: error.message,
      serverMessage: error.response?.data?.message,
      status: error.response?.status,
      code: error.code,
      method: error.config?.method,
      path: error.config?.url?.split('?')[0],
    })
    toast.error('Signed out on this device. Server session revocation could not be confirmed.')
  } finally {
    setIsLoggingOut(false)
    navigate('/login', { replace: true })
  }
}

  return (
    <>
    {isLoggingOut && <Loader variant="screen" label="Logging out" />}
    <aside id="crm-sidebar" ref={sidebarRef} className="sidebar" hidden={!open}
      role={mobile ? 'dialog' : undefined} aria-modal={mobile || undefined} aria-label="Main navigation">
      <div className="sidebar-brand">
  <div className="sidebar-logo">
    z
  </div>

  <div>
    <p className="sidebar-brand-name">
      ZippSalon
    </p>

    <p className="sidebar-brand-caption">
      Sales Command Center
    </p>
  </div>
  <button type="button" className="sidebar-close" aria-label="Close sidebar" onClick={onClose}>
    <span aria-hidden="true">×</span>
  </button>
</div>
<div className="sidebar-workspace">
  <div className="sidebar-workspace-icon">
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 21V3h12v18M16 9h4v12M8 7h4M8 11h4M8 15h4M2 21h20" />
    </svg>
  </div>

  <div className="sidebar-workspace-details">
    <p className="sidebar-workspace-name">
      ZippSalon India
    </p>

    <p className="sidebar-workspace-caption">
      Sales workspace
    </p>
  </div>
</div><nav className="sidebar-navigation">
  {groups.map((group) => {
    // First remove hidden items; then hide the heading if nothing remains.
    const visibleItems = group.items.filter((item) =>
      (!item.future || show) && (!item.permission || hasPermission(item.permission))
    )
    if (visibleItems.length === 0) return null

    return (
      <div key={group.title}>
        <h2 className={group.title === 'Overview' ? 'sidebar-group-title' : 'sidebar-later-group-title'}>
          {group.title}
        </h2>
        {visibleItems.map((item) => (
          <SidebarButton
            key={item.label}
            label={item.label}
            active={activePage === item.label}
            disabled={item.disabled}
            title={item.disabled ? 'Coming soon' : undefined}
            onClick={() => { if (item.path) navigateTo(item.path) }}
          />
        ))}
      </div>
    )
  })}
</nav>

{/* Help and account */}
<div className="sidebar-footer">
 { show && <div className="sidebar-tip">
    <p className="sidebar-tip-title">
      Make every lead count
    </p>

    <p className="sidebar-tip-text">
      Use Zippy to uncover your next best action.
    </p>

    <button
      type="button"
      disabled title="Coming soon"
      className="sidebar-tip-button"
    >
      Ask Zippy
    </button>
  </div>}

<button
  type="button"
  disabled={!hasPermission('users.read') && !hasPermission('permissions.read')}
  onClick={() => navigateTo('/dashboard/users')}
  className="sidebar-profile"
>
  <span className="sidebar-avatar">
    {userName.charAt(0).toUpperCase()}
  </span>

  <span>
    <span className="sidebar-user-name">
      {userName}
    </span>

    <span className="sidebar-user-role">
    {userRole}
    </span>
  </span>
</button>

<button
  type="button"
  onClick={handleLogout}
  disabled={isLoggingOut}
  className="sidebar-logout"
 aria-busy={Boolean(isLoggingOut)}>
  Logout
</button>

</div>

    </aside>
    </>
  )
}

export default Sidebar
