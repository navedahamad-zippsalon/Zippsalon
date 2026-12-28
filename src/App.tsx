import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { useAuthStore } from '@/store/useAuthStore';
import LoginPage from '@/pages/Login';
import DashboardPage from '@/pages/Dashboard';
import BookingFinance from '@/pages/BookingFinance';
import PaymentWalletPage from '@/pages/PaymentWallet';
import ReportsAnalytics from '@/pages/ReportsAnalytics';
import Expenses from '@/pages/Expenses';

import DashboardLayout from '@/components/layout/DashboardLayout';
import { RoutePermissionGuard, usePermissionContext } from '@/components/PermissionGuard';
import AccessControlPage from '@/pages/AccessControl';
import { RoleFormPage, RoleListPage } from '@/pages/RoleManagement';
import { UserDetailPage, UserFormPage, UserListPage } from '@/pages/UserManagement';
import SalonsList from '@/pages/SalonsList';
import SalonForm from '@/pages/SalonForm';
import BranchesList from '@/pages/BranchesList';
import BranchForm from '@/pages/BranchForm';
import StaffManagement from '@/pages/StaffManagement';
import StaffOnboarding from '@/pages/StaffOnboarding';
import StaffProfile from '@/pages/StaffProfile';
import StaffGuestOnboarding from '@/pages/StaffGuestOnboarding';
import AttendanceManagement from '@/pages/AttendanceManagement';
import ServiceManagement from '@/pages/ServiceManagement';
import ServiceUpsellSettings from '@/components/services/ServiceUpsellSettings';
import AdvertisementManagement from '@/pages/AdvertisementManagement';
import CouponManagement from '@/pages/CouponManagement';
import CategoryManagement from '@/pages/CategoryManagement';
import MainCategories from '@/pages/MainCategories';
import CustomerManagement from '@/pages/CustomerManagement';
import BookingManagement from '@/pages/BookingManagement';
import BookingDetails from '@/pages/BookingDetails';
import BillingDashboard from '@/pages/BillingDashboard';
import BillingList from '@/pages/BillingList';
import BillingCreate from '@/pages/BillingCreate';
import BillingDetails from '@/pages/BillingDetails';
import GSTConfiguration from '@/pages/GSTConfiguration';
import InvoicePreview from '@/pages/InvoicePreview';
import DirectBookingLinkPage from '@/pages/DirectBookingLink';
import PublicBooking from '@/pages/PublicBooking';
import Error403Page from '@/pages/Error403';
import Error404Page from '@/pages/Error404';
import ForgotPasswordPage from '@/pages/ForgotPassword';
import ResetPasswordPage from '@/pages/ResetPassword';
import SettingsPage from '@/pages/Settings';
import LeadsList from '@/pages/LeadsList';
import Inventory from '@/pages/Inventory';
import InventoryCategories from '@/pages/InventoryCategories';
import { FeedPage, PostCreatePage, PostEditPage, PostViewerPage, StoriesPage, StoryCreatePage, StoryViewerPage, ModerationPage } from '@/modules/feed';
import { Toaster } from 'sonner';
import WhatsAppPage from '@/pages/WhatsApp';
import SubscriptionPage from '@/modules/subscription/pages/SubscriptionPage';
import SubscriptionHistoryPage from '@/modules/subscription/pages/SubscriptionHistoryPage';
import AdminSubscriptionPage from '@/modules/subscription/pages/AdminSubscriptionPage';
import AdminSubscriberDetailPage from '@/modules/subscription/pages/AdminSubscriberDetailPage';
import SubscriptionPaymentPage from '@/modules/subscription/pages/SubscriptionPaymentPage';
import AdminPaymentGateway from '@/pages/AdminPaymentGateway';
import SmtpConfiguration from '@/pages/SmtpConfiguration';
import WhatsAppConfiguration from '@/pages/WhatsAppConfiguration';
import TrackingPage from '@/pages/Tracking';
import AdminReferrals from '@/pages/AdminReferrals';
import AdminReviewManagement from '@/pages/AdminReviewManagement';
import CustomerReferrals from '@/customer/CustomerReferrals';
import { canAccessAdminSubscription, canAccessVendorSubscription } from '@/lib/subscription-access';
import { isVendorSubscriptionPath, canAccessPortal } from '@/lib/subscription-access';
import { useSubscription } from '@/modules/subscription/hooks/useSubscription';
import { SubscriptionUnavailableState } from '@/modules/subscription/components/SubscriptionAccessState';
import { CustomerAIStyle, CustomerAuthCard, CustomerBookings, CustomerCategories, CustomerDashboard, CustomerDiscover, CustomerProductDetails, CustomerProducts, CustomerProfile, CustomerRoute, CustomerSalonDetails, CustomerServices, CustomerVerifyOtp } from '@/customer/CustomerPortal';
import { normalizeRole } from '@/store/useAuthStore';

