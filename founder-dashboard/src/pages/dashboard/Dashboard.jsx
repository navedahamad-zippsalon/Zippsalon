import { Outlet } from 'react-router'
import { Suspense, useEffect, useRef, useState } from 'react'
import LoadingSkeleton from '../../component/LoadingSkeleton'
import Sidebar from '../../component/layout/Sidebar'
import Header from '../../component/layout/Header'

// Provide the shared sidebar, header, and scrollable page area.
// React Router places the selected dashboard page inside Outlet.
function Dashboard() {
  // Start with the sidebar open on desktop and closed on smaller screens.
  // References let the keyboard handlers move focus between the logo and sidebar controls.
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches)
  const [sidebarOpen, setSidebarOpen] = useState(() => window.matchMedia('(min-width: 1024px)').matches)
  const logoRef = useRef(null)
  const sidebarRef = useRef(null)
  const mobileDrawerOpen = sidebarOpen && !desktop

  // Close the drawer and return keyboard focus to the button that can reopen it.
  function closeSidebar() {
    setSidebarOpen(false)
    logoRef.current?.focus()
  }

  // Follow the desktop breakpoint when the window changes size; remove the listener on cleanup.
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)')
    // Update both layout mode and sidebar visibility when the breakpoint is crossed.
    function handleResize(event) {
      setDesktop(event.matches)
      setSidebarOpen(event.matches)
    }
    media.addEventListener('change', handleResize)
    return () => media.removeEventListener('change', handleResize)
  }, [])

  // Support Escape to close the sidebar and keep Tab focus inside the open mobile drawer.
  useEffect(() => {
    if (!sidebarOpen) return
    const sidebar = sidebarRef.current
    if (mobileDrawerOpen) sidebar?.querySelector('button')?.focus()

    // Handle Escape on either layout, and wrap Tab/Shift+Tab between mobile drawer buttons.
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setSidebarOpen(false)
        logoRef.current?.focus()
      }
      if (event.key !== 'Tab' || !mobileDrawerOpen) return
      const buttons = sidebar.querySelectorAll('button:not(:disabled)')
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [sidebarOpen, mobileDrawerOpen])

  // On mobile, show a backdrop and make the content inert while the drawer is open.
  // On desktop, offset the page beside the sidebar; show a placeholder while a nested page loads.
  return (
    <div className="dashboard-layout">
      {mobileDrawerOpen && <div className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-sm" aria-hidden="true" onClick={closeSidebar} />}
      <Sidebar open={sidebarOpen} sidebarRef={sidebarRef} modal={mobileDrawerOpen} onClose={closeSidebar}
        onNavigate={() => { if (!desktop) closeSidebar() }} />
      <div className={`dashboard-content ${sidebarOpen ? 'lg:ml-[248px]' : ''}`} inert={mobileDrawerOpen}>
        <Header sidebarOpen={sidebarOpen} logoRef={logoRef} onToggleSidebar={() => setSidebarOpen((open) => !open)} />
        <main className={`founder-page ${mobileDrawerOpen ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          <Suspense fallback={<LoadingSkeleton variant="page" label="Opening page" />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}

export default Dashboard
