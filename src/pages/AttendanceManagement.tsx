import { useEffect, useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { staffService } from '@/services/staff.service'
import { adminService } from '@/services/admin.service'
import { useAuthStore } from '@/store/useAuthStore'
import { useLanguage } from '@/i18n/useLanguage'
import { userService } from '@/services/user.service'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import {
  Calendar as CalendarIcon,
  List,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Clock,
  XCircle,
  Loader2,
  X,
} from 'lucide-react'
import {
  format,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  isToday,
  startOfToday,
  parseISO
} from 'date-fns'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from '@/lib/utils'
import SearchableSelect, { type SearchableOptionPage } from '@/components/filters/SearchableSelect'
import { normalizeFilters } from '@/lib/filter-utils'
import type { AttendanceFilters } from '@/services/staff.service'
import { useBranchAccess } from '@/components/PermissionGuard'

const STATUS_COLORS = {
  PRESENT: 'bg-green-500/10 text-green-500 border-green-500/20',
  HALF_DAY: 'bg-orange-500/10 text-orange-500 border-orange-500/20',
  ABSENT: 'bg-red-500/10 text-red-500 border-red-500/20',
}

const STATUS_ICONS = {
  PRESENT: <CheckCircle2 className="h-3 w-3" />,
  HALF_DAY: <Clock className="h-3 w-3" />,
  ABSENT: <XCircle className="h-3 w-3" />,
}

type AttendanceFilterKey = 'vendorId' | 'salonId' | 'branchId' | 'staffId' | 'status' | 'search' | 'dateMode' | 'date' | 'month' | 'startDate' | 'endDate'
type AttendanceDraft = Record<AttendanceFilterKey, string>
type FilterLabels = Partial<Record<AttendanceFilterKey, string>>

const optionPage = (raw: unknown, keys: string[], page: number, limit = 20, include: (record: Record<string, unknown>) => boolean = () => true): SearchableOptionPage => {
  const root = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const nested = root.data && typeof root.data === 'object' && !Array.isArray(root.data) ? root.data as Record<string, unknown> : root
  const source = Array.isArray(raw) ? raw : [nested, root]
  const collection = Array.isArray(raw)
    ? raw
    : source.flatMap((record) => keys.map((key) => record[key])).find(Array.isArray) || []
  const items = collection.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')).filter(include).map((item) => {
    const fullName = `${item.firstName ?? ''} ${item.lastName ?? ''}`.trim()
    return { id: String(item.id ?? item.value ?? ''), name: String(item.name ?? item.label ?? (fullName || item.email || '')) }
  }).filter((item) => item.id && item.name)
  const pagination = (nested.pagination || nested.meta || root.pagination || root.meta || {}) as Record<string, unknown>
  const currentPage = Number(pagination.page ?? pagination.currentPage ?? page)
  const totalPages = Number(pagination.totalPages ?? pagination.total_pages ?? pagination.pages ?? 0)
  const explicitNext = pagination.hasNextPage ?? pagination.has_next_page ?? pagination.hasNext
  const hasMore = explicitNext === undefined ? (totalPages ? currentPage < totalPages : items.length >= limit) : Boolean(explicitNext)
  return { items, hasMore, nextPage: hasMore ? currentPage + 1 : undefined }
}

const localOptionPage = (items: Array<{ id: string; name: string }>, search: string, page: number, limit = 20): SearchableOptionPage => {
  const term = search.trim().toLowerCase()
  const filtered = term ? items.filter((item) => `${item.name} ${item.id}`.toLowerCase().includes(term)) : items
  const start = (page - 1) * limit
  return { items: filtered.slice(start, start + limit), hasMore: start + limit < filtered.length, nextPage: start + limit < filtered.length ? page + 1 : undefined }
}

const defaultAttendanceDraft = (month: string): AttendanceDraft => ({
  vendorId: '', salonId: '', branchId: '', staffId: '', status: '', search: '',
  dateMode: 'month', date: '', month, startDate: '', endDate: '',
})

