import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Bell, ChevronDown, LogOut, Sun, Moon, Menu, UserRound, X } from 'lucide-react'
import { useAuthStore } from '@/store/useAuthStore'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { usePermissionContext } from '@/components/PermissionGuard'
import { permissionAction, type Menu as RbacMenu } from '@/services/rbac.service'
import * as LucideIcons from 'lucide-react'
import { userService } from '@/services/user.service'
import { canAccessAdminSubscription, canAccessVendorSubscription, isAdminSubscriptionPath, isVendorSubscriptionPath } from '@/lib/subscription-access'
import { trackingService } from '@/services/tracking.service'
import { LanguageSelector } from '@/components/i18n/LanguageSelector'
import { useLanguage } from '@/i18n/useLanguage'
import { hasTranslation, normalizeLanguageCode } from '@/i18n/i18n'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const DynamicIcon = ({
  name,
  className,
}: {
  name: string
  className?: string
}) => {
  const IconComponent = (LucideIcons as any)[name] || LucideIcons.Circle

  return <IconComponent className={className || 'h-5 w-5'} />
}

const couponRoutePart = (menu: any) => {
  const value = String(menu?.path || menu?.route || menu?.slug || menu?.key || menu?.name || menu?.label || '').toLowerCase()
  if (value.includes('active')) return 'active'
  if (value.includes('expired')) return 'expired'
  if (value.includes('usage')) return 'usage'
  if (value.includes('add') || value.includes('create')) return 'create'
  return ''
}

const normalizeCouponMenuPath = (menu: any, vendor: boolean, parent = false): any => {
  const identity = String(menu?.path || menu?.route || menu?.slug || menu?.key || menu?.name || menu?.label || '').toLowerCase()
  if (!identity.includes('coupon') && !parent) return menu
  const root = vendor ? '/vendor/coupons' : '/admin/coupons'
  const part = couponRoutePart(menu)
  const existingPath = String(menu?.path || menu?.route || '')
  const path = parent || !part
    ? root
    : existingPath.startsWith('/coupons/')
      ? `${root}${existingPath.slice('/coupons'.length)}`
      : existingPath.startsWith('/admin/coupons/') || existingPath.startsWith('/vendor/coupons/')
        ? existingPath
        : `${root}/${part}`
  return {
    ...menu,
    path,
    children: (menu.children || []).map((child: any) => normalizeCouponMenuPath(child, vendor, true)),
  }
}

const findActiveMenu = (items: RbacMenu[], path: string): RbacMenu | undefined => {
  const matches: RbacMenu[] = []
  const visit = (menus: RbacMenu[]) => menus.forEach((menu) => {
    if (menu.path && (path === menu.path || path.startsWith(`${menu.path}/`))) matches.push(menu)
    visit(menu.children || [])
  })
  visit(items)
  return matches.sort((a, b) => (b.path?.length || 0) - (a.path?.length || 0))[0]
}

const isBranchMenu = (menu: RbacMenu) => {
  const path = String(menu.path || '').trim().toLowerCase()
  const label = String(menu.label || '').trim().toLowerCase()
  return /^\/branches?(\/|$)/.test(path) || /^branches?(?:\s|$)/.test(label)
}

const removeBranchMenus = (items: RbacMenu[]): RbacMenu[] => items.flatMap((menu) => {
  if (isBranchMenu(menu)) return []
  return [{
    ...menu,
    children: removeBranchMenus(menu.children || []),
  }]
})

