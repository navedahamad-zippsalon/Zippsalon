import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { adminService } from '@/services/admin.service'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { Store, Plus, MapPin, Phone, Mail, Edit, ChevronLeft, ChevronRight, ArrowUpDown, Trash2, GitBranch } from 'lucide-react'
import { AdminFilterPanel } from '@/components/admin/AdminFilterPanel'
import type { SalonAdminFilters } from '@/types/admin-filters'
import { useSalonBranchFilter } from '@/hooks/useSalonBranchFilter'
import { useBranchAccess } from '@/components/PermissionGuard'
import { useAuthStore } from '@/store/useAuthStore'
import { useLanguage } from '@/i18n/useLanguage'
import { hasTranslation } from '@/i18n/i18n'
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

export default function SalonsList() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { language, t } = useLanguage()
  const user = useAuthStore((state) => state.user)
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const isAdmin = user?.roles.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)) ?? false
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [filters, setFilters] = useState<SalonAdminFilters>({})
  const [isExporting, setIsExporting] = useState(false)
  const { vendorOptions, isVendorsLoading, salonOptions, isSalonsLoading, branchOptions, isBranchesLoading } = useSalonBranchFilter(filters.salonId, filters.vendorId)
  const [sorting, setSorting] = useState<SortingState>([{ id: 'createdAt', desc: true }])

  const currentSort = sorting[0]

  const { data, isLoading } = useQuery({
    queryKey: ['salons', page, debouncedSearch, currentSort?.id, currentSort?.desc, 'only_head_offices', filters],
    queryFn: () => adminService.getAllSalons({
      page,
      limit: 10,
      search: debouncedSearch,
      sortBy: currentSort?.id || 'createdAt',
      sortOrder: currentSort?.desc ? 'desc' : 'asc',
      filter: 'only_head_offices',
      ...filters,
    })
  })

  const updateFilters = (next: SalonAdminFilters, searchValue = search) => {
    setFilters(next)
    setSearch(searchValue)
    setDebouncedSearch(searchValue.trim())
    setPage(1)
  }
  const exportSalons = async () => {
    setIsExporting(true)
    try { await adminService.exportSalons({ ...filters, search: debouncedSearch }); toast.success(t('modules.salon.exported')) }
    catch (err: any) {
      const key = err.response?.data?.messageKey
      toast.error(key && hasTranslation(language, key) ? t(key) : language === 'en' ? err.response?.data?.message || err.message || t('modules.salon.export_failed') : t('modules.salon.export_failed'))
    }
    finally { setIsExporting(false) }
  }

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string, isActive: boolean }) => adminService.updateSalon(id, { isActive }),
    onSuccess: () => {
      toast.success(t('modules.salon.status_updated'))
      queryClient.invalidateQueries({ queryKey: ['salons'] })
    },
    onError: (err: any) => {
      toast.error(language === 'en' && err.response?.data?.message ? err.response.data.message : t('modules.salon.save_error'))
    }
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminService.deleteSalon(id),
    onSuccess: () => {
      toast.success(t('modules.salon.deleted'))
      queryClient.invalidateQueries({ queryKey: ['salons'] })
    },
    onError: (err: any) => {
      toast.error(language === 'en' && err.response?.data?.message ? err.response.data.message : t('modules.salon.save_error'))
    }
  })

  const [deleteAlert, setDeleteAlert] = useState<{isOpen: boolean, id: string | null}>({isOpen: false, id: null})
  const [toggleAlert, setToggleAlert] = useState<{isOpen: boolean, id: string | null, newStatus: boolean}>({isOpen: false, id: null, newStatus: false})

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
            {t('modules.salon.name')}
            <ArrowUpDown className="ml-2 h-4 w-4" />
          </Button>
        )
      },
      cell: ({ row }: any) => (
        <div>
          <p className="font-medium text-foreground">{row.original.name}</p>
          <p className="text-xs text-muted-foreground truncate max-w-[200px]">{row.original.description}</p>
        </div>
      )
    },
    {
      accessorKey: 'owner.firstName',
      id: 'owner.firstName', // Use dot notation for backend nested sorting mapping
      header: ({ column }: any) => {
        return (
          <Button
            variant="ghost"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            className="-ml-4 hover:bg-transparent"
          >
            {t('modules.salon.owner')}
            <ArrowUpDown className="ml-2 h-4 w-4" />
          </Button>
        )
      },
      cell: ({ row }: any) => {
        const owner = row.original.owner
        return (
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center text-primary text-xs font-bold uppercase">
                {owner?.firstName?.[0] || 'O'}
              </div>
              <p className="font-medium text-foreground">{owner?.firstName} {owner?.lastName}</p>
            </div>
            <p className="text-xs text-muted-foreground flex items-center gap-1"><Mail className="h-3 w-3" /> {owner?.email}</p>
          </div>
        )
      }
    },
    {
      id: 'contact',
      header: t('modules.salon.contact_address'),
      cell: ({ row }: any) => {
        const salon = row.original
        return (
          <div>
            {salon.address && (
              <p className="text-xs text-muted-foreground flex items-center gap-1 mb-1">
                <MapPin className="h-3 w-3" /> {salon.address.city}, {salon.address.state}
              </p>
            )}
            {salon.contacts?.[0] && (
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Phone className="h-3 w-3" /> {salon.contacts[0].countryCode} {salon.contacts[0].phone}
              </p>
            )}
          </div>
        )
      }
    },
    {
      accessorKey: 'isActive',
      header: ({ column }: any) => {
        return (
          <div className="text-center">
            <Button
              variant="ghost"
              onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
              className="hover:bg-transparent"
            >
              {t('modules.salon.status_label')}
              <ArrowUpDown className="ml-2 h-4 w-4" />
            </Button>
          </div>
        )
      },
      cell: ({ row }: any) => {
        const isActive = row.getValue('isActive')
        return (
          <div className="text-center">
            <button
              onClick={() => handleToggleStatus(row.original.id, isActive)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors hover:opacity-80 ${isActive ? 'bg-green-500/10 text-green-500 hover:bg-red-500/10 hover:text-red-500' : 'bg-red-500/10 text-red-500 hover:bg-green-500/10 hover:text-green-500'}`}
              title={isActive ? t('modules.salon.deactivate') : t('modules.salon.activate')}
            >
              {isActive ? t('modules.salon.active') : t('modules.salon.inactive')}
            </button>
          </div>
        )
      }
    },
    {
      id: 'actions',
      header: () => <div className="text-center">{t('modules.salon.actions')}</div>,
      cell: ({ row }: any) => (
        <div className="text-center flex justify-center gap-1">
          {hasBranchAccess && <Button variant="ghost" size="icon" title={t('modules.salon.view_branches')} onClick={() => navigate(`/branch?parentId=${row.original.id}`)}>
            <GitBranch className="h-4 w-4 text-muted-foreground hover:text-blue-500" />
          </Button>}
          <Button variant="ghost" size="icon" onClick={() => navigate(`/salons/${row.original.id}/edit`)}>
            <Edit className="h-4 w-4 text-muted-foreground hover:text-primary" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => handleDelete(row.original.id)}>
            <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
          </Button>
        </div>
      )
    }
  ], [navigate, t, hasBranchAccess])

  const table = useReactTable({
    data: data?.salons || [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    onSortingChange: setSorting,
    state: {
      sorting,
    },
    manualSorting: true, // Server-side sorting
  })

  return (
    <div className="p-8 max-w-7xl mx-auto animate-in fade-in duration-500">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
            <Store className="h-8 w-8 text-primary" />
            {t('modules.salon.title')}
          </h1>
          <p className="text-muted-foreground mt-2">{t('modules.salon.description')}</p>
        </div>
        <Button onClick={() => navigate('/salons/new')} className="shadow-lg shadow-primary/20">
          <Plus className="h-4 w-4 mr-2" />
          {t('modules.salon.create')}
        </Button>
      </div>

      <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden flex flex-col">
        <div className="px-4 pb-4 border-b border-border bg-muted/20">
          <AdminFilterPanel module="salons" filters={filters} onChange={updateFilters} onClear={() => updateFilters({}, '')} deferApply onApplyFilters={(next, nextSearch) => updateFilters(next as SalonAdminFilters, nextSearch)} search={search} onSearchChange={setSearch} searchPlaceholder={t('modules.salon.search')} showCountry showCity showVendor={Boolean(isAdmin)} vendorOptions={vendorOptions} isVendorsLoading={isVendorsLoading}
            salonOptions={salonOptions} isSalonsLoading={isSalonsLoading} branchOptions={branchOptions} isBranchesLoading={isBranchesLoading}
            statusOptions={[{ value: 'ACTIVE', label: t('modules.salon.active') }, { value: 'INACTIVE', label: t('modules.salon.inactive') }]}
            exporting={isExporting} onExport={exportSalons} />
        </div>

        <div className="flex-1 overflow-auto">
          <Table>
            <TableHeader className="bg-muted/50">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    return (
                      <TableHead key={header.id} className="py-3">
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                      </TableHead>
                    )
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-32 text-center text-muted-foreground">
                    <div className="flex items-center justify-center gap-2">
                      <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                      {t('modules.salon.loading')}
                    </div>
                  </TableCell>
                </TableRow>
              ) : table.getRowModel().rows?.length ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() && "selected"}
                    className="hover:bg-muted/50 transition-colors"
                  >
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
                    {t('modules.salon.empty')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination Controls */}
        {data && data.totalPages > 1 && (
          <div className="p-4 border-t border-border bg-muted/10 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {t('modules.salon.pagination', undefined, { start: (page - 1) * data.limit + 1, end: Math.min(page * data.limit, data.total), total: data.total })}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => setPage(p => p - 1)}
              >
                <ChevronLeft className="h-4 w-4 mr-1" /> {t('modules.salon.previous')}
              </Button>
              <div className="text-sm font-medium px-2">{t('modules.salon.page_of', undefined, { page, pages: data.totalPages })}</div>
              <Button
                variant="outline"
                size="sm"
                disabled={page === data.totalPages}
                onClick={() => setPage(p => p + 1)}
              >
                {t('modules.salon.next')} <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>

      <AlertDialog open={toggleAlert.isOpen} onOpenChange={(isOpen) => !isOpen && setToggleAlert({ isOpen: false, id: null, newStatus: false })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('modules.salon.status_confirm_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('modules.salon.status_confirm', undefined, {
                status: toggleAlert.newStatus ? t('modules.salon.active') : t('modules.salon.inactive'),
                impact: t(toggleAlert.newStatus ? 'modules.salon.visible_impact' : 'modules.salon.hidden_impact'),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={toggleMutation.isPending}>{t('modules.salon.cancel')}</AlertDialogCancel>
            <AlertDialogAction 
              onClick={(e) => { e.preventDefault(); confirmToggleStatus(); }} 
              disabled={toggleMutation.isPending}
              className={toggleAlert.newStatus ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}
            >
              {toggleMutation.isPending ? t('modules.salon.updating') : t('modules.salon.mark_as', undefined, { status: toggleAlert.newStatus ? t('modules.salon.active') : t('modules.salon.inactive') })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteAlert.isOpen} onOpenChange={(isOpen) => !isOpen && setDeleteAlert({ isOpen: false, id: null })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-red-600 flex items-center gap-2">
              <Trash2 className="h-5 w-5" /> {t('modules.salon.delete_title')}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-foreground mt-2">
              {t('modules.salon.delete_confirm_detailed')}
              <ul className="list-disc pl-5 mt-2 space-y-1 text-muted-foreground">
                <li>{t('modules.salon.cannot_undo')}</li>
                <li>{t('modules.salon.contacts_addresses_images_removed')}</li>
                <li>{t('modules.salon.vendor_access_revoked')}</li>
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel disabled={deleteMutation.isPending}>{t('modules.salon.cancel')}</AlertDialogCancel>
            <AlertDialogAction 
              onClick={(e) => { e.preventDefault(); confirmDelete(); }} 
              disabled={deleteMutation.isPending}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {deleteMutation.isPending ? t('modules.salon.deleting') : t('modules.salon.yes_delete_salon')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