export default function AttendanceManagement() {
  const { t } = useLanguage()
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const isAdmin = user?.roles.includes('ADMIN') || user?.roles.includes('SUPER_ADMIN')
  const isVendor = user?.roles.includes('VENDOR')
  const [view, setView] = useState<'calendar' | 'list'>('calendar')
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [selectedDay, setSelectedDay] = useState(startOfToday())
  const [page, setPage] = useState(1)
  const [draftFilters, setDraftFilters] = useState<AttendanceDraft>(() => defaultAttendanceDraft(format(new Date(), 'yyyy-MM')))
  const [appliedFilters, setAppliedFilters] = useState<AttendanceDraft>(() => defaultAttendanceDraft(format(new Date(), 'yyyy-MM')))
  const [draftLabels, setDraftLabels] = useState<FilterLabels>({})
  const [appliedLabels, setAppliedLabels] = useState<FilterLabels>({})
  useEffect(() => {
    if (hasBranchAccess) return
    setDraftFilters((current) => current.branchId ? { ...current, branchId: '' } : current)
    setAppliedFilters((current) => current.branchId ? { ...current, branchId: '' } : current)
    setDraftLabels((current) => current.branchId ? { ...current, branchId: '' } : current)
    setAppliedLabels((current) => current.branchId ? { ...current, branchId: '' } : current)
  }, [hasBranchAccess])

  const { data: mySalons = [], isLoading: mySalonsLoading, isError: mySalonsError } = useQuery({
    queryKey: ['attendance-my-salons', user?.id],
    queryFn: userService.getAllMySalons,
    enabled: Boolean(isVendor),
    retry: false,
    staleTime: 60_000,
  })

  const appliedDateParams = useMemo(() => {
    if (appliedFilters.dateMode === 'day') return { date: appliedFilters.date || format(selectedDay, 'yyyy-MM-dd') }
    if (appliedFilters.dateMode === 'custom') return { startDate: appliedFilters.startDate, endDate: appliedFilters.endDate }
    return { month: appliedFilters.month || format(currentMonth, 'yyyy-MM') }
  }, [appliedFilters, currentMonth, selectedDay])

  const attendanceParams = useMemo(() => normalizeFilters({
    vendorId: appliedFilters.vendorId,
    salonId: appliedFilters.salonId || (!isAdmin && !isVendor ? user?.salonId : undefined),
    ...(hasBranchAccess && appliedFilters.branchId ? { branchId: appliedFilters.branchId } : {}),
    staffId: appliedFilters.staffId,
    status: appliedFilters.status,
    search: appliedFilters.search,
    ...appliedDateParams,
    page,
    limit: 20,
  }) as AttendanceFilters, [appliedDateParams, appliedFilters, hasBranchAccess, isAdmin, isVendor, page, user?.salonId])

  const staffScopeId = (hasBranchAccess && appliedFilters.branchId) || appliedFilters.salonId || (!isAdmin && !isVendor ? user?.salonId : undefined)
  const { data: staffList = [] } = useQuery({
    queryKey: ['staff-for-attendance', appliedFilters.vendorId, staffScopeId, appliedFilters.branchId, appliedFilters.staffId, appliedFilters.search],
    queryFn: ({ signal }) => staffService.getAllStaff(staffScopeId, {
      vendorId: appliedFilters.vendorId,
      ...(hasBranchAccess && appliedFilters.branchId ? { branchId: appliedFilters.branchId } : {}),
      staffId: appliedFilters.staffId,
      search: appliedFilters.search,
    }, signal),
    enabled: Boolean(isAdmin || isVendor || user?.salonId),
    retry: false,
  })

  const { data: attendances = [], isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['attendance', attendanceParams],
    queryFn: ({ signal }) => staffService.getSalonAttendance(attendanceParams, undefined, undefined, signal),
    enabled: Boolean(isAdmin || isVendor || user?.salonId),
    placeholderData: (previous) => previous,
    retry: false,
  })

  const vendorLocalOptions = user?.id ? [{ id: user.id, name: `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'My Vendor' }] : []
  const mySalonOptions: Array<{ id: string; name: string; parentId: string }> = (mySalons as Array<{ id: string; name?: string; parentId?: string | null }>).map((salon) => ({ id: String(salon.id), name: String(salon.name || 'Salon'), parentId: salon.parentId ? String(salon.parentId) : '' }))

  const loadVendors = async (search: string, requestedPage: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    if (isVendor) return localOptionPage(vendorLocalOptions, search, requestedPage)
    const response = await adminService.searchVendors({ search, page: requestedPage, limit: 20 }, signal)
    return optionPage(response, ['vendors', 'items', 'results', 'rows', 'data'], requestedPage)
  }

  const loadSalons = async (search: string, requestedPage: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    if (isVendor) {
      const heads = mySalonOptions.filter((salon) => !salon.parentId)
      return localOptionPage(heads, search, requestedPage)
    }
    const response = await adminService.getAllSalons({
      search,
      page: requestedPage,
      limit: 20,
      filter: 'only_head_offices',
      vendorId: draftFilters.vendorId || undefined,
    }, signal)
    return optionPage(response, ['salons', 'items', 'results', 'rows', 'data'], requestedPage)
  }

  const loadBranches = async (search: string, requestedPage: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    if (isVendor) {
      const branches = mySalonOptions.filter((salon) => salon.parentId && (!draftFilters.salonId || salon.parentId === draftFilters.salonId))
      return localOptionPage(branches, search, requestedPage)
    }
    const response = await adminService.getAllSalons({
      search,
      page: requestedPage,
      limit: 20,
      filter: 'only_branches',
      parentId: draftFilters.salonId || undefined,
      vendorId: draftFilters.vendorId || undefined,
    }, signal)
    return optionPage(response, ['salons', 'branches', 'items', 'results', 'rows', 'data'], requestedPage)
  }

  const loadStaff = async (search: string, requestedPage: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    const result = await staffService.getStaffPage(draftFilters.salonId || undefined, {
      ...(hasBranchAccess && draftFilters.branchId ? { branchId: draftFilters.branchId } : {}),
      vendorId: draftFilters.vendorId || undefined,
      search,
      page: requestedPage,
      limit: 20,
    }, signal)
    return {
      items: result.items.map((staff) => ({ id: String(staff.id), name: `${staff.user.firstName} ${staff.user.lastName || ''}`.trim() || 'Staff' })),
      hasMore: result.pagination.hasNextPage,
      nextPage: result.pagination.hasNextPage ? result.pagination.page + 1 : undefined,
    }
  }

  const updateDraftFilter = (key: AttendanceFilterKey, value: string, label = '') => {
    setDraftFilters((current) => {
      const next = { ...current, [key]: value }
      const descendants: Partial<Record<AttendanceFilterKey, AttendanceFilterKey[]>> = {
        vendorId: ['salonId', 'branchId', 'staffId'],
        salonId: ['branchId', 'staffId'],
        branchId: ['staffId'],
      }
      for (const child of descendants[key] || []) next[child] = ''
      return next
    })
    setDraftLabels((current) => {
      const next = { ...current, [key]: label }
      const descendants: Partial<Record<AttendanceFilterKey, AttendanceFilterKey[]>> = {
        vendorId: ['salonId', 'branchId', 'staffId'],
        salonId: ['branchId', 'staffId'],
        branchId: ['staffId'],
      }
      for (const child of descendants[key] || []) next[child] = ''
      return next
    })
  }

  const applyFilters = () => {
    const next = normalizeFilters({
      ...draftFilters,
      month: draftFilters.dateMode === 'month' ? format(currentMonth, 'yyyy-MM') : '',
    }) as AttendanceDraft
    setDraftFilters(next)
    setAppliedFilters(next)
    setAppliedLabels({ ...draftLabels })
    setPage(1)
  }

  const clearFilters = () => {
    const defaults = defaultAttendanceDraft(format(currentMonth, 'yyyy-MM'))
    setDraftFilters(defaults)
    setAppliedFilters(defaults)
    setDraftLabels({})
    setAppliedLabels({})
    setPage(1)
  }

  const removeFilter = (key: AttendanceFilterKey) => {
    const next = { ...appliedFilters, [key]: '' }
    const nextLabels = { ...appliedLabels, [key]: '' }
    if (key === 'vendorId') {
      next.salonId = ''
      next.branchId = ''
      next.staffId = ''
      nextLabels.salonId = ''
      nextLabels.branchId = ''
      nextLabels.staffId = ''
    }
    if (key === 'salonId') {
      next.branchId = ''
      next.staffId = ''
      nextLabels.branchId = ''
      nextLabels.staffId = ''
    }
    if (key === 'branchId') {
      next.staffId = ''
      nextLabels.staffId = ''
    }
    setDraftFilters(next)
    setAppliedFilters(next)
    setDraftLabels(nextLabels)
    setAppliedLabels(nextLabels)
    setPage(1)
  }

  const activeKeys: AttendanceFilterKey[] = ['vendorId', 'salonId', ...(hasBranchAccess ? ['branchId' as const] : []), 'staffId', 'status', 'search'].filter((key) => Boolean(appliedFilters[key as AttendanceFilterKey])) as AttendanceFilterKey[]
  const dateChip = appliedFilters.dateMode === 'day'
    ? appliedFilters.date
    : appliedFilters.dateMode === 'custom'
      ? [appliedFilters.startDate, appliedFilters.endDate].filter(Boolean).join(' - ')
      : appliedFilters.month
  const hasNextAttendancePage = attendances.length >= Number(attendanceParams.limit || 20)

  const markMutation = useMutation({
    mutationFn: staffService.markAttendance,
    onSuccess: () => {
      toast.success(t('modules.attendance.updated'))
      queryClient.invalidateQueries({ queryKey: ['attendance'] })
    },
    onError: () => {
      toast.error(t('modules.attendance.update_error'))
    }
  })

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(currentMonth))
    const end = endOfWeek(endOfMonth(currentMonth))
    return eachDayOfInterval({ start, end })
  }, [currentMonth])

  const attendanceMap = useMemo(() => {
    const map: Record<string, Record<string, string>> = {}
    attendances.forEach(a => {
      const dateKey = format(parseISO(a.date), 'yyyy-MM-dd')
      if (!map[dateKey]) map[dateKey] = {}
      map[dateKey][a.staffId] = a.status
    })
    return map
  }, [attendances])

  const handleMark = (staffId: string, status: string) => {
    markMutation.mutate({
      staffId,
      date: format(selectedDay, 'yyyy-MM-dd'),
      status
    })
  }

  return (
    <div className="mx-auto max-w-7xl animate-in fade-in duration-500 space-y-6 p-4 pb-20 sm:p-6 lg:space-y-8 lg:p-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
            <CalendarIcon className="h-8 w-8 text-primary" />
            {t('modules.attendance.title')}
          </h1>
          <p className="text-muted-foreground mt-2">{t('modules.attendance.description')}</p>
        </div>

        <div className="flex items-center gap-3 bg-muted/30 p-1 rounded-lg border border-border">
          <Button
            variant={view === 'calendar' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setView('calendar')}
            className="rounded-md h-8 px-4"
          >
            <CalendarIcon className="h-4 w-4 mr-2" />{t('modules.attendance.calendar')}
          </Button>
          <Button
            variant={view === 'list' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setView('list')}
            className="rounded-md h-8 px-4"
          >
            <List className="h-4 w-4 mr-2" />{t('modules.attendance.list_view')}
          </Button>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-6 lg:flex-row lg:gap-8">
        {/* Main Content Area */}
        <div className="flex-1 space-y-6">
          <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
            {/* Header / Filter Bar */}
            <div className="space-y-4 border-b border-border bg-muted/20 p-4">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {(isAdmin || isVendor) && <SearchableSelect
                  label={t('modules.attendance.vendor_filter')}
                  value={draftFilters.vendorId}
                  valueLabel={draftLabels.vendorId}
                  options={vendorLocalOptions}
                  queryKey={['attendance-vendors', user?.id]}
                  loadOptions={isAdmin ? loadVendors : undefined}
                  onChange={(value, option) => updateDraftFilter('vendorId', value, option?.name || '')}
                  allLabel={t('modules.attendance.all_vendors')}
                  error={false}
                />}
                <SearchableSelect
                  label={t('modules.attendance.salon_filter')}
                  value={draftFilters.salonId}
                  valueLabel={draftLabels.salonId}
                  options={mySalonOptions.filter((salon) => !salon.parentId)}
                  queryKey={['attendance-salons', draftFilters.vendorId]}
                  loadOptions={isAdmin ? loadSalons : undefined}
                  onChange={(value, option) => updateDraftFilter('salonId', value, option?.name || '')}
                  loading={isVendor && mySalonsLoading}
                  error={isVendor && mySalonsError}
                  disabled={!isAdmin && !isVendor}
                  allLabel={t('modules.attendance.all_salons')}
                />
                {hasBranchAccess && <SearchableSelect
                  label={t('modules.attendance.branch_filter')}
                  value={draftFilters.branchId}
                  valueLabel={draftLabels.branchId}
                  options={mySalonOptions.filter((salon) => Boolean(salon.parentId))}
                  queryKey={['attendance-branches', draftFilters.vendorId, draftFilters.salonId]}
                  loadOptions={isAdmin ? loadBranches : undefined}
                  onChange={(value, option) => updateDraftFilter('branchId', value, option?.name || '')}
                  loading={isVendor && mySalonsLoading}
                  error={isVendor && mySalonsError}
                  disabled={!isAdmin && !isVendor}
                  allLabel={t('modules.attendance.all_branches')}
                />}
                <SearchableSelect
                  label={t('modules.attendance.staff_filter')}
                  value={draftFilters.staffId}
                  valueLabel={draftLabels.staffId}
                  queryKey={['attendance-staff', draftFilters.vendorId, draftFilters.salonId, draftFilters.branchId]}
                  loadOptions={loadStaff}
                  onChange={(value, option) => updateDraftFilter('staffId', value, option?.name || '')}
                  disabled={!draftFilters.branchId && !draftFilters.salonId}
                  allLabel={t('modules.attendance.all_staff')}
                />
                <label className="space-y-1 text-xs font-medium text-muted-foreground">
                  {t('modules.attendance.status')}
                  <Select value={draftFilters.status || 'all'} onValueChange={(value) => updateDraftFilter('status', value === 'all' ? '' : value, value === 'all' ? '' : value.replace('_', ' '))}>
                    <SelectTrigger className="h-9 bg-background"><SelectValue placeholder={t('modules.attendance.all_status')} /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t('modules.attendance.all_status')}</SelectItem>
                      <SelectItem value="PRESENT">{t('modules.attendance.present')}</SelectItem>
                      <SelectItem value="HALF_DAY">{t('modules.attendance.half_day')}</SelectItem>
                      <SelectItem value="ABSENT">{t('modules.attendance.absent')}</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                <label className="space-y-1 text-xs font-medium text-muted-foreground">
                  {t('modules.attendance.search')}
                  <Input value={draftFilters.search} onChange={(event) => updateDraftFilter('search', event.target.value, event.target.value)} placeholder={t('modules.attendance.search_staff')} className="h-9 bg-background" />
                </label>
                <label className="space-y-1 text-xs font-medium text-muted-foreground">
                  {t('modules.attendance.date_mode')}
                  <Select value={draftFilters.dateMode} onValueChange={(value) => setDraftFilters((current) => ({ ...current, dateMode: value, month: value === 'month' ? format(currentMonth, 'yyyy-MM') : current.month }))}>
                    <SelectTrigger className="h-9 bg-background"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="month">{t('modules.attendance.month_filter')}</SelectItem>
                      <SelectItem value="day">{t('modules.attendance.day')}</SelectItem>
                      <SelectItem value="custom">{t('modules.attendance.custom_range')}</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                {draftFilters.dateMode === 'day' && <label className="space-y-1 text-xs font-medium text-muted-foreground">{t('modules.attendance.date_filter')}<Input type="date" value={draftFilters.date} onChange={(event) => setDraftFilters((current) => ({ ...current, date: event.target.value }))} className="h-9 bg-background" /></label>}
                {draftFilters.dateMode === 'custom' && <div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><label className="space-y-1 text-xs font-medium text-muted-foreground">{t('modules.attendance.start_date')}<Input type="date" value={draftFilters.startDate} onChange={(event) => setDraftFilters((current) => ({ ...current, startDate: event.target.value }))} className="h-9 bg-background" /></label><label className="space-y-1 text-xs font-medium text-muted-foreground">{t('modules.attendance.end_date')}<Input type="date" value={draftFilters.endDate} onChange={(event) => setDraftFilters((current) => ({ ...current, endDate: event.target.value }))} className="h-9 bg-background" /></label></div>}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 bg-background border border-border rounded-lg p-1">
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Previous month" onClick={() => { const month = subMonths(currentMonth, 1); const monthValue = format(month, 'yyyy-MM'); setCurrentMonth(month); setDraftFilters((current) => ({ ...current, dateMode: 'month', month: monthValue, date: '', startDate: '', endDate: '' })); setAppliedFilters((current) => ({ ...current, dateMode: 'month', month: monthValue, date: '', startDate: '', endDate: '' })); setPage(1) }}><ChevronLeft className="h-4 w-4" /></Button>
                  <span className="text-sm font-semibold min-w-[120px] text-center">{format(currentMonth, 'MMMM yyyy')}</span>
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Next month" onClick={() => { const month = addMonths(currentMonth, 1); const monthValue = format(month, 'yyyy-MM'); setCurrentMonth(month); setDraftFilters((current) => ({ ...current, dateMode: 'month', month: monthValue, date: '', startDate: '', endDate: '' })); setAppliedFilters((current) => ({ ...current, dateMode: 'month', month: monthValue, date: '', startDate: '', endDate: '' })); setPage(1) }}><ChevronRight className="h-4 w-4" /></Button>
                </div>
                <div className="flex gap-2">
                  <Button type="button" onClick={applyFilters}>{t('modules.attendance.apply')}</Button>
                  <Button type="button" variant="outline" onClick={clearFilters}>{t('modules.attendance.clear')}</Button>
                </div>
              </div>
              {activeKeys.length > 0 || dateChip ? <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3"><span className="text-xs font-medium text-muted-foreground">{t('modules.attendance.active_filters')}</span>{activeKeys.map((key) => <Badge key={key} variant="secondary" className="gap-1">{(['vendorId', 'salonId', 'branchId', 'staffId'].includes(key) ? `${key.replace('Id', '')}: ${appliedLabels[key] || appliedFilters[key]}` : `${key === 'search' ? t('modules.attendance.search') : t('modules.attendance.status')}: ${appliedLabels[key] || appliedFilters[key]}`)}<button type="button" aria-label={t('modules.attendance.remove_filter', { name: key })} onClick={() => removeFilter(key)}><X className="h-3 w-3" /></button></Badge>)}{dateChip && <Badge variant="secondary" className="gap-1">{appliedFilters.dateMode === 'month' ? `${t('modules.attendance.month_filter')}: ${dateChip}` : `${t('modules.attendance.date_filter')}: ${dateChip}`}<button type="button" aria-label={t('modules.attendance.remove_filter', { name: t('modules.attendance.date_filter') })} onClick={() => { const defaults = defaultAttendanceDraft(format(currentMonth, 'yyyy-MM')); setDraftFilters((current) => ({ ...current, dateMode: 'month', date: '', startDate: '', endDate: '', month: defaults.month })); setAppliedFilters((current) => ({ ...current, dateMode: 'month', date: '', startDate: '', endDate: '', month: defaults.month })); setPage(1) }}><X className="h-3 w-3" /></button></Badge>}</div> : null}
              {isFetching && <p role="status" className="text-xs text-muted-foreground">{t('modules.attendance.loading')}</p>}
              {isError && <div className="flex items-center justify-between text-sm text-destructive"><span>{(error as { response?: { status?: number } })?.response?.status === 403 ? t('modules.attendance.permission_error') : t('modules.attendance.load_error')}</span><Button size="sm" variant="outline" onClick={() => void refetch()}>{t('modules.attendance.retry')}</Button></div>}
              {!isError && !isLoading && attendances.length === 0 && <p className="text-center text-sm text-muted-foreground">{t('modules.attendance.empty')}</p>}
              <div className="flex items-center justify-end gap-2">
                <Button type="button" size="sm" variant="outline" disabled={page <= 1 || isFetching} onClick={() => setPage((current) => Math.max(current - 1, 1))}>{t('modules.salon.previous')}</Button>
                <span className="text-xs text-muted-foreground">{t('modules.attendance.page', { page })}</span>
                <Button type="button" size="sm" variant="outline" disabled={!hasNextAttendancePage || isFetching} onClick={() => setPage((current) => current + 1)}>{t('modules.salon.next')}</Button>
              </div>
            </div>

            {view === 'calendar' ? (
              /* Calendar Grid */
              <div className="grid grid-cols-7 border-collapse">
                {(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const).map(day => (
                  <div key={day} className="py-2 text-center text-[10px] font-bold uppercase text-muted-foreground border-b border-r border-border bg-muted/5">
                    {t(`modules.attendance.${day}`)}
                  </div>
                ))}
                {days.map((day, idx) => {
                  const dateKey = format(day, 'yyyy-MM-dd')
                  const dayAttendances = attendanceMap[dateKey] || {}
                  const staffCount = staffList?.length || 0
                  const presentCount = Object.values(dayAttendances).filter(v => v === 'PRESENT').length
                  const isSelected = isSameDay(day, selectedDay)

                  return (
                    <div
                      key={idx}
                      onClick={() => isSameMonth(day, currentMonth) && setSelectedDay(day)}
                      className={cn(
                        "min-h-[100px] p-2 border-b border-r border-border transition-all cursor-pointer relative group",
                        !isSameMonth(day, currentMonth) && "bg-muted/10 opacity-30 pointer-events-none",
                        isSelected && "ring-2 ring-primary ring-inset bg-primary/5 z-10",
                        isSameMonth(day, currentMonth) && "hover:bg-muted/30"
                      )}
                    >
                      <span className={cn(
                        "text-sm font-medium",
                        isToday(day) ? "bg-primary text-primary-foreground h-6 w-6 flex items-center justify-center rounded-full" : "text-foreground"
                      )}>
                        {format(day, 'd')}
                      </span>

                      {isSameMonth(day, currentMonth) && staffCount > 0 && (
                        <div className="mt-2 space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-muted-foreground">{t('modules.attendance.present')}</span>
                            <span className="font-bold text-primary">{presentCount}/{staffCount}</span>
                          </div>
                          <div className="h-1 w-full bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary transition-all duration-500"
                              style={{ width: `${(presentCount / staffCount) * 100}%` }}
                            />
                          </div>
                          <div className="flex gap-1 flex-wrap pt-1">
                            {Object.entries(dayAttendances).slice(0, 4).map(([sid, status]) => (
                              <div key={sid} className={cn("w-1.5 h-1.5 rounded-full", status === 'PRESENT' ? 'bg-green-500' : status === 'HALF_DAY' ? 'bg-orange-500' : 'bg-red-500')} />
                            ))}
                            {Object.keys(dayAttendances).length > 4 && <span className="text-[8px] text-muted-foreground">+{Object.keys(dayAttendances).length - 4}</span>}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            ) : (
              /* List View - Grouped by Staff */
              <div className="divide-y divide-border">
                {staffList?.map(staff => {
                  const staffAtt = attendances.filter(a => a.staffId === staff.id)
                  const presentDays = staffAtt.filter(a => a.status === 'PRESENT').length
                  return (
                    <div key={staff.id} className="p-4 flex items-center justify-between hover:bg-muted/20 transition-colors">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold">
                          {staff.user.firstName[0]}
                        </div>
                        <div>
                          <p className="font-semibold">{staff.user.firstName} {staff.user.lastName}</p>
                          <p className="text-xs text-muted-foreground">{staff.role || 'Stylist'}</p>
                        </div>
                      </div>
                      <div className="flex gap-6 items-center">
                        <div className="text-center">
                          <p className="text-xs font-bold text-muted-foreground uppercase">{t('modules.attendance.present')}</p>
                          <p className="text-lg font-bold text-green-500">{presentDays}</p>
                        </div>
                        <div className="text-center">
                          <p className="text-xs font-bold text-muted-foreground uppercase">{t('modules.attendance.rate')}</p>
                          <p className="text-lg font-bold">{Math.round((presentDays / 30) * 100)}%</p>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => { setSelectedDay(startOfToday()); setView('calendar'); }}>
                          {t('modules.attendance.view_details')}
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Action Panel - Right Sidebar (only visible when a day is selected in calendar view) */}
        <div className="w-full lg:w-80 space-y-6">
          <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden lg:sticky lg:top-8">
            <div className="p-4 border-b border-border bg-primary/5 flex items-center gap-2 font-bold text-primary">
              <CheckCircle2 className="h-4 w-4" />
              Mark Attendance
            </div>
            <div className="p-4 space-y-6">
              <div className="space-y-1">
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Selected Date</p>
                <p className="text-lg font-bold text-foreground">{format(selectedDay, 'eeee, MMMM do')}</p>
              </div>

              <div className="space-y-4">
                {staffList?.map(staff => {
                  const dateKey = format(selectedDay, 'yyyy-MM-dd')
                  const currentStatus = attendanceMap[dateKey]?.[staff.id]
                  const isPending = markMutation.isPending && markMutation.variables?.staffId === staff.id

                  return (
                    <div key={staff.id} className="p-3 rounded-lg border border-border/50 bg-muted/10 space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-xs font-bold">
                          {staff.user.firstName[0]}
                        </div>
                        <p className="text-sm font-semibold truncate">{staff.user.firstName}</p>
                        {isPending && <Loader2 className="h-3 w-3 animate-spin ml-auto" />}
                      </div>

                      <div className="grid grid-cols-3 gap-1">
                        {(['PRESENT', 'HALF_DAY', 'ABSENT'] as const).map(status => (
                          <button
                            key={status}
                            disabled={isPending}
                            onClick={() => handleMark(staff.id, status)}
                            className={cn(
                              "py-1.5 px-1 rounded flex flex-col items-center justify-center gap-1 border transition-all",
                              currentStatus === status
                                ? cn("border-primary ring-1 ring-primary", STATUS_COLORS[status])
                                : "bg-background border-border text-muted-foreground hover:border-primary/50"
                            )}
                          >
                            <span className="text-[8px] font-bold uppercase">{status.replace('_', ' ')}</span>
                            {STATUS_ICONS[status]}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })}
                {!staffList?.length && (
                  <div className="py-8 text-center text-sm text-muted-foreground">
                    No staff available for this location.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
