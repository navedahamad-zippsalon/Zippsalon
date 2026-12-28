import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { staffService, type Staff } from '@/services/staff.service'
import { adminService } from '@/services/admin.service'
import { useAuthStore } from '@/store/useAuthStore'
import { userService } from '@/services/user.service'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import {
  Users,
  Plus,
  Mail,
  Phone,
  Edit,
  Building2,
  Filter,
  Loader2,
  Calendar,
  Grid2X2,
  List,
  Star,
  Trash2,
  Power,
} from 'lucide-react'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { useNavigate } from 'react-router-dom'
import { AdminFilterPanel } from '@/components/admin/AdminFilterPanel'
import SearchableSelect from '@/components/filters/SearchableSelect'
import type { StaffAdminFilters } from '@/types/admin-filters'
import { useSalonBranchFilter } from '@/hooks/useSalonBranchFilter'
import { useLanguage } from '@/i18n/useLanguage'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import StaffInvitations from '@/pages/StaffInvitations'
import StaffApplicationsManagement from '@/components/staff/StaffApplicationsManagement'
import { useSlotRealtime } from '@/hooks/useSlotRealtime'

type StaffViewMode = 'list' | 'card'

const initialStaffViewMode = (): StaffViewMode => {
  if (typeof window === 'undefined') return 'list'
  return window.localStorage.getItem('staff_view_mode') === 'card' ? 'card' : 'list'
}

const staffErrorMessage = (error: unknown) => {
  const response = (error as { response?: { status?: number; data?: { message?: string } } })?.response
  if (response?.status === 403) return "You don't have permission to view staff data."
  return response?.data?.message || (error as { message?: string })?.message || 'Please try again.'
}

const apiErrorMessage = (error: unknown) => {
  const response = (error as { response?: { data?: { message?: string } } })?.response
  return response?.data?.message || (error as { message?: string })?.message
}

const availabilityLabel = (status?: string) => {
  switch (status?.toUpperCase()) {
    case 'ACTIVE': return 'Active'
    case 'BUSY': return 'Busy'
    case 'INACTIVE': return 'Unavailable'
    case 'OFFLINE': return 'Offline'
    default: return 'Status unavailable'
  }
}

const availabilityBadgeClass = (status?: string) => {
  switch (status?.toUpperCase()) {
    case 'ACTIVE': return 'border-emerald-200 bg-emerald-50 text-emerald-800'
    case 'BUSY': return 'border-amber-200 bg-amber-50 text-amber-800'
    case 'INACTIVE':
    case 'OFFLINE': return 'border-slate-200 bg-slate-100 text-slate-700'
    default: return 'border-border bg-muted text-muted-foreground'
  }
}

const displayClock = (value?: string | null) => value ? value.slice(0, 5) : ''

