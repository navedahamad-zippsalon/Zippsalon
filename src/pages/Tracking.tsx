import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Activity, Clock3, Download, Eye, RefreshCw, Search, Users } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { usePermissionContext } from '@/components/PermissionGuard'
import { useSalonBranchFilter } from '@/hooks/useSalonBranchFilter'
import { trackingService, type TrackingFilters } from '@/services/tracking.service'
import { isProhibitedIdHeader, parseCsv, serializeCsv } from '@/services/export.service'
import { format, isValid, parseISO } from 'date-fns'
import { Badge } from '@/components/ui/badge'

type Row = Record<string, unknown>
type Range = 'today' | 'yesterday' | '7d' | '30d' | 'this-month' | 'previous-month' | 'custom'
type Column = { label: string; fields: string[]; format?: 'date' | 'time' | 'datetime' | 'duration' | 'durationMs' | 'status' | 'percent' }

const col = (label: string, ...fields: string[]): Column => ({ label, fields })
const dateCol = (label: string, ...fields: string[]): Column => ({ label, fields, format: 'date' })
const timeCol = (label: string, ...fields: string[]): Column => ({ label, fields, format: 'time' })
const dateTimeCol = (label: string, ...fields: string[]): Column => ({ label, fields, format: 'datetime' })
const durationCol = (label: string, ...fields: string[]): Column => ({ label, fields, format: 'duration' })
const durationMsCol = (label: string, ...fields: string[]): Column => ({ label, fields, format: 'durationMs' })
const statusCol = (label: string, ...fields: string[]): Column => ({ label, fields, format: 'status' })
const percentCol = (label: string, ...fields: string[]): Column => ({ label, fields, format: 'percent' })

const sections: Record<string, { title: string; description: string; resource?: string; permission?: string }> = {
  '': { title: 'Tracking', description: 'Usage, sessions, and activity across your organization.', permission: 'tracking.overview' },
  activity: { title: 'User Activity', description: 'Search and review user actions across CRM and Customer App.', resource: 'activity', permission: 'tracking.activity' },
  sessions: { title: 'Login Sessions', description: 'Session duration, active time, and device details.', resource: 'sessions', permission: 'tracking.sessions' },
  'menu-usage': { title: 'CRM Menu Usage', description: 'Menu visits and active time aggregated by the backend.', resource: 'menu-usage', permission: 'tracking.menu_usage' },
  'customer-app': { title: 'Customer App Usage', description: 'Customer screen views and duration from backend analytics.', resource: 'customer-app', permission: 'tracking.customer_app' },
  vendors: { title: 'Vendor Usage', description: 'Vendor sessions, menu visits, and activity.', resource: 'vendors', permission: 'tracking.vendor' },
  staff: { title: 'Staff Usage', description: 'Staff sessions, menu visits, and activity.', resource: 'staff', permission: 'tracking.staff' },
  customers: { title: 'Customer Usage', description: 'Customer App sessions, screen views, and device activity.', resource: 'customers', permission: 'tracking.customer' },
  'location-device': { title: 'Location & Device', description: 'Approximate IP-derived location and device history.', resource: 'location-device', permission: 'tracking.location' },
  analytics: { title: 'Tracking Analytics', description: 'Daily, weekly, and monthly usage aggregates.', resource: 'analytics', permission: 'tracking.analytics' },
}

