import { useAuth } from '../../context API/AuthContext'

// Show the signed-in user and the sidebar toggle.
// The parent owns visibility and supplies a reference for restoring focus to the toggle.
function Header({ sidebarOpen, logoRef, onToggleSidebar }) {
  const { user } = useAuth()
  const name = user?.name || user?.email || 'Founder'

  return (
    <header className="founder-header">
      <div className="flex min-w-0 items-center gap-3">
        <button ref={logoRef} type="button" onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'} aria-expanded={sidebarOpen}
          aria-controls="founder-sidebar" title={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-indigo-600 text-xl font-black text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500">Z</button>
        <div className="min-w-0">
        <p className="founder-header-title">Founder Command Center</p>
        <p className="founder-header-subtitle">
          Your business, at a glance
        </p>
        </div>
      </div>

      <div className="founder-header-actions">

        <span className="founder-user-name">{name}</span>

        <span className="founder-avatar" aria-hidden="true">
          {name.charAt(0).toUpperCase()}
        </span>
      </div>
    </header>
  )
}

export default Header
