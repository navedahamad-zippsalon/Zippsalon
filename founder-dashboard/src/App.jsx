import { lazy, Suspense } from 'react'
import LoadingSkeleton from './component/LoadingSkeleton'
import { Toaster } from 'react-hot-toast'
import { Navigate, Route, Routes } from 'react-router'
import Dashboard from './pages/dashboard/Dashboard'
import ProtectedRoute from './component/ProtectedRoute'
import { DashboardProvider } from './context API/DashboardContext'
import { SalesProvider } from './context API/SalesContext'
import { AcquisitionProvider } from './context API/AcquisitionContext'
import { CustomerSuccessProvider } from './context API/CustomerSuccessContext'
import { ProductProvider } from './context API/ProductContext'
import { FinanceProvider } from './context API/FinanceContext'
import { MarketplaceProvider } from './context API/MarketplaceContext'
import { ReportProvider } from './context API/ReportContext'

// Download each page module when React first needs it, keeping the initial application load smaller.
const Login = lazy(() => import('./pages/auth/Login'))
const DashboardHome = lazy(() => import('./pages/dashboard/DashboardHome'))
const Sales = lazy(() => import('./pages/sales/Sales'))
const Acquisition = lazy(() => import('./pages/acquisition/Acquisition'))
const CustomerSuccess = lazy(() => import('./pages/cs/CustomerSuccess'))
const Product = lazy(() => import('./pages/product/Product'))
const Finance = lazy(() => import('./pages/finance/Finance'))
const Marketplace = lazy(() => import('./pages/marketplace/Marketplace'))
const Reports = lazy(() => import('./pages/reports/Reports'))

// Define the application routes and global toast notifications.
// ProtectedRoute waits for a verified session; Dashboard supplies the shared shell and its Outlet.
// Each nested page is wrapped in the provider that supplies its API functions.
function App() {
  // Suspense shows a placeholder while a lazy page loads. Unknown URLs return to the login page.
  return <>
    <Toaster position="top-right" toastOptions={{
      success: { duration: 3000, className: 'bg-green-700! text-white!', iconTheme: { primary: '#fff', secondary: '#15803d' } },
      error: { duration: 5000, className: 'bg-red-700! text-white!', iconTheme: { primary: '#fff', secondary: '#b91c1c' } },
    }} />
    <Suspense fallback={<LoadingSkeleton variant="page" label="Opening page" />}><Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<Dashboard />}>
          <Route index element={<DashboardProvider><DashboardHome /></DashboardProvider>} />
          <Route path="sales" element={<SalesProvider><Sales /></SalesProvider>} />
          <Route path="acquisition" element={<AcquisitionProvider><Acquisition /></AcquisitionProvider>} />
          <Route path="cs" element={<CustomerSuccessProvider><CustomerSuccess /></CustomerSuccessProvider>} />
          <Route path="product" element={<ProductProvider><Product /></ProductProvider>} />
          <Route path="finance" element={<FinanceProvider><Finance /></FinanceProvider>} />
          <Route path="marketplace" element={<MarketplaceProvider><Marketplace /></MarketplaceProvider>} />
          <Route path="reports" element={<ReportProvider><Reports /></ReportProvider>} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes></Suspense>
  </>
}
export default App