const tableColumns: Record<string, Column[]> = {
  activity: [
    dateCol('Date', 'createdAt', 'timestamp', 'dateTime', 'date'), timeCol('Time', 'time', 'createdAt', 'timestamp', 'dateTime'),
    col('User', 'userName', 'user.name', 'user.fullName', 'name'), col('Role', 'roleName', 'role.name', 'role', 'actorType'),
    col('Vendor', 'vendorName', 'vendor.name'), col('Salon', 'salonName', 'salon.name'), col('Branch', 'branchName', 'branch.name'),
    col('Session', 'sessionReference', 'sessionId', 'session.id'), col('Menu', 'menuNameSnapshot', 'menuName', 'menu.name', 'menu'), col('Screen', 'screenName', 'screen.name', 'screen'),
    col('Route', 'route', 'screenPath', 'path'), col('Action', 'action'), col('Event', 'eventType', 'event'),
    col('Entity Type', 'entityType', 'entity.type'), col('Entity Reference', 'entityReference', 'entity.reference', 'entityId'),
    col('Device', 'deviceName', 'device.name', 'deviceType', 'device'), col('Browser', 'browser.name', 'browser'),
    col('OS', 'operatingSystem', 'os.name', 'os'), col('IP Address', 'ipAddress', 'ip'),
    col('City', 'city', 'location.city'), col('State', 'state', 'location.state'), col('App Version', 'appVersion'),
    durationMsCol('Duration', 'durationMs', 'duration', 'durationSeconds', 'activeTime'), statusCol('Status', 'status'),
  ],
  sessions: [
    col('Session ID', 'sessionId', 'id'), col('User', 'userName', 'user.name', 'user.fullName', 'name'),
    col('Role', 'roleName', 'role.name', 'role', 'actorType'), col('Vendor', 'vendorName', 'vendor.name'),
    col('Salon', 'salonName', 'salon.name'), col('Branch', 'branchName', 'branch.name'),
    dateCol('Login Date', 'loginAt', 'loginDate', 'loginTime'), timeCol('Login Time', 'loginTime', 'loginAt'),
    dateCol('Logout Date', 'logoutAt', 'logoutDate', 'logoutTime'), timeCol('Logout Time', 'logoutTime', 'logoutAt'),
    dateTimeCol('Last Activity', 'lastActivityAt', 'lastActivity'), durationCol('Duration', 'totalDurationSeconds', 'sessionDuration', 'durationSeconds', 'duration'),
    statusCol('Status', 'trackingStatus', 'status'), col('Device', 'deviceName', 'device.name', 'deviceType', 'device'),
    col('Browser', 'browser.name', 'browser'), col('OS', 'operatingSystem', 'os.name', 'os'),
    col('App Version', 'appVersion'), col('IP Address', 'ipAddress', 'ip'), col('City', 'city', 'location.city'),
    col('State', 'state', 'location.state'), col('Country', 'country', 'location.country'), col('Activities', 'activityCount', 'activities'),
  ],
  'menu-usage': [
    col('Menu', 'menu', 'menuName', 'menu.name', 'name'), col('Parent Menu', 'parentMenuName', 'parentMenu.name', 'parentMenu'),
    col('Route', 'route', 'menuRoute'), col('Role', 'roleName', 'role.name', 'role'),
    col('Total Views', 'totalViews', 'visitCount', 'views'), col('Unique Users', 'uniqueUsers', 'uniqueUserCount'),
    col('Vendor Users', 'vendorUsers', 'vendorCount'), col('Staff Users', 'staffUsers', 'staffCount'),
    col('Admin Users', 'adminUsers', 'adminCount'), dateTimeCol('First Used', 'firstUsed', 'firstUsedAt'),
    dateTimeCol('Last Used', 'lastUsed', 'lastUsedAt'), col('Avg Usage/User', 'averageUsagePerUser', 'avgUsagePerUser'),
    durationMsCol('Avg Time', 'averageDurationMs', 'averageDuration', 'averageTimeSeconds', 'avgTime'),
    percentCol('% of Total', 'percentageOfTotal', 'percentOfTotal', 'percentage'), col('Trend', 'trend', 'trendDirection'),
    statusCol('Status', 'status'),
  ],
  'customer-app': [
    col('Customer', 'customerName', 'customer.name', 'customer', 'userName', 'user.name'), col('Screen', 'screenName', 'screen.name', 'screen'),
    col('Screen Route', 'screenRoute', 'route', 'screen.route'), col('Session', 'sessionReference', 'sessionId', 'session.id', 'sessionCount'),
    col('View Count', 'viewCount', 'screenViews', 'views'), col('Action Count', 'actionCount', 'actions'),
    durationMsCol('Total Duration', 'totalDurationMs', 'totalDuration', 'durationSeconds', 'totalTime'),
    durationMsCol('Avg Duration', 'averageDurationMs', 'averageDuration', 'averageDurationSeconds', 'avgDuration'),
    dateTimeCol('First Visit', 'firstVisitAt', 'firstVisit'), dateTimeCol('Last Visit', 'lastVisitAt', 'lastVisit'),
    col('Device', 'deviceName', 'device.name', 'deviceType', 'device'), col('OS', 'operatingSystem', 'os.name', 'os'),
    col('App Version', 'appVersion'), col('City', 'city', 'location.city'), col('State', 'state', 'location.state'), statusCol('Status', 'status'),
  ],
  vendors: [
    col('Vendor', 'vendorName', 'userName', 'vendor.name', 'name'), statusCol('Status', 'status', 'onlineStatus', 'online'),
    col('Salon', 'salonName', 'salon.name', 'salon'), col('Branch', 'branchName', 'branch.name'), col('Staff Count', 'staffCount'),
    col('Login Count', 'loginCount'), col('Sessions', 'totalSessions', 'sessionCount', 'sessions'), col('Active Sessions', 'activeSessions'),
    col('Activities', 'activityCount', 'activities'), col('Menu Views', 'menuViews'),
    durationCol('Avg Session', 'averageSessionSeconds', 'averageSessionDuration', 'averageSession', 'avgSessionSeconds'),
    dateTimeCol('Last Login', 'lastLogin', 'lastLoginAt'), dateTimeCol('Last Activity', 'lastActivityAt', 'lastActivity'),
    col('Most Used Menu', 'mostUsedMenu.name', 'mostUsedMenu', 'mostUsedMenuOrScreen'), col('Device', 'mostUsedDevice', 'deviceName', 'device.name', 'device'),
    col('Browser', 'mostUsedBrowser', 'browser.name', 'browser'), col('City', 'city', 'location.city'), col('State', 'state', 'location.state'),
    col('Activity Trend', 'activityTrend', 'trend'),
  ],
  staff: [
    col('Staff', 'staffName', 'userName', 'staff.name', 'name'), statusCol('Status', 'status', 'onlineStatus', 'online'),
    col('Vendor', 'vendorName', 'vendor.name'), col('Salon', 'salonName', 'salon.name', 'salon'), col('Branch', 'branchName', 'branch.name'),
    col('Role', 'roleName', 'role.name', 'role'), col('Login Count', 'loginCount'), col('Sessions', 'totalSessions', 'sessionCount', 'sessions'),
    col('Active Sessions', 'activeSessions'), col('Activities', 'activityCount', 'activities'), col('Menu Views', 'menuViews'),
    durationCol('Avg Session', 'averageSessionSeconds', 'averageSessionDuration', 'averageSession', 'avgSessionSeconds'),
    dateTimeCol('Last Login', 'lastLogin', 'lastLoginAt'), dateTimeCol('Last Activity', 'lastActivityAt', 'lastActivity'),
    col('Most Used Menu', 'mostUsedMenu.name', 'mostUsedMenu'), col('Device', 'mostUsedDevice', 'deviceName', 'device.name', 'device'),
    col('Browser', 'mostUsedBrowser', 'browser.name', 'browser'), col('OS', 'operatingSystem', 'os.name', 'os'),
    col('City', 'city', 'location.city'), col('State', 'state', 'location.state'), col('Activity Status', 'activityStatus', 'status'),
  ],
  customers: [
    col('Customer', 'customerName', 'userName', 'customer.name', 'name'), statusCol('Status', 'customerStatus', 'status', 'onlineStatus', 'online'),
    col('Login Count', 'loginCount'), col('Sessions', 'totalSessions', 'sessionCount', 'sessions'), col('Active Sessions', 'activeSessions'),
    col('App Sessions', 'appSessions'), col('Screen Views', 'screenViews', 'viewCount'), col('Activities', 'activityCount', 'activities'),
    durationCol('Avg Session', 'averageSessionSeconds', 'averageSessionDuration', 'averageSession', 'avgSessionSeconds'),
    dateTimeCol('Last Login', 'lastLogin', 'lastLoginAt'), dateTimeCol('Last Activity', 'lastActivityAt', 'lastActivity'),
    col('Most Used Screen', 'mostUsedScreen.name', 'mostUsedScreen'), col('Device', 'mostUsedDevice', 'deviceName', 'device.name', 'device'),
    col('Browser', 'mostUsedBrowser', 'browser.name', 'browser'), col('OS', 'operatingSystem', 'os.name', 'os'), col('App Version', 'appVersion'),
    col('City', 'city', 'location.city'), col('State', 'state', 'location.state'), col('Booking Activity', 'bookingActivity', 'bookingActivityCount'),
    statusCol('Activity Status', 'activityStatus', 'status', 'onlineStatus', 'online'),
  ],
  'location-device': [
    col('User', 'userName', 'user.name', 'user.fullName', 'name'), col('Role', 'roleName', 'role.name', 'role', 'actorType'),
    col('Vendor', 'vendorName', 'vendor.name'), col('Salon', 'salonName', 'salon.name'), col('Branch', 'branchName', 'branch.name'),
    col('Country', 'country', 'location.country'), col('State', 'state', 'location.state'), col('City', 'city', 'location.city'),
    col('Device Type', 'deviceType', 'device.type'), col('Device Name', 'deviceName', 'device.name', 'device'),
    col('Browser', 'browser.name', 'browser'), col('Operating System', 'operatingSystem', 'os.name', 'os'),
    col('App Version', 'appVersion'), col('IP Address', 'ipAddress', 'ip'), col('Sessions', 'sessionCount', 'sessions'),
    col('Activities', 'activityCount', 'activities'), dateTimeCol('First Seen', 'firstSeen', 'firstSeenAt'),
    dateTimeCol('Last Seen', 'lastSeen', 'lastSeenAt'), statusCol('Status', 'status'),
  ],
}

const getObject = (value: unknown): Row => value && typeof value === 'object' ? value as Row : {}
const valueAt = (row: Row, path: string): unknown => path.split('.').reduce<unknown>((current, part) => {
  if (!current || typeof current !== 'object') return undefined
  return (current as Row)[part]
}, row)
const first = (row: Row, keys: string[]) => keys.map((key) => valueAt(row, key)).find((value) => value !== undefined && value !== null && value !== '')
const display = (value: unknown): string => {
  if (value === undefined || value === null || value === '') return 'N/A'
  if (typeof value === 'number' && !Number.isFinite(value)) return 'N/A'
  if (typeof value === 'object') {
    const object = value as Row
    const name = object.name ?? object.fullName ?? object.label ?? object.title ?? object.menuName ?? object.screenName ?? object.menu ?? object.screen ?? object.device ?? object.browser ?? object.city ?? object.value
    return name === undefined || name === null || name === '' ? 'N/A' : display(name)
  }
  if (typeof value === 'boolean') return value ? 'Online' : 'Offline'
  return String(value)
}
const formatDateValue = (value: unknown, pattern: string) => {
  if (typeof value === 'string' && pattern === 'HH:mm:ss' && /^\d{1,2}:\d{2}(:\d{2})?$/.test(value)) {
    return value.length === 5 ? `${value}:00` : value
  }
  if (typeof value === 'number' || (typeof value === 'string' && /^\d{10,13}$/.test(value))) {
    const numeric = Number(value)
    const date = new Date(numeric < 1e12 ? numeric * 1000 : numeric)
    return isValid(date) ? format(date, pattern) : 'N/A'
  }
  if (typeof value !== 'string') return 'N/A'
  const date = parseISO(value)
  return isValid(date) ? format(date, pattern) : 'N/A'
}
const formatDuration = (value: unknown, milliseconds = false) => {
  if (typeof value === 'string' && /[a-z]/i.test(value)) return value
  const raw = Number(value)
  if (!Number.isFinite(raw) || raw < 0) return 'N/A'
  let seconds = Math.floor(milliseconds ? raw / 1000 : raw)
  const hours = Math.floor(seconds / 3600)
  seconds %= 3600
  const minutes = Math.floor(seconds / 60)
  seconds %= 60
  if (hours) return `${hours}h ${minutes}m ${seconds}s`
  if (minutes) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}