export function RootRedirect() {
  const { user, accountType } = useAuthStore.getState();
  return <Navigate to={normalizeRole(accountType || user?.accountType || user?.roles?.[0]) === 'CUSTOMER' ? '/customer/dashboard' : '/dashboard'} replace />;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, hasHydrated, user } = useAuthStore();
  const location = useLocation();
  const subscription = useSubscription();

  if (!hasHydrated) {
    return <div className="flex min-h-screen items-center justify-center bg-background p-8 text-muted-foreground">Restoring your session...</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (normalizeRole(useAuthStore.getState().accountType || user?.accountType || user?.roles?.[0]) === 'CUSTOMER' && !location.pathname.startsWith('/customer/')) {
    return <Navigate to="/customer/dashboard" replace />;
  }

  const isVendor = canAccessVendorSubscription(user);
  const isSubscriptionRoute = isVendorSubscriptionPath(location.pathname);
  const isFinanceRoute = location.pathname.startsWith('/vendor/finance');
  const isAccountRoute = location.pathname === '/settings';

  if (isVendor && !isFinanceRoute && subscription.isLoading && !isSubscriptionRoute && !isAccountRoute) {
    return <div className="flex min-h-screen items-center justify-center bg-background p-8 text-muted-foreground">Checking subscription access...</div>;
  }

  if (isVendor && !isFinanceRoute && subscription.isError && !isSubscriptionRoute && !isAccountRoute) {
    return <SubscriptionUnavailableState onRetry={() => { void subscription.refetch() }} />;
  }

  if (isVendor && !isFinanceRoute && !subscription.isLoading && !subscription.isError && !canAccessPortal(user, subscription.subscription) && !isSubscriptionRoute && !isAccountRoute) {
    return <Navigate to="/subscriptions" replace />;
  }

  // Check profile completion for vendors
  if (
    user?.roles?.includes('VENDOR') &&
    !user?.roles?.includes('ADMIN') &&
    user?.isProfileCompleted === false &&
    !isAccountRoute && !isSubscriptionRoute
  ) {
    return <Navigate to="/settings?tab=salon&force=true" replace />;
  }

  return <DashboardLayout>{children}</DashboardLayout>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, hasHydrated } = useAuthStore();

  if (!hasHydrated) {
    return <div className="flex min-h-screen items-center justify-center bg-background p-8 text-muted-foreground">Restoring your session...</div>;
  }

  if (isAuthenticated) {
    return <RootRedirect />;
  }

  return <>{children}</>;
}

function PublicBookingRoute() {
  const { slug = '' } = useParams()
  return <PublicBooking key={slug} />
}

function CustomerRegisterRedirect() {
  const location = useLocation();
  return <Navigate to={`/customer/login${location.search}`} replace />;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuthStore();
  const isAdmin = Boolean(user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)));
  return isAdmin && canAccessAdminSubscription(user) ? <>{children}</> : <Navigate to="/403" replace />;
}

function VendorRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuthStore();
  return canAccessVendorSubscription(user) ? <>{children}</> : <Navigate to="/403" replace />;
}

