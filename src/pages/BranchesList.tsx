import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { adminService } from '@/services/admin.service'
import { useAuthStore } from '@/store/useAuthStore'
import { userService } from '@/services/user.service'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import {
  GitBranch,
  Plus,
  MapPin,
  Phone,
  Edit,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Trash2,
  Building2,
  Filter
} from 'lucide-react'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type SortingState,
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from '@/lib/utils'
import { AdminFilterPanel } from '@/components/admin/AdminFilterPanel'
import type { AdminListFilters } from '@/types/admin-filters'
import { useSalonBranchFilter } from '@/hooks/useSalonBranchFilter'
import { useLanguage } from '@/i18n/useLanguage'
import { hasTranslation } from '@/i18n/i18n'
import { usePermissionContext } from '@/components/PermissionGuard'

export default function BranchesList() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { language, t } = useLanguage()
  const { user } = useAuthStore()
  const { hasPermission } = usePermissionContext()
  const isAdmin = user?.roles.includes('ADMIN') || user?.roles.includes('SUPER_ADMIN')
  const isVendor = user?.roles.includes('VENDOR')
  const canCreateBranch = Boolean(isAdmin || hasPermission('branch.create'))
  const canEditBranch = Boolean(isAdmin || hasPermission('branch.edit'))
  const canDeleteBranch = Boolean(isAdmin || hasPermission('branch.delete'))
  const [searchParams, setSearchParams] = useSearchParams()

  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [filters, setFilters] = useState<AdminListFilters>({})
  const [isExporting, setIsExporting] = useState(false)
  const { vendorOptions, isVendorsLoading, salonOptions, isSalonsLoading, branchOptions, isBranchesLoading } = useSalonBranchFilter(filters.salonId, filters.vendorId)
  const [sorting, setSorting] = useState<SortingState>([{ id: 'createdAt', desc: true }])
  const [selectedParentId, setSelectedParentId] = useState<string>(searchParams.get('parentId') || 'all')

  const currentSort = sorting[0]

  // If Vendor or Admin, we can filter
  const parentIdFilter = (isAdmin || isVendor)
    ? (selectedParentId === 'all' ? undefined : selectedParentId)
    : user?.salonId

  const { data, isLoading } = useQuery({
    queryKey: ['branches', page, debouncedSearch, currentSort?.id, currentSort?.desc, parentIdFilter, filters],
    queryFn: () => adminService.getAllSalons({
      page,
      limit: 10,
      search: debouncedSearch,
      sortBy: currentSort?.id || 'createdAt',
      sortOrder: currentSort?.desc ? 'desc' : 'asc',
      parentId: parentIdFilter,
      filter: 'only_branches',
      ...filters,
    })
  })

  const updateFilters = (next: AdminListFilters, searchValue = search) => {
    setFilters(next)
    setSearch(searchValue)
    setDebouncedSearch(searchValue.trim())
    setPage(1)
  }
  const exportBranches = async () => {
    setIsExporting(true)
    try { await adminService.exportSalons({ ...filters, search: debouncedSearch, vendorId: parentIdFilter }); toast.success(t('modules.branch.exported')) }
    catch (err: any) {
      const key = err.response?.data?.messageKey
      toast.error(key && hasTranslation(language, key) ? t(key) : language === 'en' ? err.response?.data?.message || err.message || t('modules.branch.export_failed') : t('modules.branch.export_failed'))
    }
    finally { setIsExporting(false) }
  }

  // Fetch head offices for filter (Admins/Vendors)
  const { data: headOffices } = useQuery({
    queryKey: ['head-offices-filter', isAdmin, isVendor],
    queryFn: async () => {
      if (isAdmin) return adminService.getAllSalons({ limit: 100, filter: 'only_head_offices' });
      if (isVendor) {
        const res = await userService.getAllMySalons();
        return { salons: res.filter((s: any) => !s.parentId) };
      }
      return { salons: [] };
    },
    enabled: isAdmin || isVendor
  })

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string, isActive: boolean }) => adminService.updateSalon(id, { isActive }),
    onSuccess: () => {
      toast.success(t('modules.branch.status_updated'))
      queryClient.invalidateQueries({ queryKey: ['branches'] })
      queryClient.invalidateQueries({ queryKey: ['admin-filter-branches'] })
      queryClient.invalidateQueries({ queryKey: ['staff-assignment-branches'] })
    },
    onError: (err: any) => {
      const key = err.response?.data?.messageKey
      toast.error(key && hasTranslation(language, key) ? t(key) : err.response?.data?.message || t('modules.branch.save_error'))
    }
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminService.deleteSalon(id),
    onSuccess: () => {
      toast.success(t('modules.branch.deleted'))
      queryClient.invalidateQueries({ queryKey: ['branches'] })
      queryClient.invalidateQueries({ queryKey: ['admin-filter-branches'] })
      queryClient.invalidateQueries({ queryKey: ['staff-assignment-branches'] })
    },
    onError: (err: any) => {
      const key = err.response?.data?.messageKey
      toast.error(key && hasTranslation(language, key) ? t(key) : err.response?.data?.message || t('modules.branch.save_error'))
    }
  })

  const [deleteAlert, setDeleteAlert] = useState<{ isOpen: boolean, id: string | null }>({ isOpen: false, id: null })
  const [toggleAlert, setToggleAlert] = useState<{ isOpen: boolean, id: string | null, newStatus: boolean }>({ isOpen: false, id: null, newStatus: false })

  const handleToggleStatus = (id: string, currentStatus: boolean) => {
    setToggleAlert({ isOpen: true, id, newStatus: !currentStatus })
  }

  const confirmToggleStatus = () => {
    if (toggleAlert.id !== null) {
      toggleMutation.mutate({ id: toggleAlert.id, isActive: toggleAlert.newStatus })
      setToggleAlert({ isOpen: false, id: null, newStatus: false })
    }
  }

  const handleDelete = (id: string) => {
    setDeleteAlert({ isOpen: true, id })
  }

  const confirmDelete = () => {
    if (deleteAlert.id) {
      deleteMutation.mutate(deleteAlert.id)
      setDeleteAlert({ isOpen: false, id: null })
    }
  }

  const columns = useMemo(() => [
    {
      accessorKey: 'name',
      header: ({ column }: any) => {
        return (
          <Button
            variant="ghost"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            className="-ml-4 hover:bg-transparent"
          >
            {t('modules.branch.name')}
            <ArrowUpDown className="ml-2 h-4 w-4" />
          </Button>
        )
      },
      cell: ({ row }: any) => (
        <div>
          <p className="font-medium text-foreground">{row.original.name}</p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <Badge variant="outline" className="text-[10px] h-4 px-1 flex items-center gap-1">
              <Building2 className="h-2.5 w-2.5" />
              {row.original.parent?.name || t('modules.branch.head_office')}
            </Badge>
          </div>
        </div>
      )
    },
    {
      accessorKey: 'owner.firstName',
      id: 'owner.firstName',
      header: ({ column }: any) => {
        return (
          <Button
            variant="ghost"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            className="-ml-4 hover:bg-transparent"
          >
            {t('modules.branch.admin')}
            <ArrowUpDown className="ml-2 h-4 w-4" />
          </Button>
        )
      },
      cell: ({ row }: any) => {
        const owner = row.original.owner
        return (
          <div>
            <p className="font-medium text-foreground">{owner?.firstName} {owner?.lastName}</p>
            <p className="text-xs text-muted-foreground">{owner?.email}</p>
          </div>
        )
      }
    },
    {
      id: 'location',
      header: t('modules.branch.location'),
      cell: ({ row }: any) => {
        const salon = row.original
        return (
          <div className="space-y-1">
            {salon.address && (
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <MapPin className="h-3 w-3" /> {salon.address.city}, {salon.address.state}
              </p>
            )}
            {salon.contacts?.[0] && (
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Phone className="h-3 w-3" /> {salon.contacts[0].phone}
              </p>
            )}
          </div>
        )
      }
    },
    {
      accessorKey: 'isActive',
      header: () => <div className="text-center">{t('modules.branch.status_label')}</div>,
      cell: ({ row }: any) => {
        const isActive = row.getValue('isActive')
        return (
          <div className="text-center">
            {canEditBranch && <button
              onClick={() => handleToggleStatus(row.original.id, isActive)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors hover:opacity-80 ${isActive ? 'bg-green-500/10 text-green-500 hover:bg-red-500/10 hover:text-red-500' : 'bg-red-500/10 text-red-500 hover:bg-green-500/10 hover:text-green-500'}`}
            >
              {isActive ? t('modules.branch.active') : t('modules.branch.inactive')}
            </button>}
          </div>
        )
      }
    },
    {
      id: 'actions',
      header: () => <div className="text-center">{t('modules.branch.actions')}</div>,
      cell: ({ row }: any) => (
        <div className="text-center flex justify-center gap-1">
          {canEditBranch && <Button variant="ghost" size="icon" onClick={() => navigate(`/branch/${row.original.id}/edit`)}>
            <Edit className="h-4 w-4 text-muted-foreground hover:text-primary" />
          </Button>}
          {canDeleteBranch && <Button variant="ghost" size="icon" onClick={() => handleDelete(row.original.id)}>
            <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
          </Button>}
        </div>
      )
    }
  ], [navigate, t, canEditBranch, canDeleteBranch])

  const table = useReactTable({
    data: data?.salons || [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    onSortingChange: setSorting,
    state: {
      sorting,
    },
    manualSorting: true,
  })

  const handleParentFilterChange = (val: string) => {
    setSelectedParentId(val)
    setPage(1)
    if (val === 'all') {
      searchParams.delete('parentId')
    } else {
      searchParams.set('parentId', val)
    }
    setSearchParams(searchParams)
  }

  return (
    <div className="p-8 max-w-7xl mx-auto animate-in fade-in duration-500">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
            <GitBranch className="h-8 w-8 text-primary" />
            {t('modules.branch.title')}
          </h1>
          <p className="text-muted-foreground mt-2">
            {t('modules.branch.description')}
          </p>
        </div>
        {canCreateBranch && <Button onClick={() => navigate('/branch/new')} className="shadow-lg shadow-primary/20">
          <Plus className="h-4 w-4 mr-2" />
          {t('modules.branch.create')}
        </Button>}
      </div>

      <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="p-4 border-b border-border bg-muted/20 flex flex-wrap gap-4 items-center">
          {(isAdmin || isVendor) && (
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <Select value={selectedParentId} onValueChange={handleParentFilterChange}>
                <SelectTrigger className="w-[200px]">
                  <SelectValue placeholder={t('modules.branch.head_offices')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('modules.branch.head_offices')}</SelectItem>
                  {headOffices?.salons?.map((h: any) => (
                    <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <div className="px-4 pb-4 border-b border-border bg-muted/20">
          <AdminFilterPanel module="branches" filters={filters} onChange={updateFilters} onClear={() => updateFilters({}, '')} deferApply onApplyFilters={(next, nextSearch) => updateFilters(next as AdminListFilters, nextSearch)} search={search} onSearchChange={setSearch} searchPlaceholder={t('modules.branch.search')} showCountry={false} showCity={false} showVendor={Boolean(isAdmin)} vendorOptions={vendorOptions} isVendorsLoading={isVendorsLoading}
            salonOptions={salonOptions} isSalonsLoading={isSalonsLoading} branchOptions={branchOptions} isBranchesLoading={isBranchesLoading}
            statusOptions={[{ value: 'ACTIVE', label: t('modules.branch.active') }, { value: 'INACTIVE', label: t('modules.branch.inactive') }]}
            exporting={isExporting} onExport={exportBranches} />
        </div>

        <div className="flex-1 overflow-auto">
          <Table>
            <TableHeader className="bg-muted/50">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id} className="py-3">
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
                    <div className="flex items-center justify-center gap-2">
                      <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                      {t('modules.branch.loading')}
                    </div>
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
                    {t('modules.branch.empty')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {data && data.totalPages > 1 && (
          <div className="p-4 border-t border-border bg-muted/10 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {t('modules.branch.pagination_branches', undefined, { start: (page - 1) * data.limit + 1, end: Math.min(page * data.limit, data.total), total: data.total })}
            </p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>
                <ChevronLeft className="h-4 w-4 mr-1" /> {t('modules.salon.previous')}
              </Button>
              <div className="text-sm font-medium px-2">{t('modules.salon.page_of', undefined, { page, pages: data.totalPages })}</div>
              <Button variant="outline" size="sm" disabled={page === data.totalPages} onClick={() => setPage(p => p + 1)}>
                {t('modules.salon.next')} <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Alerts */}
      <AlertDialog open={toggleAlert.isOpen} onOpenChange={(isOpen) => !isOpen && setToggleAlert({ isOpen: false, id: null, newStatus: false })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('modules.branch.status_confirm_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('modules.branch.status_confirm', undefined, { status: toggleAlert.newStatus ? t('modules.branch.active') : t('modules.branch.inactive') })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={toggleMutation.isPending}>{t('modules.branch.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); confirmToggleStatus(); }} disabled={toggleMutation.isPending} className={toggleAlert.newStatus ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}>
              {toggleMutation.isPending ? t('modules.branch.updating') : t('modules.branch.mark_as', undefined, { status: toggleAlert.newStatus ? t('modules.branch.active') : t('modules.branch.inactive') })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteAlert.isOpen} onOpenChange={(isOpen) => !isOpen && setDeleteAlert({ isOpen: false, id: null })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-red-600 flex items-center gap-2">
              <Trash2 className="h-5 w-5" /> {t('modules.branch.delete_title')}
            </AlertDialogTitle>
            <AlertDialogDescription className="mt-2 text-foreground">
              {t('modules.branch.delete_confirm_detailed')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>{t('modules.branch.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); confirmDelete(); }} disabled={deleteMutation.isPending} className="bg-red-600 hover:bg-red-700">
              {deleteMutation.isPending ? t('modules.branch.deleting') : t('modules.branch.yes_delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function Badge({ children, className, variant = 'default' }: { children: React.ReactNode, className?: string, variant?: 'default' | 'outline' | 'secondary' }) {
  const variants = {
    default: 'bg-primary text-primary-foreground',
    outline: 'border border-border text-foreground',
    secondary: 'bg-secondary text-secondary-foreground'
  }
  return (
    <span className={cn("px-2 py-0.5 rounded text-xs font-medium", variants[variant], className)}>
      {children}
    </span>
  )
}