const renderCell = (row: Row, column: Column) => {
  const value = first(row, column.fields)
  if (column.label === 'Logout Date' || column.label === 'Logout Time') {
    const sessionStatus = String(first(row, ['status', 'sessionStatus']) ?? '').toUpperCase()
    if (sessionStatus === 'ACTIVE' || sessionStatus === 'ONLINE') return 'Active'
  }
  if (column.format === 'date') return value ? formatDateValue(value, 'dd MMM yyyy') : 'N/A'
  if (column.format === 'time') return value ? formatDateValue(value, 'HH:mm:ss') : 'N/A'
  if (column.format === 'datetime') return value ? formatDateValue(value, 'dd MMM yyyy HH:mm:ss') : 'N/A'
  if (column.format === 'duration') return formatDuration(value)
  if (column.format === 'durationMs') return formatDuration(value, true)
  if (column.format === 'percent') {
    const numeric = Number(value)
    return value === undefined || value === null || !Number.isFinite(numeric) ? 'N/A' : `${numeric}%`
  }
  return display(value)
}
const dateOnly = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

function rangeDates(range: Range, from: string, to: string) {
  const today = new Date()
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const end = new Date(start)
  if (range === 'yesterday') {
    start.setDate(start.getDate() - 1)
    end.setDate(end.getDate() - 1)
  } else if (range === '7d') start.setDate(start.getDate() - 6)
  else if (range === '30d') start.setDate(start.getDate() - 29)
  else if (range === 'this-month') start.setDate(1)
  else if (range === 'previous-month') {
    start.setDate(1)
    start.setMonth(start.getMonth() - 1)
    end.setDate(0)
  }
  return range === 'custom'
    ? { startDate: from || undefined, endDate: to || undefined }
    : { startDate: dateOnly(start), endDate: dateOnly(end) }
}

function statusMessage(error: unknown) {
  const failure = error as {
    response?: { status?: number; data?: unknown }
    code?: string
    message?: string
  }
  const status = failure.response?.status
  const body = getObject(failure.response?.data)
  const detail = [body.message, body.error, body.detail].find((value) => typeof value === 'string')
  if (error instanceof Error && error.name === 'TrackingResponseError') return `Invalid Tracking API response: ${error.message}`
  if (status === 401) return 'Your session is no longer valid. Sign in again to view tracking data.'
  if (status === 403) return 'You do not have permission to access Tracking.'
  if (status === 404) return `Tracking API endpoint not found (404).${detail ? ` ${String(detail)}` : ''}`
  if (status === 422) return `Tracking filters were rejected (422).${detail ? ` ${String(detail)}` : ''}`
  if (status && status >= 500) return `Tracking service returned a server error (${status}).${detail ? ` ${String(detail)}` : ''}`
  if (failure.code === 'ECONNABORTED' || failure.code === 'ETIMEDOUT') return 'The Tracking request timed out. Try again.'
  if (!failure.response) return 'Could not connect to the Tracking service. Check the connection and try again.'
  return detail ? `Tracking request failed (${status ?? 'unknown status'}): ${String(detail)}` : `Tracking request failed (${status ?? failure.message ?? 'unknown error'}).`
}

function statusCode(error: unknown) {
  return (error as { response?: { status?: number } })?.response?.status
}

function isActiveStatus(value: unknown) {
  return ['ACTIVE', 'ONLINE', 'IDLE'].includes(String(value ?? '').toUpperCase())
}

function usageVariant(value: unknown): 'default' | 'secondary' | 'destructive' {
  const count = Number(value)
  if (!Number.isFinite(count)) return 'secondary'
  if (count >= 1000) return 'default'
  if (count >= 100) return 'secondary'
  return 'destructive'
}

function sanitizeTrackingCsv(csv: string) {
  const rows = parseCsv(csv)
  if (!rows.length) throw new Error('The tracking export did not contain a CSV header.')
  const headers = rows[0]
  const allowed = headers.flatMap((header, index) =>
    isProhibitedIdHeader(header) || /(password|otp|token|secret|credential)/i.test(header) ? [] : [index],
  )
  if (!allowed.length) throw new Error('The tracking export did not contain any safe columns.')
  return serializeCsv(
    allowed.map((index) => headers[index]),
    rows.slice(1).map((row) => allowed.map((index) => row[index] ?? '')),
  )
}