function FinanceMenuRedirect() {
  const { menus, isLoading } = usePermissionContext()
  const findMenu = (items: typeof menus): (typeof menus)[number] | undefined => {
    for (const menu of items) {
      if (menu.path === '/booking-finance') return menu
      const nested = findMenu(menu.children || [])
      if (nested) return nested
    }
    return undefined
  }
  const firstChildPath = (items: typeof menus): string | undefined => {
    for (const item of [...items].sort((a, b) => a.order - b.order)) {
      if (item.path) return item.path
      const nestedPath = firstChildPath(item.children || [])
      if (nestedPath) return nestedPath
    }
    return undefined
  }
  const target = firstChildPath(findMenu(menus)?.children || [])
  if (isLoading) return <div className="p-8 text-center">Loading permissions...</div>
  return target ? <Navigate to={target} replace /> : <Navigate to="/403" replace />
}

export default function App() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  return (
    <BrowserRouter>
      <Toaster position="bottom-center" richColors closeButton />
      <Routes>
        <Route path="/staff/onboarding/:token" element={<StaffGuestOnboarding />} />
        <Route path="/book/:slug" element={<PublicBookingRoute />} />
        <Route path="/customer/login" element={<CustomerAuthCard />} />
        <Route path="/customer/register" element={<CustomerRegisterRedirect />} />
        <Route path="/customer/verify-otp" element={<CustomerVerifyOtp />} />
        <Route path="/customer/dashboard" element={<CustomerRoute><CustomerDashboard /></CustomerRoute>} />
        <Route path="/customer/categories" element={<CustomerRoute><CustomerCategories /></CustomerRoute>} />
        <Route path="/customer/referrals" element={<CustomerRoute><CustomerReferrals /></CustomerRoute>} />
        <Route path="/customer/discover" element={<CustomerRoute><CustomerDiscover /></CustomerRoute>} />
        <Route path="/customer/ai-style" element={<CustomerRoute><CustomerAIStyle /></CustomerRoute>} />
        <Route path="/customer/salons/:id" element={<CustomerRoute><CustomerSalonDetails /></CustomerRoute>} />
        <Route path="/customer/services" element={<CustomerRoute permission="customer.services.view"><CustomerServices /></CustomerRoute>} />
        <Route path="/customer/services/:id" element={<CustomerRoute permission="customer.services.view"><CustomerProductDetails kind="services" /></CustomerRoute>} />
        <Route path="/customer/products" element={<CustomerRoute permission="customer.products.view"><CustomerProducts /></CustomerRoute>} />
        <Route path="/customer/products/:id" element={<CustomerRoute permission="customer.products.view"><CustomerProductDetails /></CustomerRoute>} />
        <Route path="/customer/bookings" element={<CustomerRoute permission="customer.bookings.view"><CustomerBookings /></CustomerRoute>} />
        <Route path="/customer/profile" element={<CustomerRoute permission="customer.profile.view"><CustomerProfile /></CustomerRoute>} />
        <Route
          path="/login"
          element={
            <PublicRoute>
              <LoginPage />
            </PublicRoute>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <PublicRoute>
              <ForgotPasswordPage />
            </PublicRoute>
          }
        />
        <Route
          path="/reset-password"
          element={
            <PublicRoute>
              <ResetPasswordPage />
            </PublicRoute>
          }
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route path="/admin/tracking" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission={['tracking.view', 'tracking.overview']}><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/reviews" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="review-manage.view"><AdminReviewManagement /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/review-manage" element={<ProtectedRoute><AdminRoute><Navigate to="/admin/reviews" replace /></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/referrals" element={<ProtectedRoute><AdminRoute><Navigate to="/referral-management" replace /></AdminRoute></ProtectedRoute>} />
        <Route path="/referral-management/*" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission={['referral.view', 'referral.view_reports', 'referral.manage_wallet', 'referral.manage_redemption']}><AdminReferrals /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/overview" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission={['tracking.view', 'tracking.overview']}><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/activity" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.activity"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/sessions" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.sessions"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/menu-usage" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.menu_usage"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/customer-app" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.customer_app"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/vendors" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.vendor"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/staff" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.staff"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/customers" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.customer"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/location-device" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.location"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/analytics" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.analytics"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/vendor/:userId" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.vendor"><TrackingPage actorType="vendor" /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/staff/:userId" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.staff"><TrackingPage actorType="staff" /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/tracking/customer/:userId" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.customer"><TrackingPage actorType="customer" /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission={['tracking.view', 'tracking.overview']} menuKey="/tracking"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/overview" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission={['tracking.view', 'tracking.overview']} menuKey="/tracking/overview"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/activity" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.activity" menuKey="/tracking/activity"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/sessions" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.sessions" menuKey="/tracking/sessions"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/menu-usage" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.menu_usage" menuKey="/tracking/menu-usage"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/customer-app" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.customer_app" menuKey="/tracking/customer-app"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/vendors" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.vendor" menuKey="/tracking/vendors"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/staff" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.staff" menuKey="/tracking/staff"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/customers" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.customer" menuKey="/tracking/customers"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/location-device" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.location" menuKey="/tracking/location-device"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/analytics" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.analytics" menuKey="/tracking/analytics"><TrackingPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/vendor/:userId" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.vendor"><TrackingPage actorType="vendor" /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/staff/:userId" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.staff"><TrackingPage actorType="staff" /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/tracking/customer/:userId" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="tracking.customer"><TrackingPage actorType="customer" /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking-finance" element={<ProtectedRoute><RoutePermissionGuard menuKey="/booking-finance"><FinanceMenuRedirect /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/payment-wallet/overview" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/payment-wallet/overview"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking/commission/wallet-transactions" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/booking/commission/wallet-transactions"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking/commission/reports" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/booking/commission/reports"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking/commission/summary" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/booking/commission/summary"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking/commission/dashboard" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/booking/commission/dashboard"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking/commission/transactions" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/booking/commission/transactions"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking/commission/transactions/:id" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/booking/commission/transactions"><BookingFinance /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking/commission/pending-settlement" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/booking/commission/pending-settlement"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking/commission/settlements" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/booking/commission/settlements"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking/commission/settlements/:id" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/booking/commission/settlements"><BookingFinance /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking/commission/settings" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/booking/commission/settings"><BookingFinance /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/booking/commission/settlement-settings" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/booking/commission/settlement-settings"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/payments" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/payments"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/payments/transactions" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/payments/transactions"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/payments/:reference" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/payments"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/refunds" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/refunds"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/refunds/:reference" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/refunds"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/customer-wallet" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/customer-wallet"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/customer-wallet/:customerId" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/customer-wallet"><PaymentWalletPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/payment-gateway" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard menuKey="/payment-gateway"><AdminPaymentGateway /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/vendor/finance" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission="booking-finance.wallet.view" menuKey="/vendor/finance"><Navigate to="/vendor/finance/wallet" replace /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/vendor/finance/wallet" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission="booking-finance.wallet.view" menuKey="/vendor/finance/wallet"><BookingFinance /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/vendor/finance/wallet/transactions" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission="booking-finance.wallet.view" menuKey="/vendor/finance/wallet"><BookingFinance /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/vendor/finance/wallet/transactions/:id" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission="booking-finance.wallet.view" menuKey="/vendor/finance/wallet"><BookingFinance /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/vendor/finance/wallet/settlements" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission="booking-finance.wallet.view" menuKey="/vendor/finance/wallet"><BookingFinance /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/vendor/finance/payout-account" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission="booking-finance.payout-account.view" menuKey="/vendor/finance/payout-account"><BookingFinance /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/reports-analytics/*" element={<ProtectedRoute><RoutePermissionGuard menuKey="/reports-analytics" moduleKey="reports"><ReportsAnalytics /></RoutePermissionGuard></ProtectedRoute>} />
        <Route
          path="/salons"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="salons.view">
                <SalonsList />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/salons/new"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="salons.create">
                <SalonForm />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/salons/:id/edit"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="salons.update">
                <SalonForm />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/branch"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="branch.view" menuKey="/branch" moduleKey="branches">
                <BranchesList />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/branch/new"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="branch.create" menuKey="/branch" moduleKey="branches">
                <BranchForm />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/branch/:id/edit"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="branch.edit" menuKey="/branch" moduleKey="branches">
                <BranchForm />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/staff"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="staff.view" menuKey="/staff" moduleKey="staff">
                <StaffManagement />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/staff/new"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="staff.create" menuKey="/staff" moduleKey="staff">
                <StaffOnboarding />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/staff/:id/edit"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="staff.edit" menuKey="/staff" moduleKey="staff">
                <StaffOnboarding />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/staff/:id"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="staff.view" menuKey="/staff" moduleKey="staff">
                <StaffProfile />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/attendance"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="attendance.view" menuKey="/attendance" moduleKey="attendance">
                <AttendanceManagement />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/services/recommendations"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="services.view" menuKey="/services" moduleKey="services">
                <ServiceUpsellSettings />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/services"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="services.view" menuKey="/services" moduleKey="services">
                <ServiceManagement />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route path="/expenses/*" element={<ProtectedRoute><RoutePermissionGuard permission={['expenses.view', 'expenses.list', 'expenses.create', 'expenses.categories.view', 'expenses.reports.view']} menuKey="/expenses" moduleKey="expenses"><Expenses /></RoutePermissionGuard></ProtectedRoute>} />
        <Route
          path="/advertisements"
          element={
            <ProtectedRoute>
              <AdminRoute>
                <RoutePermissionGuard permission={['advertisement.view', 'advertisements.view']}>
                  <AdvertisementManagement />
                </RoutePermissionGuard>
              </AdminRoute>
            </ProtectedRoute>
          }
        />
        <Route path="/admin/coupons/*" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission={['billing.coupon.view', 'coupons.view', 'coupons.manage']} moduleKey="coupons"><CouponManagement /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/vendor/coupons/*" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['billing.coupon.view', 'coupons.view', 'coupons.manage']} moduleKey="coupons"><CouponManagement /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/coupons" element={<Navigate to="/dashboard" replace />} />
        <Route
          path="/customers"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="customers.view" menuKey="/customers" moduleKey="customers">
                <CustomerManagement />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/bookings"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="bookings.view" menuKey="/bookings" moduleKey="bookings">
                <BookingManagement />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route path="/bookings/:id/inventory" element={<ProtectedRoute><RoutePermissionGuard permission="bookings.view" menuKey="/bookings" moduleKey={['bookings', 'inventory']}><BookingDetails inventoryOnly /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/bookings/:id" element={<ProtectedRoute><RoutePermissionGuard permission="bookings.view" menuKey="/bookings" moduleKey="bookings"><BookingDetails /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/billing" element={<ProtectedRoute><RoutePermissionGuard permission="billing.view" menuKey="/billing" moduleKey="billing"><BillingDashboard /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/billing/invoices" element={<ProtectedRoute><RoutePermissionGuard permission="billing.view" menuKey="/billing" moduleKey="billing"><BillingList /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/billing/create" element={<ProtectedRoute><RoutePermissionGuard permission="billing.invoice.create" menuKey="/billing" moduleKey="billing"><BillingCreate /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/billing/invoices/:id" element={<ProtectedRoute><RoutePermissionGuard permission="billing.view" menuKey="/billing" moduleKey="billing"><BillingDetails /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/billing/invoices/:id/print" element={<ProtectedRoute><RoutePermissionGuard permission="billing.invoice.print" menuKey="/billing" moduleKey="billing"><InvoicePreview /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/gst/configuration" element={<ProtectedRoute><RoutePermissionGuard permission="gst.view" menuKey="/gst/configuration"><GSTConfiguration /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/admin/customer-gst/*" element={<Navigate to="/dashboard" replace />} />
        <Route
          path="/bookings/direct-link"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="bookings.view" menuKey="/bookings" moduleKey="bookings">
                <DirectBookingLinkPage />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/categories"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="categories.view">
                <CategoryManagement />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/main-categories"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="categories.view">
                <MainCategories />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/users"
          element={
            <ProtectedRoute>
              <AdminRoute>
                <UserListPage />
              </AdminRoute>
            </ProtectedRoute>
          }
        />
        <Route path="/users/create" element={<ProtectedRoute><AdminRoute><UserFormPage /></AdminRoute></ProtectedRoute>} />
        <Route path="/users/:id/edit" element={<ProtectedRoute><AdminRoute><UserFormPage /></AdminRoute></ProtectedRoute>} />
        <Route path="/users/:id" element={<ProtectedRoute><AdminRoute><UserDetailPage /></AdminRoute></ProtectedRoute>} />
        <Route
          path="/roles"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="roles.view">
                <RoleListPage />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route path="/roles/create" element={<ProtectedRoute><RoutePermissionGuard permission="roles.create"><RoleFormPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/roles/:id/edit" element={<ProtectedRoute><RoutePermissionGuard permission="roles.update"><RoleFormPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/roles/:id" element={<ProtectedRoute><RoutePermissionGuard permission="roles.view"><RoleFormPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route
          path="/access-control"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="access-control.view">
                <AccessControlPage />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="settings.view">
                <SettingsPage />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route path="/settings/smtp" element={<ProtectedRoute><RoutePermissionGuard permission="settings.smtp.view"><SmtpConfiguration /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/settings/whatsapp" element={<ProtectedRoute><RoutePermissionGuard permission={['settings.whatsapp.view', 'whatsapp.view', 'communication.whatsapp.view']}><WhatsAppConfiguration /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/admin/settings/smtp" element={<Navigate to="/settings/smtp" replace />} />
        <Route path="/admin/settings/whatsapp" element={<Navigate to="/settings/whatsapp" replace />} />
        <Route
          path="/leads"
          element={
            <ProtectedRoute>
              <RoutePermissionGuard permission="leads.view">
                <LeadsList />
              </RoutePermissionGuard>
            </ProtectedRoute>
          }
        />
        <Route path="/inventory" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.view" menuKey="/inventory" moduleKey="inventory"><Inventory /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/inventory/my-products" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.view" menuKey="/inventory" moduleKey="inventory"><Inventory /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/inventory/my-products/new" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.create" menuKey="/inventory" moduleKey="inventory"><Inventory /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/inventory/my-products/:vendorProductId" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.view" menuKey="/inventory" moduleKey="inventory"><Inventory /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/inventory/my-products/:vendorProductId/edit" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.edit" menuKey="/inventory" moduleKey="inventory"><Inventory /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/inventory/products" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.view" menuKey="/inventory" moduleKey="inventory"><Inventory /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/inventory/products/:id" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.view" menuKey="/inventory" moduleKey="inventory"><Inventory /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/inventory/categories" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.view" menuKey="/inventory" moduleKey="inventory"><InventoryCategories /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/inventory/stock" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.view" menuKey="/inventory" moduleKey="inventory"><Inventory /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/inventory/reports" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.view" menuKey="/inventory" moduleKey="inventory"><Inventory /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/inventory/settings" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.view" menuKey="/inventory" moduleKey="inventory"><Inventory /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/inventory/settings/notifications" element={<ProtectedRoute><RoutePermissionGuard permission="inventory.view" menuKey="/inventory" moduleKey="inventory"><Inventory /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/feed" element={<ProtectedRoute><RoutePermissionGuard permission="feed.view"><FeedPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/feed/posts" element={<ProtectedRoute><RoutePermissionGuard permission="feed.view"><FeedPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/feed/posts/create" element={<ProtectedRoute><RoutePermissionGuard permission="feed.create"><PostCreatePage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/feed/posts/:id/edit" element={<ProtectedRoute><RoutePermissionGuard permission="feed.edit"><PostEditPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/feed/posts/:id" element={<ProtectedRoute><RoutePermissionGuard permission="feed.view"><PostViewerPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/feed/posts/my" element={<ProtectedRoute><RoutePermissionGuard permission="feed.view"><FeedPage mine /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/feed/stories" element={<ProtectedRoute><RoutePermissionGuard permission="feed.view"><StoriesPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/feed/stories/create" element={<ProtectedRoute><RoutePermissionGuard permission="feed.create"><StoryCreatePage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/feed/stories/:id" element={<ProtectedRoute><RoutePermissionGuard permission="feed.view"><StoryViewerPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/feed/moderation" element={<ProtectedRoute><RoutePermissionGuard permission="feed.edit"><ModerationPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/share/post/:id" element={<PostViewerPage />} />
        <Route path="/share/story/:id" element={<StoryViewerPage />} />
        <Route path="/whatsapp" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.view" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/connections" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.view" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/campaigns" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.view" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/campaigns/create" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.create" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/campaigns/new" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.create" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/campaigns/:id" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.view" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/templates" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.view" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/templates/create" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.create" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/contacts" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.view" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/messages" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.view" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/messages/:id" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.view" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/automation" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.view" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/usage" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.view" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/whatsapp/settings" element={<ProtectedRoute><RoutePermissionGuard permission="whatsapp.view" menuKey="/whatsapp" moduleKey="whatsapp"><WhatsAppPage /></RoutePermissionGuard></ProtectedRoute>} />
        <Route path="/admin/whatsapp" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/configuration" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/connections" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/campaigns" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/campaigns/create" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.create"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/campaigns/:id" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/templates" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/contacts" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/templates/create" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.create"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/messages" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/messages/:id" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/usage" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/pricing" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/webhooks" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/automation" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/whatsapp/settings" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="whatsapp.view"><WhatsAppPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/subscriptions" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['subscription.view', 'subscription.navbar']}><SubscriptionPage /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/subscriptions/plans" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['subscription.view', 'subscription.navbar']}><SubscriptionPage /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/subscriptions/current" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['subscription.view', 'subscription.navbar']}><SubscriptionPage /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/subscriptions/payment" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['subscription.view', 'subscription.navbar']}><SubscriptionPaymentPage /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/subscriptions/payments" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['subscription.view', 'subscription.navbar']}><SubscriptionHistoryPage kind="payments" /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/subscriptions/invoices" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['subscription.view', 'subscription.navbar']}><SubscriptionHistoryPage kind="invoices" /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/subscription" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['subscription.view', 'subscription.navbar']}><SubscriptionPage /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/subscription/plans" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['subscription.view', 'subscription.navbar']}><SubscriptionPage /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/subscription/current" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['subscription.view', 'subscription.navbar']}><SubscriptionPage /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/subscription/payments" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['subscription.view', 'subscription.navbar']}><SubscriptionHistoryPage kind="payments" /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/subscription/invoices" element={<ProtectedRoute><VendorRoute><RoutePermissionGuard permission={['subscription.view', 'subscription.navbar']}><SubscriptionHistoryPage kind="invoices" /></RoutePermissionGuard></VendorRoute></ProtectedRoute>} />
        <Route path="/admin/payment-gateway" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="payment-gateway.navbar"><Navigate to="/admin/payment-gateway/razorpay" replace /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/payment-gateway/razorpay" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="payment-gateway.view"><AdminPaymentGateway /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/vendor/payment-gateway" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="payment-gateway.view"><Navigate to="/admin/payment-gateway/razorpay" replace /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/vendor/payment-gateway/razorpay" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="payment-gateway.view"><AdminPaymentGateway /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/payment-integration" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="payment-gateway.navbar"><Navigate to="/admin/payment-gateway/razorpay" replace /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/payment-integration/razorpay" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="payment-gateway.view"><AdminPaymentGateway /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/settings/payment-gateway" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="payment-gateway.view"><AdminPaymentGateway /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/subscriptions" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="subscription.manage"><AdminSubscriptionPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/subscriptions/subscribers/:id" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="subscription.manage"><AdminSubscriberDetailPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route path="/admin/subscriptions/:section" element={<ProtectedRoute><AdminRoute><RoutePermissionGuard permission="subscription.manage"><AdminSubscriptionPage /></RoutePermissionGuard></AdminRoute></ProtectedRoute>} />
        <Route
          path="/"
          element={
            isAuthenticated ? <RootRedirect /> : <Navigate to="/login" replace />
          }
        />
        <Route
          path="/403"
          element={<Error403Page />}
        />
        {/* Catch all route */}
        <Route path="*" element={<Error404Page />} />
      </Routes>
    </BrowserRouter>
  );
}
