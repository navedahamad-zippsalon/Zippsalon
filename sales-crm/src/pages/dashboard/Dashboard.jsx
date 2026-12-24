import { Outlet } from 'react-router'
import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import Sidebar from '../../component/layout/Sidebar'
import Header from '../../component/layout/Header'
import { NotificationProvider } from '../../context API/NotificationContext'
import { SearchProvider } from '../../context API/SearchContext'

// Keep the JavaScript breakpoint in step with the sidebar's lg styles.
const desktopQuery = '(min-width: 1024px)'
function subscribeToScreen(callback) {
  const screen = window.matchMedia(desktopQuery)
  screen.addEventListener('change', callback)
  return () => screen.removeEventListener('change', callback)
}
const isDesktopScreen = () => window.matchMedia(desktopQuery).matches
const serverScreen = () => false

/**
 * No inputs.
 * Arranges Sidebar and Header around the nested page selected by the router.
 * Returns the shared dashboard layout to the route in App.jsx.
 */
function Dashboard() {
  const isDesktop = useSyncExternalStore(subscribeToScreen, isDesktopScreen, serverScreen)
  const [desktopOpen, setDesktopOpen] = useState(true)
  const [mobileOpen, setMobileOpen] = useState(false)
  const sidebarRef = useRef(null)
  const toggleRef = useRef(null)
  const sidebarOpen = isDesktop ? desktopOpen : mobileOpen
  const mobileDrawerOpen = !isDesktop && sidebarOpen

  function closeSidebar() {
    if (isDesktop) setDesktopOpen(false)
    else setMobileOpen(false)
    toggleRef.current?.focus()
  }

  function toggleSidebar() {
    if (isDesktop) setDesktopOpen((open) => !open)
    else setMobileOpen((open) => !open)
  }

  // A mobile drawer behaves like a dialog: focus stays inside until it closes.
  useEffect(() => {
    if (!mobileDrawerOpen) return
    const sidebar = sidebarRef.current
    const toggleButton = toggleRef.current
    const focusable = () => [...sidebar.querySelectorAll('button:not(:disabled), a[href], [tabindex="0"]')]
      .filter((element) => element.getClientRects().length > 0)
    focusable()[0]?.focus()
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMobileOpen(false)
      }
      if (event.key !== 'Tab') return
      const elements = focusable()
      const first = elements[0]
      const last = elements.at(-1)
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      toggleButton?.focus()
    }
  }, [mobileDrawerOpen])

  return (
    <SearchProvider>
    <NotificationProvider>
    <div className="dashboard-layout">

      {/* Shared navigation and page content */}
      {mobileDrawerOpen && <div className="sidebar-backdrop" onClick={closeSidebar} aria-hidden="true" />}
      <Sidebar sidebarRef={sidebarRef} open={sidebarOpen} mobile={mobileDrawerOpen}
        onClose={closeSidebar} onNavigate={() => { if (!isDesktop) closeSidebar() }} />
      <div className="dashboard-content" inert={mobileDrawerOpen}>
    <Header sidebarOpen={sidebarOpen} onToggleSidebar={toggleSidebar} toggleRef={toggleRef} />

     <Suspense fallback={<LoadingSkeleton variant="page" label="Opening page" />}>
       <Outlet />
     </Suspense>
    </div>
     </div>
    </NotificationProvider>
    </SearchProvider>
  )
}

export default Dashboard
