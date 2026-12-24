import { lazy, Suspense, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Toaster } from 'react-hot-toast'
import LoadingSkeleton from './component/LoadingSkeleton'
import { Navigate, Route, Routes } from 'react-router'
import './App.css'
import Dashboard from './pages/dashboard/Dashboard'
import { DashboardProvider } from './context API/DashboardContext'
import ProtectedRoute from './component/ProtectedRoute'
import PermissionGate from './component/PermissionGate'
import { UserProvider } from './context API/UserContext'
import { LeadProvider } from './context API/LeadContext'
import { MeetingProvider } from './context API/MeetingContext'
import { TaskProvider } from './context API/TaskContext'
import { ProposalProvider } from './context API/ProposalContext'
import { ReportProvider } from './context API/ReportContext'
import { LeaderboardProvider } from './context API/LeaderboardContext'
import { QualityProvider } from './context API/QualityContext'

// Download each page's code when that page is first opened.
const Login = lazy(() => import('./pages/auth/Login'))
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'))
const MyProfile = lazy(() => import('./pages/profile/MyProfile'))
const DashboardHome = lazy(() => import('./pages/dashboard/DashboardHome'))
const UsersRoles = lazy(() => import('./pages/users/UsersRoles'))
const Leads = lazy(() => import('./pages/Leads/Leads'))
const Masters = lazy(() => import('./pages/master/Master'))
const Meetings = lazy(() => import('./pages/meetings/Meetings'))
const Tasks = lazy(() => import('./pages/tasks/Tasks'))
const Proposals = lazy(() => import('./pages/proposals/Proposals'))
const Integrations = lazy(() => import('./pages/integrations/Integrations'))
const Reports = lazy(() => import('./pages/reports/Reports'))
const Leaderboard = lazy(() => import('./pages/leaderboard/Leaderboard'))
const Notifications = lazy(() => import('./pages/notifications/Notifications'))
const Quality = lazy(() => import('./pages/quality/Quality'))

/**
 * No inputs.
 * Chooses the page for the current URL and wraps protected pages with their data providers.
 * Returns the page routes to React; main.jsx displays App.
 */
// Direct URLs show this message instead of mounting an unauthorized module.
const accessDenied = <p role="alert">You do not have permission to view this page. Choose an available section from the sidebar.</p>

function App() {
  const [toastTarget, setToastTarget] = useState(() => typeof document === 'undefined' ? null : document.body)

  // Native dialogs sit above the page, so render the same toaster inside the open dialog.
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const dialogs = document.querySelectorAll('dialog[open]')
      const target = dialogs[dialogs.length - 1] || document.body
      setToastTarget((current) => current === target ? current : target)
    })
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
    return () => observer.disconnect()
  }, [])

  return (
    <>
    {toastTarget && createPortal(<Toaster position="top-right" toastOptions={{
      success: { duration: 3000, style: { background: '#15803d', color: '#fff' }, iconTheme: { primary: '#fff', secondary: '#15803d' } },
      error: { duration: 5000, style: { background: '#b91c1c', color: '#fff' }, iconTheme: { primary: '#fff', secondary: '#b91c1c' } },
    }} />, toastTarget)}
    <Suspense fallback={<LoadingSkeleton variant="page" label="Opening page" />}>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/reset-password/:token" element={<ResetPassword />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<Dashboard />}>
            {/* Every signed-in user can view their own profile. */}
            <Route path="profile" element={<MyProfile />} />
            {/* Check access BEFORE mounting a module or its data provider. */}
            <Route index element={
              <PermissionGate permission="dashboard.read" fallback={accessDenied}>
                <DashboardProvider><DashboardHome /></DashboardProvider>
              </PermissionGate>
            } />
            <Route path="leads" element={
              <PermissionGate permission="leads.read" fallback={accessDenied}>
                <LeadProvider><Leads /></LeadProvider>
              </PermissionGate>
            } />
            <Route path="users" element={
              <PermissionGate permission={['users.read', 'permissions.read']} fallback={accessDenied}>
                <UserProvider><UsersRoles /></UserProvider>
              </PermissionGate>
            } />
            <Route path="masters" element={
              <PermissionGate permission="masters.read" fallback={accessDenied}>
                <Masters />
              </PermissionGate>
            } />
            <Route path="quality" element={
              <PermissionGate permission="qc.read" fallback={accessDenied}>
                <QualityProvider><Quality /></QualityProvider>
              </PermissionGate>
            } />
            <Route path="meetings" element={
              <PermissionGate permission="meetings.read" fallback={accessDenied}>
                <MeetingProvider><Meetings /></MeetingProvider>
              </PermissionGate>
            } />
            <Route path="tasks" element={
              <PermissionGate permission="tasks.read" fallback={accessDenied}>
                <TaskProvider><Tasks /></TaskProvider>
              </PermissionGate>
            } />
            <Route path="proposals" element={
              <PermissionGate permission="proposals.read" fallback={accessDenied}>
                <ProposalProvider><Proposals /></ProposalProvider>
              </PermissionGate>
            } />
            <Route path="reports" element={
              <PermissionGate permission="reports.read" fallback={accessDenied}>
                <ReportProvider><Reports /></ReportProvider>
              </PermissionGate>
            } />
            <Route path="leaderboard" element={
              <PermissionGate permission="leaderboard.read" fallback={accessDenied}>
                <LeaderboardProvider><Leaderboard /></LeaderboardProvider>
              </PermissionGate>
            } />
            <Route path="notifications" element={
              <PermissionGate permission="notifications.read" fallback={accessDenied}>
                <Notifications />
              </PermissionGate>
            } />
            {/* This existing Coming soon page has no API or permission key yet. */}
            <Route path="integrations" element={<Integrations />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
    </>
  )
}

export default App