export default function StaffManagement() {
  const queryClient = useQueryClient()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const { hasPermission, hasModuleAccess } = usePermissionContext()
  const hasBranchAccess = hasModuleAccess('branches')
  const isAdmin = user?.roles.includes('ADMIN') || user?.roles.includes('SUPER_ADMIN')
  const isVendor = user?.roles.includes('VENDOR')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [viewMode, setViewMode] = useState<StaffViewMode>(initialStaffViewMode)
  const [activeTab, setActiveTab] = useState('staff')
  const limit = 10
  const [filters, setFilters] = useState<StaffAdminFilters>({})
  const [isExporting, setIsExporting] = useState(false)
  const [selectedSalonId, setSelectedSalonId] = useState<string>(isAdmin || isVendor ? 'all' : user?.salonId || '')
  const { vendorOptions, isVendorsLoading, salonOptions, isSalonsLoading, branchOptions, isBranchesLoading } = useSalonBranchFilter(filters.salonId, filters.vendorId)

  useEffect(() => {
    window.localStorage.setItem('staff_view_mode', viewMode)
  }, [viewMode])

  // Fetch Salons for filtering
  const { data: salonsData } = useQuery({
    queryKey: ['salons-filter', isAdmin, isVendor],
    queryFn: async () => {
      if (isAdmin) return adminService.getAllSalons({ limit: 100 }).then(res => res.salons);
      if (isVendor) return userService.getAllMySalons();
      return [];
    },
    enabled: isAdmin || isVendor
  })
  const salonFilterOptions = (salonsData || []).filter((salon: any) => hasBranchAccess || !salon.parentId)
  const effectiveSelectedSalonId = !hasBranchAccess && selectedSalonId !== 'all' &&
    !salonFilterOptions.some((salon: any) => String(salon.id) === selectedSalonId)
    ? 'all'
    : selectedSalonId

  const staffQueryFilters = useMemo(() => ({
    ...filters,
    ...(!hasBranchAccess ? { branchId: undefined } : {}),
    search: debouncedSearch,
    page,
    limit,
  }), [filters, hasBranchAccess, debouncedSearch, page])
  const { data: staffPage, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['staff', effectiveSelectedSalonId, staffQueryFilters],
    queryFn: ({ signal }) => staffService.getStaffPage(
      (hasBranchAccess && filters.branchId) || filters.salonId || (effectiveSelectedSalonId === 'all' ? undefined : effectiveSelectedSalonId),
      staffQueryFilters,
      signal,
    ),
    enabled: !!effectiveSelectedSalonId || !isAdmin,
    placeholderData: keepPreviousData,
    retry: false,
  })

  const staffList = staffPage?.items || []
  const pagination = staffPage?.pagination
  const totalPages = pagination?.totalPages || 1
  const availabilityQueries = useQueries({
    queries: staffList.map((member) => ({
      queryKey: ['staff-live-availability', member.id, member.salonId],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        staffService.getLiveAvailability(member.id, member.salonId, signal),
      enabled: activeTab === 'availability' && Boolean(member.id),
      staleTime: 15_000,
      refetchInterval: activeTab === 'availability' ? 60_000 : false,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: 'always' as const,
      retry: 1,
    })),
  })
  const realtimeScopeSalonId = filters.salonId
    || (effectiveSelectedSalonId !== 'all' ? effectiveSelectedSalonId : undefined)
    || user?.salonId
  const realtimeScopeBranchId = hasBranchAccess ? filters.branchId : undefined
  const slotRealtime = useSlotRealtime(
    realtimeScopeSalonId ? { salonId: realtimeScopeSalonId, branchId: realtimeScopeBranchId } : null,
    [['staff'], ['staff-live-availability'], ['staff-schedule'], ['staff-bookings'], ['booking-staff-schedule'], ['public-direct-availability'], ['public-direct-staff']],
    activeTab === 'staff' || activeTab === 'availability',
  )
  const staffStatusMutation = useMutation({
    mutationFn: ({ staffId, isActive }: { staffId: string; isActive: boolean }) =>
      staffService.updateStaff(staffId, { isActive }),
    onSuccess: async (_staff, variables) => {
      toast.success(variables.isActive ? 'Staff member activated.' : 'Staff member deactivated.')
      await queryClient.invalidateQueries({ queryKey: ['staff'] })
      await queryClient.invalidateQueries({ queryKey: ['staff-live-availability'] })
      await queryClient.invalidateQueries({ queryKey: ['public-direct-staff'] })
      await queryClient.invalidateQueries({ queryKey: ['public-direct-availability'] })
    },
    onError: (error) => toast.error(apiErrorMessage(error) || 'Unable to update staff status.'),
  })

  useEffect(() => {
    if (!isFetching && staffPage && staffList.length === 0 && page > 1 && page > totalPages) {
      setPage(current => Math.max(current - 1, 1))
    }
  }, [isFetching, staffPage, staffList.length, page, totalPages])

  const updateFilters = (next: StaffAdminFilters, searchValue = search) => {
    setFilters(next)
    setSearch(searchValue)
    setDebouncedSearch(searchValue.trim())
    setPage(1)
  }
  const exportStaff = async () => {
    setIsExporting(true)
    try {
      const exportFilters = { ...filters, search }
      if (!hasBranchAccess) delete exportFilters.branchId
      await staffService.exportStaff(exportFilters)
      toast.success(t('modules.staff.exported'))
    } catch { toast.error(t('modules.staff.export_error')) } finally { setIsExporting(false) }
  }

  const columns = useMemo(() => [
    {
      accessorKey: 'user.firstName',
      header: t('modules.staff.staff_member'),
      cell: ({ row }: any) => {
        const staff = row.original
        return (
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">
              {staff.user.firstName[0]}{staff.user.lastName?.[0] || ''}
            </div>
            <div>
              <p className="font-semibold text-foreground">{staff.user.firstName} {staff.user.lastName}</p>
              <p className="text-xs text-muted-foreground">{staff.role || 'Stylist'}</p>
            </div>
          </div>
        )
      }
    },
    {
      id: 'designation',
      header: t('modules.staff.designation'),
      cell: ({ row }: any) => <span className="text-sm">{row.original.designation || row.original.role || 'Staff'}</span>
    },
    {
      id: 'salon',
      header: hasBranchAccess ? t('modules.staff.branch') : t('modules.salon.name'),
      cell: ({ row }: any) => (
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm">{row.original.salon?.parent?.name || row.original.salon?.name || 'Unassigned'}</span>
        </div>
      )
    },
   
    {
      id: 'monthlyRevenue',
      header: t('modules.payment.total_revenue'),
      cell: ({ row }: any) => <span className="text-sm font-medium text-emerald-600">{formatIndianCurrency(staffPerformance(row.original).monthlyRevenue ?? row.original.monthlyRevenue)}</span>
    },
    {
      id: 'rating',
      header: t('modules.staff.rating'),
      cell: ({ row }: any) => <span className="inline-flex items-center gap-1 text-sm font-medium"><Star className="h-4 w-4 fill-amber-400 text-amber-400" />{formatMetric(staffPerformance(row.original).rating ?? row.original.rating)}</span>
    },
    {
      id: 'attendance',
      header: t('modules.staff.attendance'),
      cell: ({ row }: any) => <span className="text-sm font-medium">{formatPercentage(staffPerformance(row.original).attendancePercentage ?? row.original.attendance)}</span>
    },
    {
      accessorKey: 'user.email',
      header: t('modules.staff.contact'),
      cell: ({ row }: any) => (
        <div className="space-y-1">
          <p className="text-xs flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 text-muted-foreground" /> {row.original.user.email}</p>
          <p className="text-xs flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 text-muted-foreground" /> {row.original.user.phone}</p>
        </div>
      )
    },
    {
      accessorKey: 'isActive',
      header: t('modules.staff.status'),
      cell: ({ row }: any) => (
        <Badge variant={row.original.isActive ? 'default' : 'secondary'} className={row.original.isActive ? 'bg-green-500/10 text-green-500 hover:bg-green-500/20' : ''}>
          {row.original.isActive ? t('modules.staff.active') : t('modules.staff.inactive')}
        </Badge>
      )
    },
    {
      id: 'actions',
      header: () => <div className="text-right">{t('modules.staff.actions')}</div>,
      cell: ({ row }: any) => (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="icon" onClick={() => navigate(`/staff/${row.original.id}`)} title="View staff profile">
            <Users className="h-4 w-4 text-muted-foreground hover:text-primary" />
          </Button>
          {(isAdmin || hasPermission('staff.edit')) && (
            <Button variant="ghost" size="icon" onClick={() => navigate(`/staff/${row.original.id}/edit`)} title="Edit staff profile">
              <Edit className="h-4 w-4 text-muted-foreground hover:text-primary" />
            </Button>
          )}
          {(isAdmin || hasPermission('staff.delete')) && (
            <Button variant="ghost" size="icon" onClick={() => {
              if (!window.confirm('Deactivate this staff member? Historical bookings and commission records will remain available.')) return
              staffService.deleteStaff(row.original.id).then(() => {
                toast.success('Staff member deactivated.')
                void queryClient.invalidateQueries({ queryKey: ['staff'] })
              }).catch((error) => toast.error(apiErrorMessage(error) || 'Unable to deactivate staff member'))
            }} title="Deactivate staff">
              <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
            </Button>
          )}
        </div>
      )
    }
  ], [navigate, t, isAdmin, hasPermission, hasBranchAccess])

  const table = useReactTable({
    data: staffList,
    columns,
    getCoreRowModel: getCoreRowModel(),
  })
  const firstVisiblePage = Math.min(Math.max(page - 1, 1), Math.max(totalPages - 2, 1))
  const visiblePages = Array.from({ length: Math.min(3, totalPages) }, (_, index) => firstVisiblePage + index)

  return (
    <div className="p-8 max-w-7xl mx-auto animate-in fade-in duration-500 space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
            <Users className="h-8 w-8 text-primary" />
            {t('modules.staff.title')}
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">{t(hasBranchAccess ? 'modules.staff.description' : 'modules.staff.description_single_location')}</p>
        </div>
        <div className="flex gap-4">
          <Button variant="outline" onClick={() => navigate('/attendance')}>
            <Calendar className="h-4 w-4 mr-2" />
            {t('modules.staff.manage_attendance')}
          </Button>
          {(isAdmin || hasPermission('staff.create')) && (
            <Button onClick={() => navigate('/staff/new')} className="shadow-lg shadow-primary/20">
              <Plus className="h-4 w-4 mr-2" />
              {t('modules.staff.create')}
            </Button>
          )}
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="staff">Staff</TabsTrigger>
          <TabsTrigger value="availability">Availability</TabsTrigger>
          <TabsTrigger value="invitations">Staff Invitations</TabsTrigger>
          {(isAdmin || hasPermission('staff.view')) && <TabsTrigger value="applications">Applications &amp; Approvals</TabsTrigger>}
        </TabsList>
        <TabsContent value="staff">
      <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="p-4 border-b border-border bg-muted/20 flex flex-wrap gap-4 items-center">
          <div className="flex items-center rounded-lg border border-border bg-background p-1" aria-label={t('modules.staff.display_mode')}>
            <Button type="button" size="sm" variant={viewMode === 'list' ? 'default' : 'ghost'} className="h-8 gap-1.5" onClick={() => setViewMode('list')}>
              <List className="h-4 w-4" /> {t('modules.staff.list')}
            </Button>
            <Button type="button" size="sm" variant={viewMode === 'card' ? 'default' : 'ghost'} className="h-8 gap-1.5" onClick={() => setViewMode('card')}>
              <Grid2X2 className="h-4 w-4" /> {t('modules.staff.cards')}
            </Button>
          </div>

            {(isAdmin || isVendor) && (
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-muted-foreground" />
                <SearchableSelect
                  label={hasBranchAccess ? t('modules.staff.branch') : t('modules.salon.name')}
                  value={effectiveSelectedSalonId === 'all' ? '' : effectiveSelectedSalonId}
                  options={salonFilterOptions.map((salon: any) => ({ id: String(salon.id), name: hasBranchAccess ? `${salon.name}${salon.parentId ? ' (Branch)' : ' (HO)'}` : salon.name }))}
                  queryKey={['staff-location-options', isAdmin, isVendor]}
                  onChange={(value) => { setSelectedSalonId(value || 'all'); setPage(1) }}
                  allLabel={hasBranchAccess ? isVendor ? t('modules.branch.head_offices') : t('modules.staff.all_locations') : t('modules.salon.name')}
                />
              </div>
            )}
        </div>
        <div className="px-4 pb-4 border-b border-border bg-muted/20">
          <AdminFilterPanel module="staff" filters={filters} onChange={updateFilters} onClear={() => updateFilters({}, '')} deferApply onApplyFilters={(next, nextSearch) => updateFilters(next as StaffAdminFilters, nextSearch)} search={search} onSearchChange={setSearch} searchPlaceholder={t('modules.staff.search')} showCountry={false} showCity={false}
            showVendor={Boolean(isAdmin)} vendorOptions={vendorOptions} isVendorsLoading={isVendorsLoading}
            salonOptions={salonOptions} isSalonsLoading={isSalonsLoading} branchOptions={branchOptions} isBranchesLoading={isBranchesLoading}
            statusOptions={[{ value: 'ACTIVE', label: t('modules.staff.active') }, { value: 'INACTIVE', label: t('modules.staff.inactive') }]}
            roleOptions={[{ value: 'STYLIST', label: 'Stylist' }, { value: 'MANAGER', label: 'Manager' }, { value: 'ADMIN', label: 'Admin' }]}
            exporting={isExporting} onExport={exportStaff} />
        </div>

        {viewMode === 'list' ? (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/50">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id} className="py-4">
                      {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-32 text-center text-muted-foreground">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
                    Loading staff...
                  </TableCell>
                </TableRow>
              ) : isError && !table.getRowModel().rows?.length ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-32 text-center text-muted-foreground">
                    <p>Unable to load staff. {staffErrorMessage(error)}</p>
                    <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>Retry</Button>
                  </TableCell>
                </TableRow>
              ) : table.getRowModel().rows?.length ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id} className="hover:bg-muted/50 transition-colors">
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className="py-4">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-32 text-center text-muted-foreground">
                    No staff members found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        ) : (
          <StaffCardView
            staff={staffList}
            loading={isLoading}
            error={isError ? error : undefined}
            hasActiveFilters={Boolean(search || Object.values(filters).some(Boolean))}
            onRetry={() => void refetch()}
            onViewDetails={(staff) => navigate(`/staff/${staff.id}`)}
            onEdit={(staff) => { if (isAdmin || hasPermission('staff.edit')) navigate(`/staff/${staff.id}/edit`) }}
            canEdit={Boolean(isAdmin || hasPermission('staff.edit'))}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
          <span className="text-sm text-muted-foreground">
            {pagination ? `${pagination.total.toLocaleString()} staff members` : 'Staff members'}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1 || isFetching} onClick={() => setPage(current => Math.max(current - 1, 1))}>Previous</Button>
            {visiblePages.map((pageNumber) => (
              <Button key={pageNumber} variant={pageNumber === page ? 'default' : 'outline'} size="sm" disabled={isFetching} onClick={() => setPage(pageNumber)}>{pageNumber}</Button>
            ))}
            <Button variant="outline" size="sm" disabled={isFetching || !pagination?.hasNextPage} onClick={() => setPage(current => current + 1)}>Next</Button>
            {isFetching && !isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Loading page" />}
          </div>
        </div>
      </div>
        </TabsContent>
      <TabsContent value="availability" className="space-y-4">
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight">Staff availability</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Account status and booking availability are shown separately using the live staff schedule.
            </p>
          </div>
          <div
            role="status"
            className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium text-muted-foreground"
          >
            <span className={`h-2 w-2 rounded-full ${slotRealtime.status === 'connected' ? 'bg-emerald-500' : slotRealtime.status === 'reconnecting' ? 'animate-pulse bg-amber-500' : 'bg-slate-400'}`} />
            {slotRealtime.status === 'connected'
              ? 'Live updates connected'
              : slotRealtime.status === 'reconnecting'
                ? 'Reconnecting'
                : 'Auto-refreshing availability'}
          </div>
        </div>
        {isLoading ? (
          <div role="status" aria-label="Loading staff availability" className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading staff…
          </div>
        ) : isError ? (
          <div className="rounded-xl border border-destructive/30 p-6 text-center">
            <p className="font-medium">Unable to load staff availability</p>
            <p className="mt-1 text-sm text-muted-foreground">{staffErrorMessage(error)}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>Retry</Button>
          </div>
        ) : staffList.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No staff members found for this location and filter.
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {staffList.map((member, index) => {
              const availabilityQuery = availabilityQueries[index]
              const liveAvailability = availabilityQuery?.data
              const openSlots = liveAvailability?.availableSlots || []
              const nextSlot = openSlots[0]
              const name = [member.user.firstName, member.user.lastName].filter(Boolean).join(' ') || 'Staff member'
              const image = member.staffProfile?.profilePhotoUrl || member.profileImage || member.avatar || member.user.profileImage || member.user.avatar
              const schedule = member.staffProfile?.workingSchedule
              const shiftStart = displayClock(liveAvailability?.shift?.startTime || schedule?.shiftStartTime)
              const shiftEnd = displayClock(liveAvailability?.shift?.endTime || schedule?.shiftEndTime)
              const breakStart = displayClock(liveAvailability?.shift?.breakStartTime || schedule?.breakStartTime)
              const breakEnd = displayClock(liveAvailability?.shift?.breakEndTime || schedule?.breakEndTime)
              return (
                <article key={member.id} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                  <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 font-semibold text-primary ring-1 ring-border/70">
                        {image
                          ? <img src={image} alt="" className="h-full w-full object-cover" />
                          : name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{name}</p>
                        <p className="mt-0.5 truncate text-sm text-muted-foreground">{member.branch?.name || member.salon?.name || 'Branch not assigned'}</p>
                      </div>
                    </div>
                    <Badge variant={member.isActive ? 'default' : 'secondary'} className={`w-fit shrink-0 ${member.isActive ? 'bg-emerald-600 text-white hover:bg-emerald-600' : ''}`}>
                      Account {member.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                  <div className="grid gap-3 border-y border-border bg-muted/20 p-4 sm:grid-cols-2 sm:p-5">
                    <section className="min-w-0 rounded-lg border border-border/80 bg-card p-3">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Booking availability</p>
                      {availabilityQuery?.isLoading ? (
                        <div role="status" className="mt-2 h-6 w-40 animate-pulse rounded bg-muted" />
                      ) : availabilityQuery?.isError ? (
                        <div className="mt-2">
                          <p role="alert" className="text-sm text-destructive">
                            {apiErrorMessage(availabilityQuery.error) || 'Could not load live availability.'}
                          </p>
                          <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => void availabilityQuery.refetch()}>Retry</Button>
                        </div>
                      ) : (
                        <>
                          <Badge variant="outline" className={`mt-2 max-w-full whitespace-normal ${availabilityBadgeClass(liveAvailability?.status)}`}>
                            {availabilityLabel(liveAvailability?.status)}
                          </Badge>
                          <p className="mt-2 text-xs text-muted-foreground">
                            {liveAvailability
                              ? nextSlot
                                ? `${openSlots.length} open ${openSlots.length === 1 ? 'slot' : 'slots'} today · Next ${displayClock(nextSlot.startTime)}`
                                : 'No open slots reported for today'
                              : 'Loading live schedule…'}
                          </p>
                          {liveAvailability?.currentService?.serviceName && (
                            <p className="mt-1 truncate text-xs font-medium text-sky-700">
                              In service: {liveAvailability.currentService.serviceName}
                            </p>
                          )}
                        </>
                      )}
                    </section>
                    <section className="min-w-0 rounded-lg border border-border/80 bg-card p-3">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Today’s schedule</p>
                      <p className="mt-2 text-sm font-semibold tabular-nums">
                        {liveAvailability?.shift?.weeklyOff
                          ? 'Weekly off'
                          : shiftStart && shiftEnd
                            ? `${shiftStart} – ${shiftEnd}`
                            : 'No shift configured'}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {breakStart && breakEnd ? `Break ${breakStart} – ${breakEnd}` : 'No break configured'}
                        {liveAvailability?.attendanceStatus ? ` · ${liveAvailability.attendanceStatus.replace(/_/g, ' ').toLowerCase()}` : ''}
                      </p>
                    </section>
                  </div>
                  <div className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                    <p className="text-xs text-muted-foreground">
                      Live status and open slots are loaded from the staff availability API.
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      {(isAdmin || hasPermission('staff.edit')) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full sm:w-auto"
                          disabled={staffStatusMutation.isPending && staffStatusMutation.variables?.staffId === member.id}
                          onClick={() => staffStatusMutation.mutate({ staffId: member.id, isActive: !member.isActive })}
                        >
                          {staffStatusMutation.isPending && staffStatusMutation.variables?.staffId === member.id
                            ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            : <Power className="mr-1.5 h-3.5 w-3.5" />}
                          {member.isActive ? 'Deactivate account' : 'Activate account'}
                        </Button>
                      )}
                    <Button
                      type="button"
                      size="sm"
                      variant="default"
                      className="w-full sm:w-auto"
                      onClick={() => navigate((isAdmin || hasPermission('staff.edit')) ? `/staff/${member.id}/edit` : `/staff/${member.id}`)}
                    >
                      {(isAdmin || hasPermission('staff.edit')) ? 'Manage schedule' : 'View schedule'}
                    </Button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </TabsContent>
        <TabsContent value="invitations">
          <StaffInvitations />
        </TabsContent>
        {(isAdmin || hasPermission('staff.view')) && (
          <TabsContent value="applications">
            <StaffApplicationsManagement />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}

const staffPerformance = (staff: Staff) => staff.performance || {}
const staffCommission = (staff: Staff) => {
  if (typeof staff.commission === 'object' && staff.commission) return staff.commission.percentage ?? staffPerformance(staff).commissionPercentage
  return staff.commission ?? staffPerformance(staff).commissionPercentage
}
const numericMetric = (value: number | string | null | undefined) => {
  const numeric = Number(String(value ?? 0).replace(/[^0-9.-]/g, ''))
  return Number.isFinite(numeric) ? numeric : 0
}
const formatMetric = (value: number | string | null | undefined) => numericMetric(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const formatPercentage = (value: number | string | null | undefined) => `${formatMetric(value)}%`
const formatIndianCurrency = (value: number | string | null | undefined) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(numericMetric(value))

function StaffCardView({
  staff,
  loading,
  error,
  hasActiveFilters,
  onRetry,
  onViewDetails,
  onEdit,
  canEdit,
}: {
  staff: Staff[]
  loading: boolean
  error?: unknown
  hasActiveFilters: boolean
  onRetry: () => void
  onViewDetails: (staff: Staff) => void
  onEdit: (staff: Staff) => void
  canEdit: boolean
}) {
  if (loading) {
    return <div className="flex min-h-80 items-center justify-center text-muted-foreground"><div className="text-center"><Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin" />Loading staff...</div></div>
  }

  if (error && !staff.length) {
    const message = staffErrorMessage(error)
    return <div className="min-h-80 p-8 text-center text-muted-foreground"><p>Unable to load staff. {message}</p><Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>Retry</Button></div>
  }

  if (!staff.length) {
    return <div className="flex min-h-80 items-center justify-center p-8 text-center text-muted-foreground">{hasActiveFilters ? 'No staff found matching your filters.' : 'No staff found.'}</div>
  }

  return (
    <div className="grid gap-5 p-5 sm:grid-cols-2 xl:grid-cols-3">
      {staff.map((member) => {
        const name = [member.user.firstName, member.user.lastName].filter(Boolean).join(' ') || 'Staff Member'
        const initial = name.charAt(0).toUpperCase() || 'S'
        const designation = member.designation || member.role || 'Staff'
        const image = member.profileImage || member.avatar || member.user.profileImage || member.user.avatar
        const performance = staffPerformance(member)
        const commission = formatPercentage(staffCommission(member))
        const revenue = formatIndianCurrency(performance.monthlyRevenue ?? member.monthlyRevenue)
        const rating = formatMetric(performance.rating ?? member.rating)
        const attendance = formatPercentage(performance.attendancePercentage ?? member.attendance)
        const completedBookings = formatMetric(performance.completedBookings)
        const reviewCount = formatMetric(performance.reviewCount)

        return (
          <article key={member.id} className="rounded-2xl border border-border bg-card p-6 shadow-sm transition-shadow hover:shadow-md">
            <div className="flex flex-col items-center text-center">
              <StaffAvatar image={image} name={name} initial={initial} />
              <h2 className="mt-4 text-xl font-semibold text-foreground">{name}</h2>
              <p className="mt-1 text-lg text-muted-foreground">{designation}</p>
              <Badge variant={member.isActive ? 'default' : 'secondary'} className={member.isActive ? 'mt-3 bg-green-500/10 text-green-600 hover:bg-green-500/20' : 'mt-3'}>{member.isActive ? 'Active' : member.status || 'Inactive'}</Badge>
            </div>

            <dl className="mt-7 space-y-4 text-base">
              <CardMetric label="Commission" value={commission} />
              <CardMetric label="Monthly Revenue" value={revenue} valueClassName="text-emerald-600" />
              <CardMetric label="Rating" value={<span className="inline-flex items-center gap-2"><Star className="h-5 w-5 fill-amber-400 text-amber-400" />{rating}</span>} />
              <CardMetric label="Attendance" value={attendance} />
              <CardMetric label="Completed Bookings" value={completedBookings} />
              <CardMetric label="Reviews" value={reviewCount} />
            </dl>

            <div className={`mt-7 grid ${canEdit ? 'grid-cols-2' : 'grid-cols-1'} gap-3 border-t border-border pt-6`}>
              <Button variant="secondary" className="bg-violet-100 text-violet-700 hover:bg-violet-200 dark:bg-violet-500/15 dark:text-violet-200" onClick={() => onViewDetails(member)}>View Details</Button>
              {canEdit && <Button variant="secondary" onClick={() => onEdit(member)}><Edit className="mr-2 h-4 w-4" />Edit</Button>}
            </div>
          </article>
        )
      })}
    </div>
  )
}

function StaffAvatar({ image, name, initial }: { image?: string | null; name: string; initial: string }) {
  const [imageFailed, setImageFailed] = useState(false)
  return <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-violet-100 text-4xl font-semibold text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">{image && !imageFailed ? <img src={image} alt={name} className="h-full w-full object-cover" onError={() => setImageFailed(true)} /> : initial}</div>
}

function CardMetric({ label, value, valueClassName = '' }: { label: string; value: ReactNode; valueClassName?: string }) {
  return <div className="flex items-center justify-between gap-4"><dt className="text-muted-foreground">{label}:</dt><dd className={`font-semibold text-foreground ${valueClassName}`}>{value}</dd></div>
}
