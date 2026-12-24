import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { FiLogOut, FiX } from 'react-icons/fi'
import toast from 'react-hot-toast'
import { useAuth } from '../../context API/AuthContext'
import confirmAction from '../confirmAction'
import SidebarButton from './SidebarButton'

// Group the menu labels and routes in one place; these paths match the nested routes in App.
const navigation = [
  {
    title: 'Overview',
    items: [{ label: 'Dashboard', path: '/dashboard' }],
  },
  {
    title: 'Growth',
    items: [
      { label: 'Sales', path: '/dashboard/sales' },
      { label: 'Salon Acquisition', path: '/dashboard/acquisition' },
      { label: 'Marketplace', path: '/dashboard/marketplace' },
    ],
  },
  {
    title: 'Platform',
    items: [{ label: 'Product & Tech', path: '/dashboard/product' },
        { label: 'Customer Success', path: '/dashboard/cs' },],},
  {
    title: 'Business',
    items: [{ label: 'Finance', path: '/dashboard/finance' },
        { label: 'Reports', path: '/dashboard/reports' },],},]

// Render the navigation groups, active route, close control, and logout action.
// Dashboard supplies visibility and mobile-dialog behavior; this component handles route changes.
function Sidebar({ open, sidebarRef, modal, onClose, onNavigate }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const currentPath = location.pathname.toLowerCase().replace(/\/$/, '')

  // Confirm logout, ask AuthProvider to clear the session, and return to the login screen.
  // If the server request fails, explain that local sign-out still completed.
  async function handleLogout() {
    if (isLoggingOut) return

    const confirmed = await confirmAction({
      title: 'Logout?',
      text: 'Are you sure you want to log out?',
      confirmText: 'Logout',
    })
    if (!confirmed) return

    setIsLoggingOut(true)
    try {
      await logout()
    } catch {
      toast.error('Signed out locally. Unable to end the server session.')
    } finally {
      navigate('/login', { replace: true })
    }
  }

  return (
    <aside id="founder-sidebar" ref={sidebarRef} inert={!open} aria-label="Main menu"
      role={modal ? 'dialog' : undefined} aria-modal={modal || undefined}
      className={`founder-sidebar ${open ? 'translate-x-0' : '-translate-x-full invisible'}`}>
      <div className="founder-brand">
        <span className="founder-brand-mark">Z</span>

        <div className="min-w-0 flex-1">
          <strong>ZippSalon</strong>
          <p>Founder Command Center</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close sidebar" title="Close sidebar"
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-indigo-400">
          <FiX className="size-5" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Main navigation">
        {navigation.map((group) => (
          <div className="founder-nav-group" key={group.title}>
            <p className="founder-nav-heading">{group.title}</p>

            {group.items.map((item) => (
              <SidebarButton
                key={item.path}
                label={item.label}
                active={currentPath === item.path}
                onClick={() => { navigate(item.path); onNavigate() }}
              />
            ))}
          </div>
        ))}
      </nav>
      <div className="founder-sidebar-footer">
        <button
          type="button"
          className="founder-sidebar-logout"
          onClick={handleLogout}
          disabled={isLoggingOut}
        >
          <FiLogOut aria-hidden="true" />
          {isLoggingOut ? 'Logging out...' : 'Logout'}
        </button>
      </div>
    </aside>
  )
}

export default Sidebar