function ProfileCompletionBadge() {
  const { user } = useAuthStore();
  const { t } = useLanguage();
  const isVendor = user?.roles.includes('VENDOR');

  const { data } = useQuery({
    queryKey: ['profile-completion'],
    queryFn: () => userService.getProfileCompletion(),
    enabled: !!user && isVendor,
    refetchInterval: 30000,
  });

  if (!isVendor || !data) return null;

  const percentage = data.percentage;
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;

  if (percentage === 100) return null;

  return (
    <div className="flex items-center gap-3 bg-card border border-border px-3 py-1.5 rounded-full shadow-sm">
      <div className="relative w-9 h-9 flex items-center justify-center">
        <svg className="w-full h-full -rotate-90">
          <circle
            cx="18"
            cy="18"
            r={radius}
            stroke="currentColor"
            strokeWidth="3"
            fill="transparent"
            className="text-muted/20"
          />
          <circle
            cx="18"
            cy="18"
            r={radius}
            stroke="currentColor"
            strokeWidth="3"
            fill="transparent"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="text-primary transition-all duration-1000 ease-in-out"
          />
        </svg>
        <span className="absolute text-[9px] font-bold">{percentage}%</span>
      </div>
      <div className="flex flex-col">
        <span className="text-[10px] font-bold text-foreground uppercase tracking-tight leading-none">{t('common.setup')}</span>
        <span className="text-[10px] text-muted-foreground">{t('common.complete')}</span>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [darkMode, setDarkMode] = useState(false)
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const navigate = useNavigate()
  const { user, logout } = useAuthStore()
  const { t } = useLanguage()
  const location = useLocation()
  const lastTrackedRoute = useRef('')
  const lastTrackedMenu = useRef('')
  const queryClient = useQueryClient()

  const {
    menus: authorizedMenus,
    isLoading: permissionsLoading,
    isError: permissionsError,
    hasPermission,
    hasModuleAccess,
    refreshPermissions,
  } = usePermissionContext()
  const menus = authorizedMenus as any[]
  const branchAwareMenus = hasModuleAccess('branches') ? menus : removeBranchMenus(menus)

  const isVendorUser = canAccessVendorSubscription(user);
  const isAdminUser = Boolean(user?.roles.some((role) => role === 'ADMIN' || role === 'SUPER_ADMIN'));
  const portalTitle = isVendorUser
    ? t('common.owner_portal.title', 'Owner Portal')
    : isAdminUser
      ? t('common.admin_portal.title', 'Admin Portal')
      : t('common.staff_portal.title', 'Staff Portal');
  const portalSubtitle = isVendorUser
    ? t('common.owner_portal.subtitle', 'Manage your salon operations, bookings, staff and customers from one place.')
    : isAdminUser
      ? t('common.admin_portal.subtitle', 'Manage platform operations, salons and users from one place.')
      : t('common.staff_portal.subtitle', 'Manage your work, appointments and salon tasks from one place.');
  const accountName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim()
    || t('common.account', 'Account');
  const accountEmail = user?.email || t('common.account_email_unavailable', 'No email available');
  const accountRole = isVendorUser
    ? t('common.salon_owner', 'Salon owner')
    : isAdminUser
      ? t('common.administrator', 'Administrator')
      : t('common.staff_member', 'Staff member');
  const accountInitials = `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase()
    || <UserRound className="h-5 w-5" aria-hidden="true" />;

  const toggleDarkMode = () => {
    setDarkMode(!darkMode)
    if (!darkMode) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }

  const handleLogout = () => {
    void trackingService.recordActivity({ eventType: 'LOGOUT', route: location.pathname })
    logout()
    queryClient.clear()
    navigate('/login')
  }

  const markBackendAuthorized = (menu: RbacMenu, parentModuleKey?: string): RbacMenu => {
    const moduleKey = parentModuleKey || menu.originalLabel || menu.label || menu.path || menu.id
    const children = (menu.children || []).map((child) => markBackendAuthorized(child, moduleKey))
    const menuActions = (menu.menuPermissions || menu.permissions || [])
      .map(permissionAction)
      .filter((action): action is string => Boolean(action))
    return {
      ...menu,
      _backendAuthorized: (hasModuleAccess(moduleKey) && (!menuActions.length || menuActions.some(hasPermission)))
        || children.some((child) => child._backendAuthorized),
      children,
    }
  }

  const menuSource = branchAwareMenus
    .filter((rawMenu: RbacMenu) => rawMenu.path !== '/admin/customer-gst')
    .map((rawMenu: any) => {
      const normalizedMenu = String(rawMenu?.label || rawMenu?.name || '').toLowerCase().includes('coupon') || String(rawMenu?.path || '').includes('coupon')
        ? normalizeCouponMenuPath(rawMenu, isVendorUser, true)
        : rawMenu
      return markBackendAuthorized(normalizedMenu)
    })

  const hasVisibleAuthorizedChild = (menu: any): boolean => {
    const children = Array.isArray(menu.children) ? menu.children : [];
    return children.some((child: any) => child.showInSidebar !== false
      && (child.children?.length ? hasVisibleAuthorizedChild(child) : child._backendAuthorized === true));
  };

  const visibleMenus = menuSource.filter((menu: any, index: number, allMenus: any[]) => {
    const menuKey = isVendorSubscriptionPath(menu.path) ? '/subscriptions' : menu.path;
    const firstMenuIndex = allMenus.findIndex((candidate: any) => (isVendorSubscriptionPath(candidate.path) ? '/subscriptions' : candidate.path) === menuKey);
    if (firstMenuIndex !== index) return false;
    if (menu.showInSidebar === false) return false;
    if (isVendorSubscriptionPath(menu.path) && !canAccessVendorSubscription(user)) return false;
    if (isAdminSubscriptionPath(menu.path) && !canAccessAdminSubscription(user)) return false;
    if (menu.path === '/admin/subscriptions' && canAccessAdminSubscription(user)) return true;
    if (menu.children?.length && !hasVisibleAuthorizedChild(menu)) return false;
    return menu._backendAuthorized === true;
  });

  useEffect(() => {
    if (!user?.id) return
    const routeKey = `${user.id}:${location.pathname}`
    const activeMenu = findActiveMenu(authorizedMenus, location.pathname)
    if (lastTrackedRoute.current !== routeKey) {
      lastTrackedRoute.current = routeKey
      void trackingService.recordActivity({
        eventType: 'PAGE_VIEW',
        route: location.pathname,
        module: activeMenu?.label,
      })
    }
    const menuKey = activeMenu ? `${routeKey}:${activeMenu.id}` : ''
    if (activeMenu && lastTrackedMenu.current !== menuKey) {
      lastTrackedMenu.current = menuKey
      void trackingService.recordActivity({
        eventType: 'MENU_VIEW',
        route: location.pathname,
        menu: activeMenu.label,
        menuId: activeMenu.id,
        module: activeMenu.label,
      })
    }
  }, [authorizedMenus, location.pathname, user?.id])

  useEffect(() => {
    const sendHeartbeatIfVisible = () => {
      if (document.visibilityState === 'visible') void trackingService.heartbeat()
    }
    sendHeartbeatIfVisible()
    const timer = window.setInterval(sendHeartbeatIfVisible, 45000)
    document.addEventListener('visibilitychange', sendHeartbeatIfVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', sendHeartbeatIfVisible)
    }
  }, [])

  return (
    <div className="flex min-h-screen w-full bg-background font-sans antialiased text-foreground">
      {/* Sidebar */}
      {isSidebarOpen && (
        <button
          type="button"
          aria-label={t('common.close_sidebar')}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}
      <aside className={`${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} fixed inset-y-0 left-0 z-50 w-64 flex-shrink-0 bg-[#5B168A] border-r border-white/15 flex flex-col transition-transform duration-300 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:translate-x-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]`}>
        <div className="h-16 flex items-center px-6 border-b border-white/15">
          <div className="flex items-center gap-2 text-white font-bold text-xl tracking-tight">
            <LucideIcons.Scissors className="h-6 w-6" />
            <span>Zippsalon</span>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto py-6 px-4 space-y-1">
          {permissionsLoading ? (
            <p className="px-3 py-2 text-sm text-white/70">{t('common.loading')}</p>
          ) : permissionsError ? (
            <div role="alert" className="px-3 py-2 text-sm text-white">
              <p>{t('common.navigation_unavailable', 'Navigation could not be loaded.')}</p>
              <button type="button" className="mt-2 underline underline-offset-4" onClick={() => void refreshPermissions()}>
                {t('common.try_again')}
              </button>
            </div>
          ) : visibleMenus.map(menu => (
            <CollapsibleNavItem
              key={menu.id}
              menu={menu}
              user={user}
              onNavigate={() => setIsSidebarOpen(false)}
            />
          ))}
        </nav>
        <div className="p-4 border-t border-white/15">
          <div className="flex items-center gap-3 px-2 py-2 rounded-lg bg-white/10 text-white/75 mb-4">
            <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center text-white font-medium uppercase text-sm">
              {user?.firstName?.substring(0, 1) || 'A'}{user?.lastName?.substring(0, 1) || 'D'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white truncate">{`${user?.firstName} ${user?.lastName}`}</p>
              <p className="text-xs truncate">{user?.email || 'admin@zippsalon.com'}</p>
            </div>
          </div>
          <div className="space-y-1">
            <Button variant="outline" className="w-full justify-start border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white" onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              {t('common.logout', 'Logout')}
            </Button>
          </div>
        </div>
        <button
          type="button"
          aria-label={t('common.close_sidebar')}
          className="absolute right-3 top-5 text-white/80 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        >
          <X className="h-5 w-5" />
        </button>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 transition-colors duration-300">
        {/* Header */}
        <header className="h-16 flex-shrink-0 bg-card border-b border-border flex items-center justify-between gap-1 px-2 sm:gap-2 sm:px-4 lg:px-6 transition-colors duration-300 sticky top-0 z-40">
          <div className="flex min-w-0 items-center gap-2 sm:gap-4 flex-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('common.open_sidebar')}
              className="lg:hidden"
              onClick={() => setIsSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
          </div>
          <div className="flex shrink-0 items-center gap-0 sm:gap-4">
            <LanguageSelector compact />
            <ProfileCompletionBadge />
            <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={t('common.notifications')}>
              <Bell className="h-5 w-5" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label={darkMode ? t('common.light_mode') : t('common.dark_mode')}
              onClick={toggleDarkMode}
            >
              {darkMode ? (
                <Sun className="h-5 w-5" />
              ) : (
                <Moon
                  className="h-5 w-5" />
              )}
            </Button>
            <div className="lg:hidden">
              <Button variant="ghost" size="icon" aria-label={t('common.logout')} onClick={handleLogout}>
                <LogOut className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </header>

        <section
          aria-label={portalTitle}
          className="flex flex-col gap-4 bg-gradient-to-r from-[#5B168A] via-[#7138F5] to-[#A32BC4] px-4 py-4 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8"
        >
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold tracking-tight sm:text-2xl">{portalTitle}</h1>
            <p className="mt-1 max-w-2xl text-sm text-white/80">{portalSubtitle}</p>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="h-auto w-full justify-start gap-3 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-left text-white hover:bg-white/20 hover:text-white sm:w-auto sm:min-w-64"
                aria-label={t('common.account_menu', 'Account menu')}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm font-semibold text-white">
                  {accountInitials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{accountName}</span>
                  <span className="block truncate text-xs text-white/75">{accountEmail}</span>
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-white/80" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="font-normal">
                <span className="block truncate text-sm font-medium">{accountName}</span>
                <span className="block truncate text-xs text-muted-foreground">{accountEmail}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{accountRole}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={handleLogout} className="text-destructive focus:text-destructive">
                <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('common.logout', 'Logout')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </section>

        {/* Page Content */}
        <div className="flex-1 bg-background">
          {children}
        </div>
      </main>
    </div>
  )
}

function CollapsibleNavItem({ menu, user, onNavigate, parentScope }: { menu: RbacMenu; user: ReturnType<typeof useAuthStore.getState>['user']; onNavigate?: () => void; parentScope?: string }) {
  const navigate = useNavigate();
  const currentPath = useLocation().pathname;
  const { t, language } = useLanguage();
  const scope = parentScope || getMenuScope(menu);
  const label = getMenuLabel(menu, language, t, scope);

  const children = Array.isArray(menu.children) ? menu.children : [];
  const hasChildren = children.length > 0;
  // Filter children based on showInSidebar and permissions
  const visibleChildren = hasChildren
    ? children.filter((child) => {
      if (child.showInSidebar === false) return false;
      if (isVendorSubscriptionPath(child.path) && !canAccessVendorSubscription(user)) return false;
      if (isAdminSubscriptionPath(child.path) && !canAccessAdminSubscription(user)) return false;
      if (child.path?.startsWith('/admin/subscriptions') && canAccessAdminSubscription(user)) return true;
      return child._backendAuthorized === true;
    })
    : [];

  const hasVisibleChildren = visibleChildren.length > 0;

  // Check if any child is active
  const isChildActive = hasVisibleChildren && visibleChildren.some((c: any) => currentPath === c.path || currentPath.startsWith(c.path + '/'));
  // Check if parent itself is active
  const isParentActive = currentPath === menu.path || currentPath.startsWith(menu.path + '/');

  const isActive = isParentActive || isChildActive;

  const [manuallyOpen, setManuallyOpen] = useState<boolean | null>(null);
  const isOpen = manuallyOpen ?? isActive;

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (hasVisibleChildren) {
      setManuallyOpen(!isOpen);
      return;
    }
    if (menu.path) {
      navigate(menu.path);
      onNavigate?.();
    }
  };

  return (
    <div className="flex flex-col space-y-1">
      <a
        href={menu.path || "#"}
        onClick={handleClick}
        className={`flex items-center justify-between px-3 py-2 rounded-md transition-colors ${isActive
          ? 'bg-white text-[#5B168A] font-medium shadow-sm'
          : 'text-white hover:bg-white/10 hover:text-white'
          }`}
      >
        <div className="flex items-center gap-3">
          {menu.icon ? <DynamicIcon name={menu.icon} /> : <LucideIcons.Circle className="h-5 w-5" />}
          <span>{label}</span>
        </div>
        {hasVisibleChildren && (
          <LucideIcons.ChevronDown className={`h-4 w-4 transition-transform duration-300 ${isOpen ? '' : '-rotate-90'}`} />
        )}
      </a>

      {hasVisibleChildren && (
        <div className={`grid overflow-hidden transition-[grid-template-rows,opacity] duration-300 ease-in-out ${isOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'}`}>
          <div className="min-h-0 overflow-hidden ml-4 pl-4 border-l border-white/30 space-y-1 py-1">
            {visibleChildren.map((child) => {
              if (Array.isArray(child.children) && child.children.length > 0) {
                return (
                  <CollapsibleNavItem
                    key={child.id}
                    menu={child}
                    user={user}
                    onNavigate={onNavigate}
                    parentScope={scope}
                  />
                );
              }
              const isThisChildActive = currentPath === child.path || currentPath.startsWith(child.path + '/');
              return (
                <a
                  key={child.id}
                  href={child.path || "#"}
                  onClick={(e) => {
                    e.preventDefault();
                    if (child.path) {
                      navigate(child.path);
                      onNavigate?.();
                    }
                  }}
                  className={`flex items-center gap-3 px-3 py-2 rounded-md transition-colors text-sm ${isThisChildActive
                    ? 'bg-white text-[#5B168A] font-medium shadow-sm'
                    : 'text-white/90 hover:bg-white/10 hover:text-white'
                    }`}
                >
                  {child.icon ? <DynamicIcon name={child.icon} className="h-4 w-4" /> : <LucideIcons.Circle className="h-4 w-4" />}
                  <span>{getMenuLabel(child, language, t, scope)}</span>
                </a>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function getMenuLabel(
  menu: RbacMenu,
  language: ReturnType<typeof useLanguage>['language'],
  t: ReturnType<typeof useLanguage>['t'],
  parentScope?: string,
): string {
  const localizedLabel = [language, ...(language === 'hi-Latn' ? ['hinglish', 'hi-en'] : [])]
    .map((locale) => menu.localizedLabels?.[locale])
    .find((value): value is string => typeof value === 'string' && Boolean(value.trim()));
  if (localizedLabel?.trim()) return localizedLabel.trim();
  const labelLanguage = menu.labelLanguage || menu.language;
  if (normalizeLanguageCode(labelLanguage) === language && menu.label?.trim()) return menu.label.trim();
  if (normalizeLanguageCode(labelLanguage) === language && typeof menu.localizedLabel === 'string' && menu.localizedLabel.trim()) {
    return menu.localizedLabel.trim();
  }

  const suppliedKey = typeof menu.translationKey === 'string' ? menu.translationKey.trim() : '';
  if (suppliedKey && hasTranslation(language, suppliedKey)) return t(suppliedKey);

  const backendLabel = menu.label?.trim();
  const normalizedLabel = backendLabel
    ?.toLowerCase()
    .replace(/&/g, '_')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!normalizedLabel) return language === 'en' ? backendLabel || t('common.menu_item') : t('common.menu_item');

  const scopedKey = parentScope ? `navigation.${parentScope}_${normalizedLabel}` : '';
  if (scopedKey && hasTranslation(language, scopedKey)) return t(scopedKey);

  const key = `navigation.${normalizedLabel}`;
  if (hasTranslation(language, key)) return t(key);
  return language === 'en' ? backendLabel || t('common.menu_item') : t('common.menu_item');
}

function getMenuScope(menu: RbacMenu): string | undefined {
  const path = String(menu.path || '').trim().toLowerCase();
  const pathScopes: Array<[string, string]> = [
    ['/whatsapp', 'whatsapp'],
    ['/inventory', 'inventory'],
    ['/reports-analytics', 'reports'],
    ['/reports', 'reports'],
    ['/tracking', 'tracking'],
    ['/admin/referrals', 'referrals'],
    ['/vendor/referrals', 'referrals'],
    ['/referrals', 'referrals'],
    ['/admin/expenses', 'expenses'],
    ['/vendor/expenses', 'expenses'],
    ['/expenses', 'expenses'],
    ['/payments', 'payments'],
    ['/payment', 'payments'],
    ['/wallet', 'wallet'],
    ['/admin/coupons', 'coupons'],
    ['/vendor/coupons', 'coupons'],
    ['/coupons', 'coupons'],
    ['/services', 'services'],
    ['/staff', 'staff'],
    ['/attendance', 'attendance'],
    ['/customers', 'customers'],
    ['/bookings', 'bookings'],
    ['/billing', 'billing'],
    ['/subscriptions', 'subscriptions'],
    ['/salons', 'salons'],
    ['/branches', 'branches'],
    ['/feed', 'feed'],
  ];
  const pathScope = pathScopes.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  if (pathScope) return pathScope[1];

  const label = String(menu.label || '').trim().toLowerCase().replace(/&/g, 'and');
  const labelScopes: Record<string, string> = {
    whatsapp: 'whatsapp',
    inventory: 'inventory',
    reports: 'reports',
    'reports analytics': 'reports',
    'reports and analytics': 'reports',
    tracking: 'tracking',
    'payment wallet': 'payments',
    'payment and wallet': 'payments',
    wallet: 'wallet',
    'referral management': 'referrals',
    referrals: 'referrals',
    expenses: 'expenses',
    services: 'services',
    staff: 'staff',
    attendance: 'attendance',
    stock: 'inventory',
    gst: 'billing',
    customers: 'customers',
    bookings: 'bookings',
    billing: 'billing',
    subscriptions: 'subscriptions',
    salons: 'salons',
    branches: 'branches',
    feed: 'feed',
    coupons: 'coupons',
    'coupons discounts': 'coupons',
    'access control': 'access_control',
  };
  return labelScopes[label];
}