export default function TrackingPage({ actorType: actorTypeOverride }: { actorType?: string } = {}) {
  const { pathname } = useLocation()
  const params = useParams()
  const actorType = actorTypeOverride || params.actorType
  const userId = params.userId
  const pathSection = pathname
    .replace(/^\/(?:admin\/)?tracking\/?/i, '')
    .split('/')[0]
    .toLowerCase()
  const sectionKey = pathSection === 'overview' ? '' : pathSection
  const section = sections[sectionKey] || sections['']
  const [range, setRange] = useState<Range>('30d')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState('')
  const [vendorId, setVendorId] = useState('')
  const [salonId, setSalonId] = useState('')
  const [branchId, setBranchId] = useState('')
  const [actorFilter, setActorFilter] = useState('')
  const [status, setStatus] = useState('')
  const [online, setOnline] = useState('')
  const [eventType, setEventType] = useState('')
  const [menuQuery, setMenuQuery] = useState('')
  const [screenQuery, setScreenQuery] = useState('')
  const [staffQuery, setStaffQuery] = useState('')
  const [customerQuery, setCustomerQuery] = useState('')
  const [roleQuery, setRoleQuery] = useState('')
  const [deviceQuery, setDeviceQuery] = useState('')
  const [browserQuery, setBrowserQuery] = useState('')
  const [osQuery, setOsQuery] = useState('')
  const [cityQuery, setCityQuery] = useState('')
  const [stateQuery, setStateQuery] = useState('')
  const [actionQuery, setActionQuery] = useState('')
  const [userQuery, setUserQuery] = useState('')
  const [sort, setSort] = useState('')
  const [pageState, setPageState] = useState({ route: '', page: 1 })
  const page = pageState.route === pathname ? pageState.page : 1
  const setPage = (nextPage: number) => setPageState({ route: pathname, page: nextPage })
  const [limit, setLimit] = useState(25)
  const [activePeriod, setActivePeriod] = useState('daily')
  const [detailTab, setDetailTab] = useState('overview')
  const dates = rangeDates(range, from, to)
  const filterParams: TrackingFilters = {
    datePreset: range,
    ...dates,
    search: search || undefined,
    vendorId: vendorId || undefined,
    salonId: salonId || undefined,
    branchId: branchId || undefined,
    actorType: actorFilter || undefined,
    status: status || undefined,
    online: online || undefined,
    eventType: eventType || undefined,
    menuId: menuQuery || undefined,
    screen: screenQuery || undefined,
    staffId: staffQuery || undefined,
    customerId: customerQuery || undefined,
    role: roleQuery || undefined,
    device: deviceQuery || undefined,
    browser: browserQuery || undefined,
    os: osQuery || undefined,
    city: cityQuery || undefined,
    state: stateQuery || undefined,
    action: actionQuery || undefined,
    user: userQuery || undefined,
    sort: sectionKey === 'menu-usage' ? sort || undefined : undefined,
  }
  const { hasPermission } = usePermissionContext()
  const canExport = hasPermission('tracking.export')
  const { vendorOptions, salonOptions, branchOptions } = useSalonBranchFilter(salonId || undefined, vendorId || undefined)
  const isDetail = Boolean(actorType && userId)

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchText.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [searchText])
  const updateFilter = (setter: (value: string) => void, value: string) => {
    setter(value)
    setPage(1)
  }

  const overviewQuery = useQuery({
    queryKey: ['tracking-overview', filterParams],
    queryFn: () => trackingService.overview(filterParams),
    enabled: !isDetail && sectionKey === '',
    refetchInterval: 45000,
  })
  const analyticsQuery = useQuery({
    queryKey: ['tracking-analytics', filterParams, activePeriod],
    queryFn: () => trackingService.analytics({ ...filterParams, period: activePeriod }),
    enabled: !isDetail && (sectionKey === 'analytics' || sectionKey === 'location-device'),
  })
  const detailQuery = useQuery({
    queryKey: ['tracking-detail', actorType, userId, detailTab, filterParams],
    queryFn: () => trackingService.detail(actorType!, userId!, { ...filterParams, tab: detailTab, page, limit }),
    enabled: isDetail,
  })
  const listQuery = useQuery({
    queryKey: ['tracking-list', section.resource, filterParams, page, limit],
    queryFn: () => trackingService.list(section.resource!, { ...filterParams, page, limit }),
    enabled: !isDetail && Boolean(section.resource) && sectionKey !== 'analytics',
  })

  const overview = getObject(overviewQuery.data)
  const analytics = getObject(analyticsQuery.data)
  const loginData = series(analytics, 'logins', 'loginTrend')
  const crmMenuData = series(analytics, 'menuAnalytics', 'crmMenus')
  const appScreenData = series(analytics, 'customerAppAnalytics', 'appScreens')
  const query = isDetail ? detailQuery : sectionKey === '' ? overviewQuery : sectionKey === 'analytics' ? analyticsQuery : listQuery
  const pageData = getObject(isDetail ? detailQuery.data : listQuery.data)
  const items = isDetail ? detailQuery.data : listQuery.data
  const tableRows = Array.isArray(items) ? items as Row[] : Array.isArray(pageData.items) ? pageData.items as Row[] : []
  const total = Number(pageData.total ?? tableRows.length)
  const totalPages = Math.max(1, Number(pageData.totalPages ?? Math.ceil(total / limit)))
  const columns = [{ label: '#', fields: [] }, ...(tableColumns[sectionKey] || [])]
  if (['vendors', 'staff', 'customers'].includes(sectionKey)) columns.push({ label: 'Details', fields: [] })
  const detailPayload = getObject(detailQuery.data)
  const detailRows = Array.isArray(detailPayload.items) ? detailPayload.items as Row[] : []

  const handleExport = async () => {
    try {
      const response = await trackingService.export({ ...filterParams, resource: section.resource || sectionKey || 'overview' })
      const csv = sanitizeTrackingCsv(await response.data.text())
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `tracking-${sectionKey || 'overview'}.csv`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      toast.error(error instanceof Error && !('response' in error) ? error.message : statusMessage(error))
    }
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">{isDetail ? 'User Tracking Details' : section.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{isDetail ? 'Session, usage, and activity history.' : section.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
          {canExport && <Button variant="outline" onClick={() => void handleExport()}><Download className="mr-2 h-4 w-4" />Export CSV</Button>}
        </div>
      </header>

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground">Date range</label><Select value={range} onValueChange={(value) => { setRange(value as Range); setPage(1) }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{[['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 Days'], ['30d', 'Last 30 Days'], ['this-month', 'This Month'], ['previous-month', 'Previous Month'], ['custom', 'Custom Range']].map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>
          {range === 'custom' && <><div className="space-y-1"><label htmlFor="tracking-from" className="text-xs font-medium text-muted-foreground">From</label><Input id="tracking-from" type="date" value={from} onChange={(event) => updateFilter(setFrom, event.target.value)} /></div><div className="space-y-1"><label htmlFor="tracking-to" className="text-xs font-medium text-muted-foreground">To</label><Input id="tracking-to" type="date" value={to} onChange={(event) => updateFilter(setTo, event.target.value)} /></div></>}
          <div className="relative space-y-1"><label htmlFor="tracking-search" className="text-xs font-medium text-muted-foreground">Search</label><Search className="absolute left-3 top-9 h-4 w-4 text-muted-foreground" /><Input id="tracking-search" className="pl-9" placeholder="Name, email, phone" value={searchText} onChange={(event) => { setSearchText(event.target.value); setPage(1) }} /></div>
          <FilterSelect label="Actor type" value={actorFilter} onChange={(value) => updateFilter(setActorFilter, value)} options={['VENDOR', 'STAFF', 'CUSTOMER']} />
          <FilterSelect label="Vendor" value={vendorId} onChange={(value) => { updateFilter(setVendorId, value); setSalonId(''); setBranchId('') }} options={vendorOptions.map(({ value, label }) => [value, label])} />
          <FilterSelect label="Salon" value={salonId} onChange={(value) => { updateFilter(setSalonId, value); setBranchId('') }} options={salonOptions.map(({ value, label }) => [value, label])} />
          <FilterSelect label="Branch" value={branchId} onChange={(value) => updateFilter(setBranchId, value)} options={branchOptions.map(({ value, label }) => [value, label])} />
          <FilterSelect label="Online" value={online} onChange={(value) => updateFilter(setOnline, value)} options={['online', 'idle', 'offline']} />
          <FilterSelect label="Status" value={status} onChange={(value) => updateFilter(setStatus, value)} options={['ACTIVE', 'COMPLETED', 'EXPIRED', 'LOGGED_OUT']} />
          <div className="space-y-1"><label htmlFor="tracking-event" className="text-xs font-medium text-muted-foreground">Event type</label><Input id="tracking-event" placeholder="Filter event type" value={eventType} onChange={(event) => updateFilter(setEventType, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-menu" className="text-xs font-medium text-muted-foreground">Menu ID</label><Input id="tracking-menu" placeholder="Filter by menu ID" value={menuQuery} onChange={(event) => updateFilter(setMenuQuery, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-screen" className="text-xs font-medium text-muted-foreground">Customer screen</label><Input id="tracking-screen" placeholder="Search screen" value={screenQuery} onChange={(event) => updateFilter(setScreenQuery, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-staff" className="text-xs font-medium text-muted-foreground">Staff ID</label><Input id="tracking-staff" placeholder="Filter by staff ID" value={staffQuery} onChange={(event) => updateFilter(setStaffQuery, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-customer" className="text-xs font-medium text-muted-foreground">Customer ID</label><Input id="tracking-customer" placeholder="Filter by customer ID" value={customerQuery} onChange={(event) => updateFilter(setCustomerQuery, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-role" className="text-xs font-medium text-muted-foreground">Role</label><Input id="tracking-role" placeholder="Filter by role" value={roleQuery} onChange={(event) => updateFilter(setRoleQuery, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-user" className="text-xs font-medium text-muted-foreground">User</label><Input id="tracking-user" placeholder="Filter by user" value={userQuery} onChange={(event) => updateFilter(setUserQuery, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-device" className="text-xs font-medium text-muted-foreground">Device</label><Input id="tracking-device" placeholder="Filter by device" value={deviceQuery} onChange={(event) => updateFilter(setDeviceQuery, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-browser" className="text-xs font-medium text-muted-foreground">Browser</label><Input id="tracking-browser" placeholder="Filter by browser" value={browserQuery} onChange={(event) => updateFilter(setBrowserQuery, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-os" className="text-xs font-medium text-muted-foreground">OS</label><Input id="tracking-os" placeholder="Filter by OS" value={osQuery} onChange={(event) => updateFilter(setOsQuery, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-city" className="text-xs font-medium text-muted-foreground">City</label><Input id="tracking-city" placeholder="Filter by city" value={cityQuery} onChange={(event) => updateFilter(setCityQuery, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-state" className="text-xs font-medium text-muted-foreground">State</label><Input id="tracking-state" placeholder="Filter by state" value={stateQuery} onChange={(event) => updateFilter(setStateQuery, event.target.value)} /></div>
          <div className="space-y-1"><label htmlFor="tracking-action" className="text-xs font-medium text-muted-foreground">Action</label><Input id="tracking-action" placeholder="Filter by action" value={actionQuery} onChange={(event) => updateFilter(setActionQuery, event.target.value)} /></div>
        </CardContent>
      </Card>

      {query.isLoading ? <LoadingState /> : query.isError ? (statusCode(query.error) === 403 ? <Navigate to="/403" replace /> : <ErrorState error={query.error} retry={() => void query.refetch()} />) : isDetail ? (
        <DetailView actorType={actorType!} payload={detailPayload} rows={detailRows} activeTab={detailTab} setActiveTab={setDetailTab} page={page} setPage={setPage} limit={limit} setLimit={setLimit} total={total} totalPages={totalPages} isFetching={detailQuery.isFetching} />
      ) : sectionKey === '' ? (
        <Overview data={overview} />
      ) : sectionKey === 'analytics' ? (
        <AnalyticsDashboard data={analytics} loginData={loginData} menuData={crmMenuData} screenData={appScreenData} activePeriod={activePeriod} setActivePeriod={setActivePeriod} loading={analyticsQuery.isFetching} />
      ) : (
        <>
          {sectionKey === 'location-device' && (analyticsQuery.isError
            ? statusCode(analyticsQuery.error) === 403
              ? <Navigate to="/403" replace />
              : <ErrorState error={analyticsQuery.error} retry={() => void analyticsQuery.refetch()} />
            : <LocationDeviceSummary data={analytics} totalDevices={total} loading={analyticsQuery.isFetching} />)}
          {sectionKey === 'menu-usage' && <div className="flex items-center gap-2"><span className="text-sm text-muted-foreground">Sort by</span><Select value={sort || '__default__'} onValueChange={(value) => updateFilter(setSort, value === '__default__' ? '' : value)}><SelectTrigger className="w-48"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__default__">Default order</SelectItem><SelectItem value="totalViews">Visit Count</SelectItem><SelectItem value="uniqueUsers">Unique Users</SelectItem><SelectItem value="activeTime" disabled>Active Time (API unsupported)</SelectItem></SelectContent></Select></div>}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">{section.title}</CardTitle>
              <div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{total} records</span><Select value={String(limit)} onValueChange={(value) => { setLimit(Number(value)); setPage(1) }}><SelectTrigger className="w-24"><SelectValue /></SelectTrigger><SelectContent>{[10, 25, 50, 100].map((value) => <SelectItem key={value} value={String(value)}>{value} / page</SelectItem>)}</SelectContent></Select></div>
            </CardHeader>
            <CardContent>
              {tableRows.length === 0 ? <EmptyState /> : <Table><TableHeader><TableRow>{columns.map(({ label }) => <TableHead key={label} className="whitespace-nowrap">{label}</TableHead>)}</TableRow></TableHeader><TableBody>{tableRows.map((row, index) => <TableRow key={String(row.id ?? row.sessionId ?? row.eventId ?? index)}>{columns.map((column) => <TableCell key={column.label} className="whitespace-nowrap">{column.label === '#' ? (page - 1) * limit + index + 1 : column.label === 'Details' ? <Link className="inline-flex items-center text-primary hover:underline" to={`/admin/tracking/${sectionKey === 'vendors' ? 'vendor' : sectionKey === 'staff' ? 'staff' : 'customer'}/${encodeURIComponent(String(row.userId ?? row.vendorId ?? row.staffId ?? row.customerId ?? row.id ?? ''))}`}><Eye className="mr-1 h-4 w-4" />Details</Link> : column.format === 'status' ? <Badge variant={isActiveStatus(first(row, column.fields)) ? 'default' : 'secondary'}>{renderCell(row, column)}</Badge> : sectionKey === 'menu-usage' && column.label === 'Total Views' ? <Badge variant={usageVariant(first(row, column.fields))}>{renderCell(row, column)}</Badge> : renderCell(row, column)}</TableCell>)}</TableRow>)}</TableBody></Table>}
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-muted-foreground">Showing {tableRows.length ? (page - 1) * limit + 1 : 0}–{Math.min(page * limit, total)} of {total}</p><PaginationControls page={page} pages={totalPages} setPage={setPage} isFetching={query.isFetching} /></div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: Array<string | [string, string]> }) {
  return <div className="space-y-1"><label className="text-xs font-medium text-muted-foreground">{label}</label><Select value={value || '__all__'} onValueChange={(next) => onChange(next === '__all__' ? '' : next)}><SelectTrigger><SelectValue placeholder={`All ${label.toLowerCase()}`} /></SelectTrigger><SelectContent><SelectItem value="__all__">All {label.toLowerCase()}</SelectItem>{options.map((option) => { const [key, title] = Array.isArray(option) ? option : [option, option]; return key ? <SelectItem key={key} value={key}>{title}</SelectItem> : null })}</SelectContent></Select></div>
}

function LoadingState() {
  return <div aria-live="polite" className="space-y-3"><p className="text-sm text-muted-foreground">Loading tracking data...</p><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-lg border bg-muted/40" />)}</div></div>
}

function ErrorState({ error, retry }: { error: unknown; retry: () => void }) {
  return <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-center"><p role="alert" className="text-sm text-destructive">{statusMessage(error)}</p><Button variant="outline" onClick={retry}>Retry</Button></CardContent></Card>
}

function EmptyState() {
  return <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No tracking records found for the selected filters.</p>
}

function MetricCard({ title, value, icon: Icon = Activity }: { title: string; value: unknown; icon?: typeof Activity }) {
  const metric = getObject(value)
  const current = Object.keys(metric).length ? first(metric, ['current', 'value', 'count', 'total', 'name', 'label', 'duration']) : value
  const trend = first(metric, ['trend', 'trendPercentage', 'changePercentage', 'changePercent'])
  const previous = first(metric, ['previousPeriod', 'previous', 'previousValue'])
  return <Card><CardContent className="flex items-start justify-between p-4"><div><p className="text-sm text-muted-foreground">{title}</p><p className="mt-2 text-2xl font-semibold">{display(current)}</p>{trend !== undefined && <p className="mt-1 text-xs text-muted-foreground">Trend: {display(trend)}</p>}{previous !== undefined && <p className="text-xs text-muted-foreground">Previous period: {display(previous)}</p>}</div><span className="rounded-md bg-primary/10 p-2 text-primary"><Icon className="h-5 w-5" /></span></CardContent></Card>
}

function series(data: Row, ...keys: string[]) {
  const value = first(data, keys)
  return Array.isArray(value) ? value as Row[] : []
}

function Overview({ data }: { data: Row }) {
  const counts = getObject(data.counts ?? data.totals ?? data.metrics)
  const online = getObject(data.online ?? data.onlineUsers)
  const usage = getObject(data.usage ?? data.summary)
  const charts = getObject(data.charts)
  const cards: Array<[string, unknown, typeof Activity]> = [
    ['Total Users', first(counts, ['totalUsers', 'users']) ?? data.totalUsers ?? 0, Users],
    ['Active Users', first(counts, ['activeUsers']) ?? data.activeUsers ?? data.activeUsersCount ?? 0, Users],
    ['Online Users', first(online, ['total', 'users', 'onlineUsers']) ?? data.onlineUsers ?? data.onlineUsersCount ?? 0, Users],
    ['Total Sessions', first(counts, ['totalSessions', 'sessions']) ?? data.totalSessions ?? data.sessions ?? 0, Activity],
    ['Active Sessions', first(counts, ['activeSessions']) ?? data.activeSessions ?? 0, Activity],
    ['Completed Sessions', first(counts, ['completedSessions']) ?? data.completedSessions ?? 0, Activity],
    ['Total Activities', first(counts, ['totalActivities', 'activities']) ?? data.totalActivities ?? data.activities ?? 0, Activity],
    ['Average Session Duration', formatDuration(data.averageSessionSeconds ?? data.averageSessionDurationSeconds ?? data.averageSession ?? 0), Clock3],
    ['Vendor Activity', first(usage, ['vendorActivity']) ?? data.totalVendorActivity ?? data.vendorActivity ?? 0, Activity],
    ['Staff Activity', first(usage, ['staffActivity']) ?? data.totalStaffActivity ?? data.staffActivity ?? 0, Activity],
    ['Customer Activity', first(usage, ['customerActivity']) ?? data.totalCustomerActivity ?? data.customerActivity ?? 0, Activity],
    ['Most Used Menu', data.mostUsedCrmMenuKpi ?? data.mostUsedCrmMenu ?? data.mostUsedMenu, Eye],
    ['Most Used Customer Screen', data.mostUsedCustomerAppScreenKpi ?? data.mostUsedCustomerScreen ?? data.mostUsedScreen, Eye],
    ['Top Device', data.topDevice, Activity],
    ['Top Browser', data.topBrowser, Activity],
  ]
  const activeUsers = getObject(data.activeUsers)
  const vendorRows = series(data, 'onlineVendors', 'activeUsers.vendors').length ? series(data, 'onlineVendors', 'activeUsers.vendors') : Array.isArray(activeUsers.vendors) ? activeUsers.vendors as Row[] : []
  const staffRows = series(data, 'onlineStaff', 'activeUsers.staff').length ? series(data, 'onlineStaff', 'activeUsers.staff') : Array.isArray(activeUsers.staff) ? activeUsers.staff as Row[] : []
  const customerRows = series(data, 'onlineCustomers', 'activeUsers.customers').length ? series(data, 'onlineCustomers', 'activeUsers.customers') : Array.isArray(activeUsers.customers) ? activeUsers.customers as Row[] : []
  const vendorLogins = data.vendorsLoggedInToday ?? data.vendorLoginsToday ?? first(getObject(data.loginCounts), ['vendors', 'vendor'])
  const staffLogins = data.staffLoggedInToday ?? data.staffLoginsToday ?? first(getObject(data.loginCounts), ['staff'])
  const customerLogins = data.customersLoggedInToday ?? data.customerLoginsToday ?? first(getObject(data.loginCounts), ['customers', 'customer'])

  return <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([title, value, icon]) => <MetricCard key={title} title={title} value={value} icon={icon} />)}</div>
    <div className="grid gap-4 xl:grid-cols-2">
      <ChartCard title="Daily Active Users" data={series(charts, 'dailyActiveUsers')} loading={false} />
      <ChartCard title="Login Trend" data={series(charts, 'loginTrend')} loading={false} />
      <ChartCard title="Role Activity" data={series(charts, 'userTypeActivity')} loading={false} />
      <ChartCard title="Device Breakdown" data={series(charts, 'deviceBreakdown')} loading={false} />
      <ChartCard title="CRM Menu Usage" data={series(charts, 'menuUsage')} loading={false} />
      <ChartCard title="Customer App Screen Usage" data={series(charts, 'customerAppScreens')} loading={false} />
    </div>
    <div className="grid gap-4 xl:grid-cols-3"><ActiveUserTable title="Online Vendors" rows={vendorRows} /><ActiveUserTable title="Online Staff" rows={staffRows} /><ActiveUserTable title="Online Customers" rows={customerRows} /></div>
    <div className="grid gap-3 sm:grid-cols-3">{[['Vendor Logins Today', vendorLogins], ['Staff Logins Today', staffLogins], ['Customer Logins Today', customerLogins]].map(([title, value]) => <MetricCard key={String(title)} title={String(title)} value={value} icon={Activity} />)}</div>
  </>
}

function ChartCard({ title, data, loading }: { title: string; data: Row[]; loading: boolean }) {
  const points = data.map((point) => ({
    point,
    label: first(point, ['date', 'period', 'label', 'name', 'menu', 'screen', 'device', 'role']),
    value: first(point, ['value', 'count', 'successfulLogins', 'activityCount', 'views', 'users', 'activeUsers', 'totalUsers', 'seconds', 'visits', 'activeTimeMinutes', 'minutes']),
  }))
  const values = points.map(({ value }) => {
    const valueNumber = Number.parseFloat(String(value ?? 0))
    return Number.isFinite(valueNumber) ? valueNumber : 0
  })
  const maximum = Math.max(...values, 1)
  return <Card><CardHeader>{title && <CardTitle className="text-base">{title}</CardTitle>}</CardHeader><CardContent>{loading ? <div className="h-40 animate-pulse rounded bg-muted/50" /> : points.length ? <div className="flex h-40 items-end gap-2 overflow-x-auto border-b px-2 pt-4">{points.map(({ point, label, value }, index) => <div key={String(first(point, ['date', 'period', 'label', 'name', 'menu', 'screen', 'device', 'role']) ?? index)} className="flex min-w-8 flex-1 flex-col items-center justify-end gap-1"><span className="text-[10px] text-muted-foreground">{display(value)}</span><div className="w-full rounded-t bg-primary/80" style={{ height: `${Math.max(4, values[index] / maximum * 100)}px` }} /><span className="w-full truncate text-center text-[10px] text-muted-foreground">{display(label)}</span></div>)}</div> : <EmptyState />}</CardContent></Card>
}

function ActiveUserTable({ title, rows }: { title: string; rows: Row[] }) {
  const isCustomer = title.includes('Customers')
  const columns: Column[] = isCustomer
    ? [col('Customer', 'customerName', 'userName', 'user.name', 'name'), col('Login Time', 'loginAt', 'loginTime'), col('Last Activity', 'lastActivityAt', 'lastActivity'), durationCol('Active Time', 'activeTime', 'activeSeconds'), col('IP', 'ipAddress', 'ip'), col('Approximate Location', 'approximateLocation', 'location.city', 'location', 'city'), col('Device', 'deviceName', 'device.name', 'device'), col('App Version', 'appVersion'), statusCol('Status', 'status', 'onlineStatus')]
    : [col('User', 'userName', 'user.name', 'name', 'vendorName', 'staffName'), col('Type', 'actorType', 'type'), col('Vendor', 'vendorName', 'vendor.name'), col('Salon', 'salonName', 'salon.name'), col('Branch', 'branchName', 'branch.name'), col('Login Time', 'loginAt', 'loginTime'), col('Last Activity', 'lastActivityAt', 'lastActivity'), durationCol('Active Time', 'activeTime', 'activeSeconds'), col('IP', 'ipAddress', 'ip'), col('Approximate Location', 'approximateLocation', 'location.city', 'location', 'city'), col('Device', 'deviceName', 'device.name', 'device'), statusCol('Status', 'status', 'onlineStatus')]
  return <Card><CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader><CardContent>{rows.length ? <Table><TableHeader><TableRow>{columns.map(({ label }) => <TableHead key={label} className="whitespace-nowrap">{label}</TableHead>)}</TableRow></TableHeader><TableBody>{rows.map((row, index) => <TableRow key={String(row.userId ?? row.id ?? index)}>{columns.map((column) => <TableCell key={column.label} className="whitespace-nowrap">{column.format === 'status' ? <Badge variant={isActiveStatus(first(row, column.fields)) ? 'default' : 'secondary'}>{renderCell(row, column)}</Badge> : renderCell(row, column)}</TableCell>)}</TableRow>)}</TableBody></Table> : <EmptyState />}</CardContent></Card>
}

function AnalyticsDashboard({ data, loginData, menuData, screenData, activePeriod, setActivePeriod, loading }: { data: Row; loginData: Row[]; menuData: Row[]; screenData: Row[]; activePeriod: string; setActivePeriod: (period: string) => void; loading: boolean }) {
  const totals = getObject(data.totals ?? data.summary)
  const summaryCards = [
    ['Total Users', data.totalUsers ?? totals.totalUsers],
    ['Active Users', data.activeUsers ?? totals.activeUsers],
    ['New Users', data.newUsers ?? totals.newUsers ?? totals.newActiveUsers],
    ['Sessions', data.sessions ?? totals.sessions ?? totals.totalSessions],
    ['Average Session', formatDuration(data.averageSession ?? totals.averageSession)],
    ['Activities', data.activities ?? totals.activities ?? totals.totalActivities],
    ['Menu Views', data.menuViews ?? totals.menuViews ?? totals.totalMenuViews],
    ['App Screen Views', data.appScreenViews ?? totals.appScreenViews ?? totals.totalAppScreenViews],
  ]
  const sessions = getObject(data.sessionAnalytics ?? data.sessionsSummary)
  const roles = series(data, 'roleAnalytics', 'roles')
  const menuRows = menuData.length ? menuData : series(data, 'menuAnalytics', 'menuUsage')
  const screens = screenData.length ? screenData : series(data, 'customerAppAnalytics', 'screenAnalytics', 'customerAppUsage')
  const devices = series(data, 'deviceAnalytics', 'devices')
  const browsers = series(data, 'browserAnalytics', 'browsers')
  const systems = series(data, 'operatingSystemAnalytics', 'osAnalytics', 'operatingSystems')
  const locations = series(data, 'locationAnalytics', 'locations')
  const userAnalytics = getObject(data.userAnalytics)
  const userActivity: Row[] = ([
    ['DAU', userAnalytics.dau],
    ['WAU', userAnalytics.wau],
    ['MAU', userAnalytics.mau],
  ] as Array<[string, unknown]>).flatMap(([period, count]) =>
    typeof count === 'number' && Number.isFinite(count) ? [{ period, count }] : [],
  )
  const metrics = [
    ['Login Count', sessions.loginCount], ['Logout Count', sessions.logoutCount],
    ['Average Duration', formatDuration(sessions.averageSessionSeconds ?? sessions.averageDuration)], ['Short Sessions', sessions.shortSessions],
    ['Medium Sessions', sessions.mediumSessions], ['Long Sessions', sessions.longSessions],
    ['Active Sessions', sessions.activeSessions],
  ]
  return <div className="space-y-5">
    <section className="space-y-3"><h2 className="text-lg font-semibold">Summary</h2><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{summaryCards.map(([title, value]) => <MetricCard key={String(title)} title={String(title)} value={value} />)}</div></section>
    <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">User Analytics — DAU / WAU / MAU</h2><FilterSelect label="Period" value={activePeriod} onChange={setActivePeriod} options={['daily', 'weekly', 'monthly']} /></div><ChartCard title="" data={userActivity} loading={loading} /></section>
    <section className="space-y-3"><h2 className="text-lg font-semibold">Session Analytics</h2><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{metrics.map(([title, value]) => <MetricCard key={String(title)} title={String(title)} value={value} />)}</div><ChartCard title="Login Trend" data={loginData} loading={loading} /><ChartCard title="Active Time by Period" data={series(data, 'activeTime')} loading={loading} /></section>
    <AnalyticsTable title="Role Analytics" rows={roles} columns={[col('Role', 'roleName', 'role.name', 'role'), col('Users', 'users', 'userCount'), col('Sessions', 'sessions', 'sessionCount'), col('Activities', 'activities', 'activityCount'), durationCol('Avg Session', 'averageSessionDuration', 'averageSession', 'averageDuration')]} />
    <AnalyticsTable title="Menu Analytics" rows={menuRows} columns={[col('Menu', 'menuName', 'menu.name', 'menu', 'name'), col('Views', 'views', 'totalViews', 'visitCount'), col('Unique Users', 'uniqueUsers'), durationCol('Avg Duration', 'averageDuration', 'averageDurationSeconds'), percentCol('Percentage', 'percentage', 'percentOfTotal'), col('Trend', 'trend', 'trendDirection')]} />
    <AnalyticsTable title="Customer App Analytics" rows={screens} columns={[col('Screen', 'screenName', 'screen.name', 'screen', 'name'), col('Views', 'views', 'screenViews', 'viewCount', 'visitCount'), col('Unique Customers', 'uniqueCustomers', 'uniqueUsers'), durationCol('Avg Duration', 'averageDuration', 'averageDurationSeconds'), percentCol('Percentage', 'percentage', 'percentOfTotal'), col('Trend', 'trend', 'trendDirection')]} />
    <AnalyticsTable title="Device Analytics" rows={devices} columns={[col('Device', 'deviceName', 'device.name', 'device'), col('Users', 'users', 'userCount'), col('Sessions', 'sessions', 'sessionCount'), col('Activities', 'activities', 'activityCount'), percentCol('Percentage', 'percentage', 'percentOfTotal')]} />
    <AnalyticsTable title="Browser Analytics" rows={browsers} columns={[col('Browser', 'browserName', 'browser.name', 'browser', 'name'), col('Users', 'users', 'userCount'), col('Sessions', 'sessions', 'sessionCount'), percentCol('Percentage', 'percentage', 'percentOfTotal')]} />
    <AnalyticsTable title="Operating System" rows={systems} columns={[col('OS', 'operatingSystem', 'os.name', 'os', 'name'), col('Users', 'users', 'userCount'), col('Sessions', 'sessions', 'sessionCount'), percentCol('Percentage', 'percentage', 'percentOfTotal')]} />
    <AnalyticsTable title="Location" rows={locations} columns={[col('Country', 'country', 'location.country'), col('State', 'state', 'location.state'), col('City', 'city', 'location.city'), col('Users', 'users', 'userCount'), col('Sessions', 'sessions', 'sessionCount'), col('Activities', 'activities', 'activityCount')]} />
    <div className="grid gap-4 xl:grid-cols-2"><ChartCard title="CRM Menu Usage" data={menuRows} loading={loading} /><ChartCard title="Customer App Screen Usage" data={screens} loading={loading} /></div>
  </div>
}

function AnalyticsTable({ title, rows, columns }: { title: string; rows: Row[]; columns: Column[] }) {
  return <Card><CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader><CardContent>{rows.length ? <Table><TableHeader><TableRow>{columns.map(({ label }) => <TableHead key={label} className="whitespace-nowrap">{label}</TableHead>)}</TableRow></TableHeader><TableBody>{rows.map((row, index) => <TableRow key={String(row.id ?? row.name ?? index)}>{columns.map((column) => <TableCell key={column.label} className="whitespace-nowrap">{renderCell(row, column)}</TableCell>)}</TableRow>)}</TableBody></Table> : <EmptyState />}</CardContent></Card>
}

function LocationDeviceSummary({ data, totalDevices, loading }: { data: Row; totalDevices: number; loading: boolean }) {
  const summary = getObject(data.summary ?? data.metrics)
  const devices = series(data, 'deviceAnalytics')
  const browsers = series(data, 'browserAnalytics')
  const systems = series(data, 'osAnalytics', 'operatingSystemAnalytics')
  const locations = series(data, 'locationAnalytics')
  const deviceCount = (pattern: RegExp) => {
    const matches = devices.filter((row) => pattern.test(String(first(row, ['device', 'deviceName']) ?? '')))
    return matches.length ? matches.reduce((sum, row) => sum + Number(first(row, ['users', 'count']) ?? 0), 0) : devices.length ? 0 : undefined
  }
  const topBrowser = browsers[0] ? first(browsers[0], ['browser', 'name']) : undefined
  const topOs = systems[0] ? first(systems[0], ['os', 'operatingSystem', 'name']) : undefined
  const topCity = locations[0] ? first(locations[0], ['city']) : undefined
  const cards = [
    ['Total Devices', summary.totalDevices ?? totalDevices],
    ['Desktop', summary.desktop ?? deviceCount(/desktop/i)],
    ['Android', summary.android ?? deviceCount(/android/i)],
    ['iPhone', summary.iPhone ?? summary.iphone ?? deviceCount(/iphone|ios/i)],
    ['Tablet', summary.tablet ?? deviceCount(/tablet|ipad/i)],
    ['Top Browser', summary.topBrowser ?? topBrowser],
    ['Top OS', summary.topOS ?? summary.topOs ?? topOs],
    ['Top City', summary.topCity ?? topCity],
  ]
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([title, value]) => <MetricCard key={String(title)} title={String(title)} value={value} />)}</div>
    <div className="grid gap-4 xl:grid-cols-2">
      <ChartCard title="Device Distribution" data={series(data, 'deviceDistribution', 'deviceAnalytics')} loading={loading} />
      <ChartCard title="Browser Distribution" data={series(data, 'browserDistribution', 'browserAnalytics')} loading={loading} />
      <ChartCard title="OS Distribution" data={series(data, 'osDistribution', 'operatingSystemDistribution', 'osAnalytics')} loading={loading} />
      <ChartCard title="Location Distribution" data={series(data, 'locationDistribution', 'locationAnalytics')} loading={loading} />
    </div>
  </div>
}

function DetailView({ actorType, payload, rows, activeTab, setActiveTab, page, setPage, limit, setLimit, total, totalPages, isFetching }: { actorType: string; payload: Row; rows: Row[]; activeTab: string; setActiveTab: (tab: string) => void; page: number; setPage: (page: number) => void; limit: number; setLimit: (limit: number) => void; total: number; totalPages: number; isFetching: boolean }) {
  const user = getObject(payload.user ?? payload.profile)
  const metrics = getObject(payload.metrics ?? payload.summary)
  const vendor = getObject(user.vendor)
  const salon = getObject(user.salon)
  const branch = getObject(user.branch)
  const tabs = ['overview', 'sessions', 'menu-usage', 'activity', 'login-history', 'location-history', 'device-history']
  const shownRows = rows.length ? rows : Array.isArray(payload[activeTab]) ? payload[activeTab] as Row[] : []
  const selectedColumns = tableColumns[activeTab === 'sessions' || activeTab === 'login-history' ? 'sessions' : activeTab === 'activity' ? 'activity' : activeTab === 'menu-usage' ? 'menu-usage' : activeTab === 'location-history' || activeTab === 'device-history' ? 'location-device' : 'sessions']
  return <div className="space-y-4"><Card><CardContent className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4"><div><p className="text-xl font-semibold">{display(first(user, ['name', 'fullName']) ?? `${display(user.firstName)} ${display(user.lastName)}`)}</p><p className="text-sm text-muted-foreground">{actorType.toUpperCase()} · {display(user.roleName ?? user.role)}</p></div><p className="text-sm">Vendor: {display(user.vendorName ?? vendor.name)}</p><p className="text-sm">Salon / Branch: {display(user.salonName ?? salon.name)} / {display(user.branchName ?? branch.name)}</p><p className="text-sm">Online: {display(user.onlineStatus ?? user.online)} · Last activity: {display(user.lastActivityAt ?? user.lastActivity)}</p></CardContent></Card><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[['Sessions', metrics.sessions], ['Active Time', metrics.activeTime], ['Average Session', metrics.averageSession], ['Menu/Screen Visits', metrics.visits ?? metrics.menuVisits ?? metrics.screenViews], ['Actions', metrics.actions]].map(([title, value]) => <MetricCard key={String(title)} title={String(title)} value={value} />)}</div><div className="flex flex-wrap gap-2">{tabs.map((tab) => <Button key={tab} variant={activeTab === tab ? 'default' : 'outline'} size="sm" onClick={() => { setActiveTab(tab); setPage(1) }}>{tab.replaceAll('-', ' ')}</Button>)}</div><Card><CardHeader><CardTitle className="text-base">{activeTab.replaceAll('-', ' ')}</CardTitle></CardHeader><CardContent>{activeTab === 'overview' ? <div className="grid gap-3 sm:grid-cols-2">{Object.entries(user).filter(([key]) => !/(id$|token|secret|password|otp)/i.test(key) && !(actorType.toLowerCase() === 'customer' && /email|phone/i.test(key))).map(([key, value]) => <p key={key} className="text-sm"><span className="font-medium">{key.replaceAll(/([A-Z])/g, ' $1')}: </span>{display(value)}</p>)}</div> : shownRows.length ? <><div className="mb-3 flex justify-end"><Select value={String(limit)} onValueChange={(value) => { setLimit(Number(value)); setPage(1) }}><SelectTrigger className="w-28"><SelectValue /></SelectTrigger><SelectContent>{[10, 25, 50, 100].map((value) => <SelectItem key={value} value={String(value)}>{value} / page</SelectItem>)}</SelectContent></Select></div><Table><TableHeader><TableRow>{selectedColumns.map(({ label }) => <TableHead key={label} className="whitespace-nowrap">{label}</TableHead>)}</TableRow></TableHeader><TableBody>{shownRows.map((row, index) => <TableRow key={String(row.id ?? index)}>{selectedColumns.map((column) => <TableCell key={column.label} className="whitespace-nowrap">{renderCell(row, column)}</TableCell>)}</TableRow>)}</TableBody></Table><div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-muted-foreground">{total} records</p><PaginationControls page={page} pages={totalPages} setPage={setPage} isFetching={isFetching} /></div></> : <EmptyState />}</CardContent></Card></div>
}
