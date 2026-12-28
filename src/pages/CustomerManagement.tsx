import { useState, useEffect, useMemo, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { customerService } from '@/services/customer.service'
import { adminService } from '@/services/admin.service'
import { useAuthStore } from '@/store/useAuthStore'
import { userService } from '@/services/user.service'
import { Button } from '@/components/ui/button'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import {
  Users, Mail, Phone, Calendar,
  UserPlus,
  Loader2, MoreHorizontal, History, DollarSign,
  TrendingUp, CreditCard, Building2
} from 'lucide-react'
import { cn } from '@/lib/utils'
import PhoneInput from 'react-phone-number-input'
import 'react-phone-number-input/style.css'
import { Badge } from '@/components/ui/badge'
import { bookingService } from '@/services/booking.service'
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { format } from 'date-fns'
import { AdminFilterPanel } from '@/components/admin/AdminFilterPanel'
import { useSalonBranchFilter } from '@/hooks/useSalonBranchFilter'
import { compactFilters, type CustomerAdminFilters } from '@/types/admin-filters'
import { Can, usePermissionContext } from '@/components/PermissionGuard'
import { useLanguage } from '@/i18n/useLanguage'
import { hasTranslation } from '@/i18n/i18n'

export default function CustomerManagement() {
  const { language, t } = useLanguage()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuthStore()
  const { hasPermission, hasModuleAccess, isLoading: isPermissionLoading } = usePermissionContext()
  const hasBranchAccess = hasModuleAccess('branches')
  const isAdmin = user?.roles.includes('ADMIN') || user?.roles.includes('SUPER_ADMIN')
  const isVendor = user?.roles.includes('VENDOR')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [filters, setFilters] = useState<CustomerAdminFilters>(() => ({
    vendorId: searchParams.get('vendorId') || undefined,
    salonId: searchParams.get('salonId') || undefined,
    branchId: searchParams.get('branchId') || undefined,
    status: searchParams.get('status') || undefined,
  }))
  const [isExporting, setIsExporting] = useState(false)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isDashboardOpen, setIsDashboardOpen] = useState(false)
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null)
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    countryCode: '+91',
    salonId: ''
  })

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 500)
    return () => clearTimeout(handler)
  }, [search])

  // Salon & Branch options
  const { vendorOptions, isVendorsLoading, salonOptions, isSalonsLoading, branchOptions, isBranchesLoading } = useSalonBranchFilter(filters.salonId, filters.vendorId)
  useEffect(() => {
    if (hasBranchAccess) return
    setFilters((current) => current.branchId ? { ...current, branchId: undefined } : current)
    if (searchParams.has('branchId')) {
      const next = new URLSearchParams(searchParams)
      next.delete('branchId')
      setSearchParams(next, { replace: true })
    }
  }, [hasBranchAccess, searchParams, setSearchParams])

  const normalizeScopeId = (value?: string) => {
    if (!value || value === 'all' || value === '__all__') return undefined
    return value
  }

  const updateFilters = (next: CustomerAdminFilters, searchValue = search) => {
    const sanitized = {
      ...next,
      salonId: normalizeScopeId(next.salonId),
      branchId: hasBranchAccess ? normalizeScopeId(next.branchId) : undefined,
      status: next.status || undefined,
    }

    if (sanitized.salonId && sanitized.branchId && branchOptions.length && !branchOptions.some((option) => option.value === sanitized.branchId)) {
      sanitized.branchId = undefined
    }

    setFilters(sanitized)
    setPage(1)

    const params = new URLSearchParams()
    Object.entries({ ...sanitized, search: searchValue.trim() || undefined }).forEach(([key, value]) => {
      if (value) params.set(key, String(value))
    })
    setSearchParams(params)
  }

  const applyCustomerFilters = (next: CustomerAdminFilters, searchValue = search) => {
    setSearch(searchValue)
    setDebouncedSearch(searchValue.trim())
    updateFilters(next, searchValue)
  }

  const exportCustomers = async () => {
    setIsExporting(true)
    try {
      await customerService.exportCustomers((hasBranchAccess && filters.branchId) || filters.salonId || 'all', {
        ...filters,
        ...(!hasBranchAccess ? { branchId: undefined } : {}),
        search: debouncedSearch,
      })
      toast.success(t('application.customer.exported'))
    } catch (err: any) {
      toast.error(language === 'en' && (err.response?.data?.message || err.message)
        ? err.response?.data?.message || err.message
        : t('application.customer.export_failed'))
    } finally { setIsExporting(false) }
  }

  // Fetch Salons for Add Customer Form
  const { data: salonsData, isLoading: isSalonOptionsLoading } = useQuery({
    queryKey: ['salons-filter', isAdmin, isVendor],
    queryFn: async () => {
      if (isAdmin) return adminService.getAllSalons({ limit: 100 }).then(res => res.salons);
      if (isVendor) return userService.getAllMySalons();
      return [];
    },
    enabled: isAdmin || isVendor
  })

  const openCreateCustomer = useCallback(() => {
    setFormData({
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      countryCode: '+91',
      salonId: (hasBranchAccess && filters.branchId) || filters.salonId || salonsData?.[0]?.id || '',
    })
    setIsModalOpen(true)
  }, [filters.branchId, filters.salonId, hasBranchAccess, salonsData])

  useEffect(() => {
    if (searchParams.get('action') !== 'create' || isPermissionLoading) return
    if ((isAdmin || isVendor) && isSalonOptionsLoading) return
    if (hasPermission('customers.create')) openCreateCustomer()
    const next = new URLSearchParams(searchParams)
    next.delete('action')
    setSearchParams(next, { replace: true })
  }, [hasPermission, isAdmin, isPermissionLoading, isSalonOptionsLoading, isVendor, openCreateCustomer, searchParams, setSearchParams])

  const effectiveFilters = useMemo(() => {
    const base = {
      ...filters,
      page,
      limit: 10,
      search: debouncedSearch.trim() || undefined,
      status: filters.status || undefined,
      salonId: normalizeScopeId(filters.salonId),
      branchId: hasBranchAccess ? normalizeScopeId(filters.branchId) : undefined,
    }

    return compactFilters(base)
  }, [debouncedSearch, filters, hasBranchAccess, page])

  // Fetch Customers with server-side filters
  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      'customers',
      effectiveFilters.page ?? 1,
      effectiveFilters.limit ?? 10,
      effectiveFilters.salonId ?? '',
      effectiveFilters.branchId ?? '',
      effectiveFilters.vendorId ?? '',
      effectiveFilters.status ?? '',
      effectiveFilters.search ?? '',
    ],
    queryFn: () => customerService.getAllCustomers((hasBranchAccess && effectiveFilters.branchId) || effectiveFilters.salonId || 'all', {
      ...effectiveFilters,
      page: effectiveFilters.page,
      limit: effectiveFilters.limit,
      search: effectiveFilters.search,
      status: effectiveFilters.status,
      salonId: effectiveFilters.salonId,
      ...(hasBranchAccess && effectiveFilters.branchId ? { branchId: effectiveFilters.branchId } : {}),
    }),
  })

  const createMutation = useMutation({
    mutationFn: (payload: any) => {
      const targetSalonId = payload.salonId || (hasBranchAccess && filters.branchId) || filters.salonId || (salonsData?.[0]?.id || '');
      return customerService.createCustomer(targetSalonId, payload);
    },
    onSuccess: () => {
      toast.success(t('application.customer.added'))
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      setIsModalOpen(false)
      setFormData({ firstName: '', lastName: '', email: '', phone: '', countryCode: '+91', salonId: '' })
    },
    onError: (err: any) => {
      const messageKey = err.response?.data?.messageKey
      const localizedMessage = messageKey && hasTranslation(language, messageKey)
        ? t(messageKey)
        : language === 'en' && err.response?.data?.message
          ? err.response.data.message
          : t('application.customer.add_failed')
      toast.error(localizedMessage)
    }
  })

  // Fetch Customer Details for Dashboard
  const { data: customerDetails, isLoading: isDetailsLoading } = useQuery({
    queryKey: ['customer-details', selectedCustomerId, filters.salonId],
    queryFn: () => customerService.getCustomerFullDetails(selectedCustomerId!, (hasBranchAccess && filters.branchId) || filters.salonId || 'all'),
    enabled: !!selectedCustomerId && isDashboardOpen
  })

  const columns = useMemo(() => [
    {
      accessorKey: 'user.firstName',
      header: t('application.customer.customer'),
      cell: ({ row }: any) => (
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold">
            {row.original.user.firstName[0]}
          </div>
          <div>
            <div className="font-medium">{row.original.user.firstName} {row.original.user.lastName}</div>
          </div>
        </div>
      )
    },
    {
      accessorKey: 'salon.name',
      header: t('application.customer.salon_name'),
      cell: ({ row }: any) => {
        const salonName = row.original.salon?.parent?.name || row.original.salon?.name || t('application.customer.main_salon')
        return <span className="font-medium text-foreground">{salonName}</span>
      }
    },
    ...(hasBranchAccess ? [{
      id: 'branchName',
      header: t('application.customer.branch_name'),
      cell: ({ row }: any) => {
        const branchName = row.original.salon?.parent ? row.original.salon?.name : t('application.customer.head_office')
        return <Badge variant="outline" className="font-normal text-xs">{branchName}</Badge>
      }
    }] : []),
    {
      accessorKey: 'user.email',
      header: t('application.customer.contact_info'),
      cell: ({ row }: any) => (
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm">
            <Mail className="h-3 w-3 text-muted-foreground" />
            {row.original.user.email}
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Phone className="h-3 w-3 text-muted-foreground" />
            {row.original.user.phone.startsWith('+') ? row.original.user.phone : `+${row.original.user.countryCode} ${row.original.user.phone}`}
          </div>
        </div>
      )
    },
    {
      accessorKey: 'user.isActive',
      header: t('application.customer.status'),
      cell: ({ row }: any) => {
        const isActive = row.original.user?.isActive ?? true
        return (
          <Badge
            variant={isActive ? 'default' : 'secondary'}
            className={isActive ? 'bg-green-500/10 text-green-600 border-green-500/20' : ''}
          >
            {isActive ? t('application.customer.active') : t('application.customer.inactive')}
          </Badge>
        )
      }
    },
    {
      accessorKey: 'createdAt',
      header: t('application.customer.member_since'),
      cell: ({ row }: any) => (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Calendar className="h-3 w-3 text-muted-foreground" />
          {format(new Date(row.original.createdAt), 'MMM dd, yyyy')}
        </div>
      )
    },
    {
      id: 'actions',
      header: t('application.customer.actions'),
      cell: ({ row }: any) => (
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 hover:text-primary hover:bg-primary/5">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel>{t('application.customer.actions')}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => {
                setSelectedCustomerId(row.original.user.id)
                setIsDashboardOpen(true)
              }}>
                <History className="h-4 w-4 mr-2" />
                {t('application.customer.visit_history')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )
    }
  ], [t, hasBranchAccess])

  const table = useReactTable({
    data: data?.customers || [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  })

  return (
    <div className="p-8 max-w-7xl mx-auto animate-in fade-in duration-500 space-y-8 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
            <Users className="h-8 w-8 text-primary" />
            {t('application.customer.management')}
          </h1>
          <p className="text-muted-foreground mt-2">{t('application.customer.description')}</p>
        </div>

        <Can permission="customers.create">
        <Button 
          onClick={openCreateCustomer} 
          className="shadow-lg shadow-primary/20"
        >
          <UserPlus className="h-4 w-4 mr-2" />
          {t('application.customer.add')}
        </Button>
        </Can>
      </div>

      <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
        {/* ADMIN FILTER PANEL: NO Country, NO City, YES Salon, YES Branch, YES Status */}
        <div className="p-4 border-b border-border bg-muted/20">
          <AdminFilterPanel
            module="customers"
            filters={filters}
            onChange={updateFilters}
            deferApply
            onApplyFilters={(next, nextSearch) => applyCustomerFilters(next as CustomerAdminFilters, nextSearch)}
            onClear={() => {
              updateFilters({})
              setSearch('')
            }}
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder={t('application.customer.search')}
            showCountry={false}
            showCity={false}
            salonOptions={salonOptions}
            isSalonsLoading={isSalonsLoading}
            branchOptions={branchOptions}
            isBranchesLoading={isBranchesLoading}
            showVendor={Boolean(isAdmin)}
            vendorOptions={vendorOptions}
            isVendorsLoading={isVendorsLoading}
            statusOptions={[
              { value: 'ACTIVE', label: t('application.customer.active') },
              { value: 'INACTIVE', label: t('application.customer.inactive') },
            ]}
            totalCount={data?.meta?.total}
            resourceName="customers"
            exporting={isExporting}
            onExport={hasPermission('customers.export') ? exportCustomers : undefined}
          />
        </div>

        <div className="relative">
          {isLoading ? (
            <div className="h-64 flex flex-col items-center justify-center gap-4">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-muted-foreground animate-pulse">{t('application.customer.loading')}</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((headerGroup) => (
                  <TableRow key={headerGroup.id} className="bg-muted/30">
                    {headerGroup.headers.map((header) => (
                      <TableHead key={header.id} className="font-semibold text-foreground py-4">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.length > 0 ? (
                  table.getRowModel().rows.map((row) => (
                    <TableRow key={row.id} className="hover:bg-muted/50 transition-colors border-b border-border/50">
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id} className="py-4">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={columns.length} className="h-64 text-center">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Users className="h-12 w-12 text-muted-foreground/30" />
                        <p className="text-lg font-medium text-muted-foreground">{t('application.customer.not_found')}</p>
                        <p className="text-sm text-muted-foreground/70">{t('application.customer.adjust_filters')}</p>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </div>

        {data?.meta && data.meta.pages > 1 && (
          <div className="p-4 border-t border-border flex flex-col gap-3 bg-muted/10 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-muted-foreground font-medium">
              {t('application.customer.pagination', undefined, {
                start: (page - 1) * 10 + 1,
                end: Math.min(page * 10, data.meta.total),
                total: data.meta.total,
              })}
            </div>
            <PaginationControls
              page={page}
              pages={data.meta.pages}
              setPage={setPage}
              isFetching={isFetching}
              trailingWindow
            />
          </div>
        )}
      </div>

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold flex items-center gap-2">
              <UserPlus className="h-6 w-6 text-primary" />
              {t('application.customer.add_new')}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-6 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium leading-none">{t('application.customer.location')} *</label>
              {(isAdmin || isVendor) ? (
                <Select 
                  value={formData.salonId} 
                  onValueChange={val => setFormData({ ...formData, salonId: val })}
                >
                  <SelectTrigger className="h-10">
                    <SelectValue placeholder={t('application.customer.select_location')} />
                  </SelectTrigger>
                  <SelectContent>
                    {salonsData?.map((s: any) => (
                      <SelectItem key={s.id} value={s.id}>{s.name} ({s.parentId ? t('application.customer.branch_option') : t('application.customer.head_office_option')})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className="p-3 border rounded-md bg-muted text-muted-foreground flex items-center gap-2 text-sm">
                  <Building2 className="h-4 w-4 text-primary" />
                  <span>{t('application.customer.assigned_branch')}</span>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-medium leading-none">{t('application.customer.first_name')}</label>
                <Input
                  placeholder={t('application.customer.enter_first_name')}
                  value={formData.firstName}
                  onChange={e => setFormData({ ...formData, firstName: e.target.value })}
                  className="h-10"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium leading-none">{t('application.customer.last_name')}</label>
                <Input
                  placeholder={t('application.customer.enter_last_name')}
                  value={formData.lastName}
                  onChange={e => setFormData({ ...formData, lastName: e.target.value })}
                  className="h-10"
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium leading-none">{t('application.customer.email_address')}</label>
              <Input
                type="email"
                placeholder="customer@example.com"
                value={formData.email}
                onChange={e => setFormData({ ...formData, email: e.target.value })}
                className="h-10"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium leading-none">{t('application.customer.phone_number')}</label>
              <PhoneInput
                defaultCountry="IN"
                countries={['IN']}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                value={formData.phone}
                onChange={v => setFormData({ ...formData, phone: v || '' })}
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsModalOpen(false)} className="h-11 px-6">
              {t('application.customer.cancel')}
            </Button>
            <Button
              onClick={() => createMutation.mutate(formData)}
              disabled={createMutation.isPending || !formData.firstName || !formData.phone}
              className="h-11 px-8 shadow-lg shadow-primary/20"
            >
              {createMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t('application.customer.creating')}
                </>
              ) : (
                t('application.customer.create')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Customer Dashboard Modal */}
      <Dialog open={isDashboardOpen} onOpenChange={setIsDashboardOpen}>
        <DialogContent className="sm:max-w-[900px] max-h-[90vh] overflow-hidden flex flex-col p-0">
          {isDetailsLoading ? (
            <div className="h-96 flex flex-col items-center justify-center gap-4">
              <Loader2 className="h-10 w-10 animate-spin text-primary" />
              <p className="text-muted-foreground">{t('application.customer.history_loading')}</p>
            </div>
          ) : (
            <>
              <DialogHeader className="p-6 bg-primary/5 border-b border-primary/10">
                <DialogTitle className="flex items-center gap-4 text-2xl font-bold">
                  <div className="h-12 w-12 rounded-full bg-primary/20 flex items-center justify-center text-primary">
                    <History className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-muted-foreground uppercase tracking-wider">{t('application.customer.dashboard_title')}</p>
                    <p>{customerDetails?.customer?.firstName} {customerDetails?.customer?.lastName}</p>
                  </div>
                </DialogTitle>
              </DialogHeader>

              <div className="flex-1 overflow-y-auto p-6 space-y-8">
                {/* Stats Cards */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl">
                    <div className="flex items-center gap-3 text-blue-600 mb-2">
                      <Calendar className="h-4 w-4" />
                      <p className="text-xs font-bold uppercase">{t('application.customer.total_visits')}</p>
                    </div>
                    <p className="text-2xl font-black text-blue-900">{customerDetails?.stats?.totalBookings}</p>
                  </div>
                  <div className="bg-green-50 border border-green-100 p-4 rounded-xl">
                    <div className="flex items-center gap-3 text-green-600 mb-2">
                      <TrendingUp className="h-4 w-4" />
                      <p className="text-xs font-bold uppercase">{t('application.customer.total_revenue')}</p>
                    </div>
                    <p className="text-2xl font-black text-green-900">₹{customerDetails?.stats?.totalAmount.toLocaleString()}</p>
                  </div>
                  <div className="bg-primary/5 border border-primary/10 p-4 rounded-xl">
                    <div className="flex items-center gap-3 text-primary mb-2">
                      <CreditCard className="h-4 w-4" />
                      <p className="text-xs font-bold uppercase">{t('application.customer.total_paid')}</p>
                    </div>
                    <p className="text-2xl font-black text-primary">₹{customerDetails?.stats?.totalPaid.toLocaleString()}</p>
                  </div>
                  <div className={cn(
                    "p-4 rounded-xl border",
                    customerDetails?.stats?.balance > 0 ? "bg-red-50 border-red-100" : "bg-muted border-border"
                  )}>
                    <div className={cn("flex items-center gap-3 mb-2", customerDetails?.stats?.balance > 0 ? "text-red-600" : "text-muted-foreground")}>
                      <DollarSign className="h-4 w-4" />
                      <p className="text-xs font-bold uppercase">{t('application.customer.outstanding')}</p>
                    </div>
                    <p className={cn("text-2xl font-black", customerDetails?.stats?.balance > 0 ? "text-red-900" : "text-muted-foreground")}>
                      ₹{customerDetails?.stats?.balance.toLocaleString()}
                    </p>
                  </div>
                </div>

                {/* Salons Visited Section (Admin only) */}
                {isAdmin && customerDetails?.salonsVisited?.length > 0 && (
                  <div className="space-y-3 pt-4 border-t border-dashed">
                    <h3 className="font-bold text-xs text-muted-foreground uppercase tracking-widest flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-primary" />
                      {t('application.customer.salons_visited')}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {customerDetails.salonsVisited.map((salon: any) => (
                        <Badge key={salon.id} variant="secondary" className="px-3 py-1 font-bold bg-primary/10 text-primary border-none">
                          {salon.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Booking History Table */}
                <div className="space-y-4">
                  <h3 className="font-bold text-lg flex items-center gap-2">
                    {t('application.customer.recent_appointments')}
                    <Badge variant="outline" className="ml-2 font-normal">{t('application.customer.records', undefined, { count: customerDetails?.bookings?.length ?? 0 })}</Badge>
                  </h3>
                  <div className="border border-border rounded-xl overflow-hidden">
                    <Table>
                      <TableHeader className="bg-muted/50">
                        <TableRow>
                          <TableHead className="text-[10px] font-bold uppercase">{t('application.customer.date')}</TableHead>
                          {isAdmin && <TableHead className="text-[10px] font-bold uppercase">{t('navigation.salons')}</TableHead>}
                          <TableHead className="text-[10px] font-bold uppercase">{t('application.customer.services')}</TableHead>
                          <TableHead className="text-[10px] font-bold uppercase text-right">{t('application.customer.amount')}</TableHead>
                          <TableHead className="text-[10px] font-bold uppercase text-right">{t('application.customer.paid')}</TableHead>
                          <TableHead className="text-[10px] font-bold uppercase text-center">{t('application.customer.status')}</TableHead>
                          <TableHead className="text-[10px] font-bold uppercase text-right">{t('application.customer.action')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {customerDetails?.bookings?.map((booking: any) => (
                          <TableRow key={booking.id} className="text-sm group">
                            <TableCell className="font-medium">
                              {format(new Date(booking.bookingDate), 'MMM dd, yyyy')}
                              <p className="text-[10px] text-muted-foreground">{format(new Date(booking.bookingDate), 'hh:mm a')}</p>
                            </TableCell>
                            {isAdmin && (
                              <TableCell className="font-bold text-xs text-blue-600">
                                {booking.salon?.name || t('application.customer.not_available')}
                              </TableCell>
                            )}
                            <TableCell>
                              <div className="flex flex-wrap gap-1 max-w-[200px]">
                                {booking.services.map((s: any, i: number) => (
                                  <span key={i} className="text-[10px] bg-muted px-1.5 py-0.5 rounded border border-border/50">{s.name}</span>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell className="text-right font-bold">₹{booking.finalAmount}</TableCell>
                            <TableCell className="text-right text-green-600 font-bold">₹{booking.totalPaid}</TableCell>
                            <TableCell className="text-center">
                              <Badge className="text-[10px] font-bold h-5 uppercase">
                                {booking.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              {booking.finalAmount > booking.totalPaid && (
                                <Popover>
                                  <PopoverTrigger asChild>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 text-[10px] font-bold hover:bg-green-50 hover:text-green-600 hover:border-green-200"
                                    >
                                      Collect ₹{booking.finalAmount - booking.totalPaid}
                                    </Button>
                                  </PopoverTrigger>
                                  <PopoverContent className="w-64 p-4 shadow-xl" align="end">
                                    <div className="space-y-4">
                                      <div className="space-y-1">
                                        <p className="text-xs font-bold uppercase text-muted-foreground">{t('application.customer.record_payment')}</p>
                                        <p className="text-sm font-medium">{t('application.customer.balance_due', undefined, { amount: booking.finalAmount - booking.totalPaid })}</p>
                                      </div>
                                      <div className="space-y-2">
                                        <Input
                                          type="number"
                                          placeholder={t('application.customer.amount')}
                                          defaultValue={booking.finalAmount - booking.totalPaid}
                                          id={`pay-amount-${booking.id}`}
                                          className="h-9"
                                        />
                                        <div className="grid grid-cols-2 gap-2">
                                          <Button
                                            size="sm"
                                            className="h-8 text-xs"
                                            onClick={() => {
                                              const amountInput = document.getElementById(`pay-amount-${booking.id}`) as HTMLInputElement;
                                              const amount = Number(amountInput.value);
                                              if (amount > 0) {
                                                bookingService.addPayment(booking.id, { amount, method: 'CASH' })
                                                  .then(() => {
                                                    toast.success('Payment recorded');
                                                    queryClient.invalidateQueries({ queryKey: ['customer-details'] });
                                                    queryClient.invalidateQueries({ queryKey: ['customers'] });
                                                  })
                                                  .catch(() => toast.error('Failed to record payment'));
                                              }
                                            }}
                                          >
                                            Confirm
                                          </Button>
                                          <Button variant="ghost" size="sm" className="h-8 text-xs">{t('application.customer.cancel')}</Button>
                                        </div>
                                      </div>
                                    </div>
                                  </PopoverContent>
                                </Popover>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </div>

              <DialogFooter className="p-4 border-t border-border bg-muted/20">
                <Button variant="outline" onClick={() => setIsDashboardOpen(false)}>{t('application.customer.close_dashboard')}</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
