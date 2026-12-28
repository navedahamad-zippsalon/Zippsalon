import { useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import { Edit, Grid2X2, List, Loader2, Plus, Search, Warehouse } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { inventoryService } from '@/services/inventory.service'
import { useAuthStore } from '@/store/useAuthStore'
import { adminService } from '@/services/admin.service'
import { userService } from '@/services/user.service'
import type { InventoryFilters, InventoryStats, InventoryStock, Product, ProductPayload, ProductVariant } from '@/types/inventory'
import { EnhancedProductForm, EnhancedProductDetails, ProductCard } from '@/components/inventory'
import { usePermissionContext } from '@/components/PermissionGuard'
import SearchableSelect from '@/components/filters/SearchableSelect'
import { InventoryPagination } from '@/components/inventory/InventoryPagination'
import { labelForUnit, unitsForCategory } from '@/lib/inventory-units'
import InventoryAnalytics from '@/components/inventory/InventoryAnalytics'
import InventoryWhatsAppReportSettings from '@/components/inventory/InventoryWhatsAppReportSettings'
import InventoryLowStockAlerts from '@/components/inventory/InventoryLowStockAlerts'
import InventoryLowStockNotificationSettings from '@/components/inventory/InventoryLowStockNotificationSettings'
import { inventoryReportService } from '@/services/inventory-report.service'

const money = (value: unknown) => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const statsDefault: InventoryStats = { totalProducts: 0, activeProducts: 0, pendingListings: 0, totalVendors: 0, totalSalons: 0, totalStock: 0, lowStock: 0, outOfStock: 0 }
const emptyVariant: ProductVariant = { name: '', sku: '', barcode: '', costPrice: 0, mrp: 0, sellingPrice: 0, stock: 0, reorderLevel: 0, automaticConsumptionEnabled: false, lowStockNotificationsEnabled: true }
const emptyProduct: ProductPayload = { name: '', description: '', shortDescription: '', categoryId: '', brandId: '', productType: 'RETAIL', gstRate: 0, hsnCode: '', variants: [{ ...emptyVariant }], salonId: '', branchId: '', openingStock: 0, reorderLevel: 0, status: 'DRAFT', listingStatus: 'PENDING' }

type SalonOption = { id: string; name: string; city?: string; parentId?: string | null }

function salonOptions(value: unknown): SalonOption[] {
  const source = Array.isArray(value) ? value : (value as { salons?: unknown[]; items?: unknown[]; data?: unknown[] } | undefined)?.salons || (value as { items?: unknown[] } | undefined)?.items || (value as { data?: unknown[] } | undefined)?.data || []
  return source.flatMap((item: any) => {
    const salon = { ...item, parentId: item.parentId || item.parentSalonId || item.headOfficeId || null }
    const branches = Array.isArray(item.branches) ? item.branches.map((branch: any) => ({ ...branch, parentId: branch.parentId || branch.parentSalonId || branch.headOfficeId || item.id })) : []
    return [salon, ...branches]
  }).filter((salon: SalonOption) => Boolean(salon.id && salon.name))
}

function productPayload(form: ProductPayload, hasBranchAccess: boolean, isEditing = false): ProductPayload {
  return {
    name: form.name.trim(),
    description: form.description?.trim() || undefined,
    shortDescription: form.shortDescription?.trim() || undefined,
    categoryId: form.categoryId,
    brandId: form.brandId || undefined,
    productType: form.productType,
    gstRate: Number(form.gstRate),
    hsnCode: form.hsnCode?.trim() || undefined,
    salonId: form.salonId,
    ...(hasBranchAccess && form.branchId ? { branchId: form.branchId } : {}),
    supplier: form.supplier?.trim() || undefined,
    expiryDate: form.expiryDate || undefined,
    status: form.status,
    ...(!isEditing ? { listingStatus: form.listingStatus || 'PENDING' } : {}),
    images: form.images?.map((image, index) => ({
      id: image.id,
      url: image.url,
      altText: image.altText,
      sortOrder: image.sortOrder ?? index,
      isPrimary: image.isPrimary ?? (index === 0),
    })),
    variants: form.variants.map((variant) => ({
      id: variant.id,
      name: variant.name.trim(),
      sku: variant.sku.trim(),
      barcode: variant.barcode?.trim() || undefined,
      costPrice: Number(variant.costPrice || 0),
      mrp: Number(variant.mrp || 0),
      sellingPrice: Number(variant.sellingPrice || 0),
      unitCategory: variant.unitCategory,
      baseUnit: variant.baseUnit,
      purchaseUnit: variant.purchaseUnit,
      stockUnit: variant.stockUnit,
      packageSize: variant.packageSize === undefined || variant.packageSize === null ? undefined : Number(variant.packageSize),
      customUnitName: variant.customUnitName,
      defaultConsumptionQuantity: variant.automaticConsumptionEnabled && variant.defaultConsumptionQuantity != null ? Number(variant.defaultConsumptionQuantity) : undefined,
      defaultConsumptionUnit: variant.automaticConsumptionEnabled ? variant.defaultConsumptionUnit : undefined,
      ...(!isEditing ? { stock: Number(variant.stock || 0) } : {}),
      reorderLevel: Number(variant.reorderLevel || 0),
    })),
  }
}

function ErrorText({ error }: { error: unknown }) {
  const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message
  return <p className="text-sm text-red-600">{message || 'Unable to load inventory data.'}</p>
}

export default function Inventory() {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const { hasPermission, hasModuleAccess } = usePermissionContext()
  const hasBranchAccess = hasModuleAccess('branches')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [categoryFilter, setCategoryFilter] = useState('')
  const [categoryFilterLabel, setCategoryFilterLabel] = useState('')
  const [productTypeFilter, setProductTypeFilter] = useState('')
  const [stockStatus, setStockStatus] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortBy, setSortBy] = useState('')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')
  const [viewMode, setViewMode] = useState<'list' | 'card'>('list')
  const [adminSalonFilter, setAdminSalonFilter] = useState('')
  const [adminBranchFilter, setAdminBranchFilter] = useState('')
  const [form, setForm] = useState<ProductPayload>(emptyProduct)
  const [formError, setFormError] = useState('')
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [editingId, setEditingId] = useState<string | null>(null)
  const [brandName, setBrandName] = useState('')
  const isDashboard = location.pathname === '/inventory'
  const isForm = location.pathname.endsWith('/new') || location.pathname.endsWith('/edit')
  const isDetails = /^\/inventory\/my-products\/[^/]+$/.test(location.pathname) || /^\/inventory\/products\/[^/]+$/.test(location.pathname)
  const pathSegments = location.pathname.split('/').filter(Boolean)
  const lastPathSegment = pathSegments[pathSegments.length - 1] || ''
  const id = lastPathSegment === 'edit' ? pathSegments[pathSegments.length - 2] || '' : lastPathSegment
  const isAdminUser = user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)) ?? false
  const isVendorUser = user?.roles?.includes('VENDOR') ?? false
  const isAdmin = isAdminUser && (location.pathname.startsWith('/inventory/products') || location.pathname.startsWith('/inventory/categories') || location.pathname.startsWith('/inventory/brands') || location.pathname.startsWith('/inventory/stock') || location.pathname.startsWith('/inventory/reports') || isDashboard)
  const allowedSortFields = location.pathname === '/inventory/stock'
    ? ['name', 'quantity', 'createdAt', 'updatedAt']
    : isAdmin
      ? ['name', 'price', 'stock', 'sku', 'createdAt', 'updatedAt']
      : ['name', 'price', 'createdAt', 'updatedAt']
  const activeSortBy = allowedSortFields.includes(sortBy) ? sortBy : ''
  const stockNavigation = location.state as { inventoryStockId?: string; inventoryProductName?: string; salonId?: string; branchId?: string } | null
  useEffect(() => {
    if (location.pathname !== '/inventory/stock' || !stockNavigation?.inventoryStockId) return
    setSearch(stockNavigation.inventoryProductName || '')
    setAdminSalonFilter(stockNavigation.salonId || '')
    setAdminBranchFilter(stockNavigation.branchId || '')
    setPage(1)
  }, [location.key])
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])
  const filters: InventoryFilters = {
    search: debouncedSearch || undefined,
    page,
    limit,
    salonId: adminSalonFilter || undefined,
    ...(hasBranchAccess && adminBranchFilter ? { branchId: adminBranchFilter } : {}),
    categoryId: categoryFilter || undefined,
    productType: productTypeFilter || undefined,
    stockStatus: stockStatus || undefined,
    status: statusFilter && statusFilter !== 'PENDING' ? statusFilter : undefined,
    listingStatus: statusFilter === 'PENDING' ? 'PENDING' : undefined,
    startDate: dateFrom || undefined,
    endDate: dateTo || undefined,
    sortBy: activeSortBy || undefined,
    sortOrder: activeSortBy ? sortOrder : undefined,
  }
  const salonsQuery = useQuery({
    queryKey: ['inventory-salons', isAdminUser],
    queryFn: async () => isAdminUser
      ? (await adminService.getAllSalons({ limit: 100 })).salons
      : salonOptions(await userService.getAllMySalons()),
    enabled: isForm || ['/inventory/products', '/inventory/stock', '/inventory/reports', '/inventory'].includes(location.pathname),
  })
  const selectedSalon = isForm ? form.salonId : adminSalonFilter
  const branchesQuery = useQuery({
    queryKey: ['inventory-branches', isAdminUser, selectedSalon],
    queryFn: async () => {
      if (isAdminUser) {
        const result = await adminService.getAllSalons({ parentId: selectedSalon, limit: 100, filter: 'only_branches' })
        return result.salons
      }
      const salons = salonOptions(await userService.getAllMySalons())
      return salons.filter((salon: any) => salon.parentId === selectedSalon)
    },
    enabled: hasBranchAccess && (isForm || ['/inventory/products', '/inventory/stock', '/inventory/reports', '/inventory'].includes(location.pathname)) && Boolean(selectedSalon),
  })

  const productsQuery = useQuery({
    queryKey: [isAdmin ? 'admin-products' : 'vendor-products', filters],
    queryFn: ({ signal }) => isAdmin ? inventoryService.getAdminProducts(filters, signal) : inventoryService.getVendorProducts(filters, signal),
    enabled: ['/inventory/products', '/inventory/my-products'].includes(location.pathname) && search.trim() === debouncedSearch,
    placeholderData: keepPreviousData,
  })
  const productRows = useMemo(() => {
    const result = productsQuery.data as { data?: Product[]; meta?: { total?: number } } | undefined
    return (result?.data || []).map((product) => ({ ...product, variants: product.variants || [] }))
  }, [productsQuery.data])
  const formCategoriesQuery = useQuery({
    queryKey: ['inventory-categories'],
    queryFn: () => inventoryService.getCategories(),
    enabled: isForm,
  })

  const formBrandsQuery = useQuery({
    queryKey: ['inventory-brands'],
    queryFn: () => inventoryService.getBrands(),
    enabled: isForm,
  })
  const isEdit = location.pathname.endsWith('/edit')
  const detailQuery = useQuery({ queryKey: ['vendor-product', id], queryFn: () => isAdmin ? inventoryService.getAdminProduct(id) : inventoryService.getVendorProduct(id), enabled: (isDetails || isEdit) && Boolean(id) })
  const statsQuery = useQuery({
    queryKey: ['inventory-salon-stats', isAdminUser],
    queryFn: () => isAdminUser ? inventoryService.getSalonProductStats() : inventoryService.getVendorProductStats(),
    enabled: isDashboard,
  })
  const dashboardConsumptionQuery = useQuery({
    queryKey: ['inventory-dashboard-consumption'],
    queryFn: () => inventoryReportService.getConsumptionAnalytics({}),
    enabled: isDashboard,
  })
  const dashboardSalons = salonOptions(salonsQuery.data)
  const dashboardSalonId = adminSalonFilter
    || (!isAdminUser && !isVendorUser
      ? dashboardSalons.find((salon) => !salon.parentId)?.id || dashboardSalons[0]?.id
      : undefined)
  const stockQuery = useQuery({
    queryKey: ['inventory-stock', filters],
    queryFn: ({ signal }) => isVendorUser && !isAdminUser
      ? inventoryService.getVendorStockPage(filters, signal)
      : inventoryService.getSalonStockPage(filters, signal),
    enabled: location.pathname === '/inventory/stock' && search.trim() === debouncedSearch,
    placeholderData: keepPreviousData,
  })

  const categoriesQuery = useQuery({
    queryKey: ['inventory-categories'],
    queryFn: () => inventoryService.getCategories(),
    enabled: location.pathname === '/inventory/categories' && search.trim() === debouncedSearch,
  })

  const brandsQuery = useQuery({
    queryKey: ['inventory-brands'],
    queryFn: () => inventoryService.getBrands(),
    enabled: location.pathname === '/inventory/brands',
  })

  const reportRowsQuery = useQuery({
    queryKey: ['inventory-report-rows', isAdmin, filters],
    queryFn: ({ signal }) => isAdmin
      ? inventoryService.getAdminProducts(filters, signal)
      : inventoryService.getVendorProducts(filters, signal),
    enabled: location.pathname === '/inventory/reports' && search.trim() === debouncedSearch,
    placeholderData: keepPreviousData,
  })
  const analyticsCategoriesQuery = useQuery({
    queryKey: ['inventory-categories'],
    queryFn: () => inventoryService.getCategories(),
    enabled: location.pathname === '/inventory/reports',
  })

  const saveMutation = useMutation({
    mutationFn: async (payload: ProductPayload) => {
      const productId = editingId || (isEdit ? id : '')
      const isUpdating = Boolean(productId)
      const cleanedPayload = productPayload(payload, hasBranchAccess, isUpdating)
      const normalizedBrandName = brandName.trim()
      if (normalizedBrandName) {
        const matchingBrand = (formBrandsQuery.data || []).find((brand) => brand.name.trim().toLowerCase() === normalizedBrandName.toLowerCase())
        cleanedPayload.brandId = matchingBrand?.id || (await inventoryService.createBrand({ name: normalizedBrandName, isActive: true })).id
      }
      const saved = isUpdating
        ? await inventoryService.updateVendorProduct(productId, cleanedPayload)
        : await inventoryService.createVendorProduct(cleanedPayload)
      if (isUpdating && hasPermission('inventory.edit')) {
        const updatedProduct = await inventoryService.getVendorProduct(productId)
        await Promise.all(updatedProduct.variants.map(async (variant) => {
          const settings = payload.variants.find((item) => item.id === variant.id || item.sku.trim() === variant.sku)
          if (!variant.stockId || !settings?.defaultConsumptionQuantity || !settings.defaultConsumptionUnit) return
          await inventoryService.saveStockConsumptionSettings(variant.stockId, {
            defaultConsumptionQuantity: Number(settings.defaultConsumptionQuantity),
            defaultConsumptionUnit: settings.defaultConsumptionUnit,
            automaticConsumptionEnabled: Boolean(settings.automaticConsumptionEnabled),
            minimumStockThreshold: Number(settings.reorderLevel || 0),
          })
        }))
      }
      return saved
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['vendor-products'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-products'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-stock'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-salon-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-low-stock'] }),
      ])
      toast.success(isEdit ? 'Product updated successfully.' : 'Product created successfully.')
      setBrandName('')
      setFormErrors({})
      navigate('/inventory/my-products', { replace: true })
    },
    onError: (error: unknown) => setFormError(apiErrorMessage(error, 'Unable to save product.')),
  })
  const deleteMutation = useMutation({
    mutationFn: inventoryService.deleteVendorProduct,
    onSuccess: async () => {
      if (productRows.length === 1 && page > 1) setPage((current) => current - 1)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['vendor-products'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-products'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-stock'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-salon-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-low-stock'] }),
      ])
      toast.success('Product archived.')
    },
    onError: (error: unknown) => toast.error((error as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Unable to archive product.'),
  })

  useEffect(() => {
    const product = detailQuery.data as Product | undefined
    if (isEdit && product) {
      setEditingId(product.id)
      setBrandName(product.brand?.name || '')
      setForm({ ...emptyProduct, ...product, categoryId: product.category?.id || '', brandId: product.brand?.id || '', salonId: product.salon?.id || '', variants: product.variants || [{ ...emptyVariant }] })
    }
  }, [detailQuery.data, isEdit])

  const hasLoadedEditForm = Boolean(isEdit && editingId === id && form.name.trim())
  if (isForm) return <EnhancedProductForm
    form={form}
    setForm={setForm}
    hasBranchAccess={hasBranchAccess}
    error={formError || (formCategoriesQuery.error ? 'Unable to load categories. Please try again.' : '')}
    fieldErrors={formErrors}
    categories={formCategoriesQuery.data || []}
    brands={formBrandsQuery.data || []}
    brandName={brandName}
    setBrandName={(value) => { setBrandName(value); setFormError(''); setFormErrors({}) }}
    salons={salonOptions(salonsQuery.data).filter((salon) => !salon.parentId)}
    branches={salonOptions(branchesQuery.data)}
    saving={saveMutation.isPending}
    loadingProduct={isEdit && detailQuery.isLoading && !hasLoadedEditForm}
    productLoadError={isEdit && detailQuery.error && !hasLoadedEditForm ? apiErrorMessage(detailQuery.error, 'Unable to load this product.') : ''}
    categoriesLoading={formCategoriesQuery.isLoading}
    onRetryProduct={() => void detailQuery.refetch()}
    onSubmit={() => {
      const errors = validate(form, Boolean(editingId))
      setFormErrors(errors)
      setFormError(Object.keys(errors).length ? 'Please fix the highlighted fields.' : '')
      if (!Object.keys(errors).length) saveMutation.mutate(form)
    }}
    onBack={() => navigate('/inventory/my-products')}
    onFieldChange={() => { setFormError(''); setFormErrors({}) }}
    isEditing={isEdit || !!editingId}
  />
  if (isDetails) return <EnhancedProductDetails product={detailQuery.data as Product | undefined} loading={detailQuery.isLoading} error={Boolean(detailQuery.error)} readOnly={isAdmin} canEdit={hasPermission('inventory.edit')} canChangeStatus={hasPermission('inventory.edit')} canDelete={hasPermission('inventory.delete')} onEdit={() => navigate(`/inventory/my-products/${id}/edit`)} onBack={() => navigate(isAdmin ? '/inventory/products' : '/inventory/my-products')} onStatusChange={() => queryClient.invalidateQueries({ queryKey: ['vendor-product', id] })} onDelete={() => navigate('/inventory/my-products', { replace: true })} />
  if (location.pathname === '/inventory/settings') return <InventoryWhatsAppReportSettings />
  if (location.pathname === '/inventory/settings/notifications') return <InventoryLowStockNotificationSettings />
  if (isDashboard) return <InventoryDashboard
    stats={(statsQuery.data as InventoryStats | undefined) || statsDefault}
    loading={statsQuery.isLoading}
    error={Boolean(statsQuery.error)}
    consumedToday={dashboardConsumptionQuery.data?.productsConsumedToday}
    consumptionLoading={dashboardConsumptionQuery.isLoading}
    tabs={<InventoryTabs pathname={location.pathname} navigate={navigate} />}
    lowStockSalonId={dashboardSalonId}
    lowStockBranchId={adminBranchFilter || undefined}
    lowStockScopeReady={isAdminUser || isVendorUser || salonsQuery.isSuccess}
    lowStockScopeError={!isAdminUser && !isVendorUser && salonsQuery.isError}
    onRetrySalonScope={() => void salonsQuery.refetch()}
    canManageStock={hasPermission('inventory.edit')}
    onUpdateStock={(item) => navigate('/inventory/stock', { state: {
      inventoryStockId: item.id,
      inventoryProductName: item.variant?.product?.name || item.product?.name || item.variant?.name || '',
      salonId: item.salonId,
      branchId: item.branchId,
    } })}
  />
  if (location.pathname === '/inventory/categories') return <SimpleResources title="Categories" items={(categoriesQuery.data || []).map((item) => item.name)} loading={categoriesQuery.isLoading} error={Boolean(categoriesQuery.error)} />
  if (location.pathname === '/inventory/brands') return <SimpleResources title="Brands" items={(brandsQuery.data || []).map((item) => item.name)} loading={brandsQuery.isLoading} error={Boolean(brandsQuery.error)} />
  const locationFilters = <InventoryFiltersPanel hasBranchAccess={hasBranchAccess} salons={salonOptions(salonsQuery.data).filter((salon) => !salon.parentId)} branches={salonOptions(branchesQuery.data)} salonId={adminSalonFilter} branchId={adminBranchFilter} categoryId={categoryFilter} categoryLabel={categoryFilterLabel} productType={productTypeFilter} stockStatus={stockStatus} status={statusFilter} dateFrom={dateFrom} dateTo={dateTo} setSalonId={(value) => { setAdminSalonFilter(value); setAdminBranchFilter(''); setPage(1) }} setBranchId={(value) => { setAdminBranchFilter(value); setPage(1) }} setCategoryId={(value, label) => { setCategoryFilter(value); setCategoryFilterLabel(label || ''); setPage(1) }} setProductType={(value) => { setProductTypeFilter(value); setPage(1) }} setStockStatus={(value) => { setStockStatus(value); setPage(1) }} setStatus={(value) => { setStatusFilter(value); setPage(1) }} setDateFrom={(value) => { setDateFrom(value); setPage(1) }} setDateTo={(value) => { setDateTo(value); setPage(1) }} onClear={() => { setSearch(''); setAdminSalonFilter(''); setAdminBranchFilter(''); setCategoryFilter(''); setCategoryFilterLabel(''); setProductTypeFilter(''); setStockStatus(''); setStatusFilter(''); setDateFrom(''); setDateTo(''); setSortBy(''); setSortOrder('asc'); setPage(1) }} />
  const queryMeta = productsQuery.data as { meta?: { total?: number; pages?: number } } | undefined
  if (location.pathname === '/inventory/reports') return <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-8"><InventoryTabs pathname={location.pathname} navigate={navigate} /><InventoryAnalytics salonId={isAdmin ? adminSalonFilter || undefined : undefined} isAdmin={isAdmin} categories={analyticsCategoriesQuery.data || []} branches={[...new Map(salonOptions(salonsQuery.data).filter((salon) => salon.parentId).map((branch) => [branch.id, { id: branch.id, name: branch.name }])).values()]} /><details className="rounded-xl border p-4"><summary className="cursor-pointer font-medium">Product listing report</summary><div className="mt-4 space-y-4"><label className="block max-w-md text-sm font-medium">Search reports<div className="flex gap-2"><Input className="mt-1" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search product, SKU, or barcode" />{search && <Button type="button" variant="outline" className="mt-1" onClick={() => { setSearch(''); setPage(1) }}>Clear</Button>}</div></label>{locationFilters}<InventoryReportRows admin={isAdmin} rows={reportRowsQuery.data?.data || []} loading={reportRowsQuery.isLoading} fetching={reportRowsQuery.isFetching || search.trim() !== debouncedSearch} error={Boolean(reportRowsQuery.error)} onRetry={() => void reportRowsQuery.refetch()} page={page} pages={reportRowsQuery.data?.meta.pages || 1} total={reportRowsQuery.data?.meta.total || 0} limit={limit} setPage={setPage} setLimit={(value) => { setLimit(value); setPage(1) }} sortBy={activeSortBy} sortOrder={sortOrder} onSort={(value) => { setSortOrder(activeSortBy === value && sortOrder === 'asc' ? 'desc' : 'asc'); setSortBy(value); setPage(1) }} hasActiveFilters={Boolean(debouncedSearch || adminSalonFilter || adminBranchFilter || categoryFilter || productTypeFilter || stockStatus || statusFilter || dateFrom || dateTo)} onClearFilters={() => { setSearch(''); setAdminSalonFilter(''); setAdminBranchFilter(''); setCategoryFilter(''); setCategoryFilterLabel(''); setProductTypeFilter(''); setStockStatus(''); setStatusFilter(''); setDateFrom(''); setDateTo(''); setSortBy(''); setSortOrder('asc'); setPage(1) }} /></div></details></div>
  if (location.pathname === '/inventory/stock') {
    const stockPage = stockQuery.data as { data: InventoryStock[]; meta: { total: number; pages: number } } | undefined
    return <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-8"><InventoryTabs pathname={location.pathname} navigate={navigate} /><label className="block max-w-md text-sm font-medium">Search stock<div className="flex gap-2"><Input className="mt-1" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search product, SKU, or barcode" />{search && <Button type="button" variant="outline" className="mt-1" onClick={() => { setSearch(''); setPage(1) }}>Clear</Button>}</div></label>{locationFilters}<StockPage stock={stockPage?.data || []} loading={stockQuery.isLoading} isFetching={stockQuery.isFetching || search.trim() !== debouncedSearch} error={Boolean(stockQuery.error)} onRetry={() => void stockQuery.refetch()} page={page} pages={stockPage?.meta.pages || 1} total={stockPage?.meta.total || 0} limit={limit} setPage={setPage} setLimit={(value) => { setLimit(value); setPage(1) }} viewMode={viewMode} setViewMode={setViewMode} sortBy={activeSortBy} sortOrder={sortOrder} onSort={(value) => { setSortOrder(activeSortBy === value && sortOrder === 'asc' ? 'desc' : 'asc'); setSortBy(value); setPage(1) }} canManage={hasPermission('inventory.edit')} isVendor={isVendorUser} targetStockId={stockNavigation?.inventoryStockId} /></div>
  }
  return <ProductList admin={isAdmin} canCreate={!isAdmin && hasPermission('inventory.create')} canEdit={!isAdmin && hasPermission('inventory.edit')} canDelete={!isAdmin && hasPermission('inventory.delete')} deleting={deleteMutation.isPending} filters={<><InventoryTabs pathname={location.pathname} navigate={navigate} />{locationFilters}</>} hasActiveFilters={Boolean(debouncedSearch || adminSalonFilter || adminBranchFilter || categoryFilter || productTypeFilter || stockStatus || statusFilter || dateFrom || dateTo)} products={productRows} loading={productsQuery.isLoading} isFetching={productsQuery.isFetching || search.trim() !== debouncedSearch} error={Boolean(productsQuery.error)} retry={() => void productsQuery.refetch()} search={search} page={page} pages={queryMeta?.meta?.pages || 1} total={queryMeta?.meta?.total || 0} limit={limit} sortBy={activeSortBy} sortOrder={sortOrder} viewMode={viewMode} setViewMode={setViewMode} setSort={(value) => { setSortOrder(activeSortBy === value && sortOrder === 'asc' ? 'desc' : 'asc'); setSortBy(value); setPage(1) }} setLimit={(value) => { setLimit(value); setPage(1) }} setSearch={(value) => { setSearch(value); setPage(1) }} setPage={setPage} onAdd={() => { setEditingId(null); setBrandName(''); setFormError(''); setFormErrors({}); setForm({ ...emptyProduct, images: [], variants: [{ ...emptyVariant }] }); navigate('/inventory/my-products/new') }} onEdit={(product) => { setEditingId(product.id); setBrandName(product.brand?.name || ''); setFormError(''); setFormErrors({}); setForm({ ...emptyProduct, ...product, images: product.images || [], categoryId: product.category?.id || '', brandId: product.brand?.id || '', salonId: product.salon?.id || '', variants: product.variants }); navigate(`/inventory/my-products/${product.id}/edit`) }} onView={(product) => navigate(`${isAdmin ? '/inventory/products' : '/inventory/my-products'}/${product.id}`)} onDelete={(product) => deleteMutation.mutate(product.id)} />
}

function validate(form: ProductPayload, isEditing = false) {
  const errors: Record<string, string> = {}
  if (!form.name.trim()) errors.name = 'Product name is required.'
  if (!form.productType) errors.productType = 'Product type is required.'
  if (!form.categoryId) errors.categoryId = 'Category is required.'
  if (!Number.isFinite(Number(form.gstRate)) || Number(form.gstRate) < 0 || Number(form.gstRate) > 100) errors.gstRate = 'GST rate must be between 0 and 100.'
  if (!form.salonId) errors.salonId = 'Salon is required.'
  if (!form.variants.length) errors.variants = 'Add at least one product variant.'
  const skus = new Set<string>()
  for (const [index, variant] of form.variants.entries()) {
    if (!variant.sku.trim()) errors[`variants.${index}.sku`] = 'SKU is required.'
    if (variant.sku.trim() && skus.has(variant.sku.trim().toLowerCase())) errors[`variants.${index}.sku`] = 'Duplicate SKU not allowed.'
    skus.add(variant.sku.trim().toLowerCase())
    for (const [field, label] of [['costPrice', 'Purchase price'], ['mrp', 'MRP'], ['sellingPrice', 'Selling price']] as const) {
      const value = Number(variant[field])
      if (!Number.isFinite(value) || value < 0) errors[`variants.${index}.${field}`] = `${label} must be a valid non-negative amount.`
    }
    if ((variant.defaultConsumptionQuantity == null) !== (variant.defaultConsumptionUnit == null)) errors[`variants.${index}.consumption`] = 'Set both the default consumption quantity and unit, or leave both blank.'
    if (variant.defaultConsumptionQuantity != null && (!Number.isFinite(Number(variant.defaultConsumptionQuantity)) || Number(variant.defaultConsumptionQuantity) <= 0)) errors[`variants.${index}.consumption`] = 'Default consumption must be greater than zero.'
    if (variant.automaticConsumptionEnabled && (!variant.defaultConsumptionQuantity || !variant.defaultConsumptionUnit)) errors[`variants.${index}.consumption`] = 'Enter a default quantity and compatible unit to enable automatic consumption.'
    if (!Number.isFinite(Number(variant.reorderLevel || 0)) || Number(variant.reorderLevel || 0) < 0) errors[`variants.${index}.reorderLevel`] = 'Minimum stock alert must be zero or more.'
    if (!isEditing && (Number(variant.stock || 0) < 0 || !Number.isFinite(Number(variant.stock || 0)))) errors[`variants.${index}.stock`] = 'Available stock must be zero or more.'
    if (variant.unitCategory && variant.defaultConsumptionUnit) {
      const compatible = unitsForCategory(variant.unitCategory, true)
      const aliases: Record<string, string[]> = { WEIGHT: ['GRAM'], VOLUME: ['LITRE'], QUANTITY: ['PCS'] }
      if (![...compatible, ...(aliases[variant.unitCategory] || [])].includes(variant.defaultConsumptionUnit)) errors[`variants.${index}.consumption`] = 'Consumption unit must be compatible with the product stock unit.'
    }
    if ([variant.baseUnit, variant.purchaseUnit, variant.stockUnit, variant.defaultConsumptionUnit].includes('CUSTOM') && !variant.customUnitName?.trim()) errors[`variants.${index}.customUnitName`] = 'Enter a name for the custom unit.'
  }
  return errors
}

function apiErrorMessage(error: unknown, fallback: string) {
  const responseData = (error as { response?: { data?: { message?: string; errors?: unknown[] } } })?.response?.data
  const message = responseData?.message || (error instanceof Error ? error.message : fallback)
  const details = responseData?.errors?.map((item) => {
    if (typeof item === 'string') return item
    if (item && typeof item === 'object' && 'message' in item) return String((item as { message?: unknown }).message || '')
    return ''
  }).filter(Boolean)
  return [...new Set([message, ...(details || [])])].join(' ')
}

function InventoryTabs({ pathname, navigate }: { pathname: string; navigate: ReturnType<typeof useNavigate> }) {
  const tabs = [
    { label: 'Overview', path: '/inventory' },
    { label: 'Products', path: '/inventory/products' },
    { label: 'Categories', path: '/inventory/categories' },
    { label: 'Stock', path: '/inventory/stock' },
    { label: 'Reports', path: '/inventory/reports' },
    { label: 'Settings', path: '/inventory/settings' },
    { label: 'Notifications', path: '/inventory/settings/notifications' },
  ]
  return <nav className="flex gap-2 overflow-x-auto border-b pb-2" aria-label="Inventory sections">{tabs.map((tab) => <Button key={tab.path} type="button" size="sm" variant={pathname === tab.path ? 'default' : 'ghost'} onClick={() => navigate(tab.path)}>{tab.label}</Button>)}</nav>
}

function InventoryFiltersPanel(props: {
  hasBranchAccess: boolean
  salons: SalonOption[]; branches: SalonOption[]
  salonId: string; branchId: string; categoryId: string; categoryLabel: string; productType: string; stockStatus: string; status: string; dateFrom: string; dateTo: string
  setSalonId: (value: string) => void; setBranchId: (value: string) => void; setCategoryId: (value: string, label?: string) => void
  setProductType: (value: string) => void; setStockStatus: (value: string) => void; setStatus: (value: string) => void; setDateFrom: (value: string) => void; setDateTo: (value: string) => void; onClear: () => void
}) {
  return <details className="rounded-lg border bg-muted/20 p-3">
    <summary className="cursor-pointer font-medium">Filters</summary>
    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <SearchableSelect label="Salon" value={props.salonId} options={props.salons} queryKey={['inventory-salons']} onChange={props.setSalonId} />
    {props.hasBranchAccess && <SearchableSelect label="Branch" value={props.branchId} options={props.branches} queryKey={['inventory-branches', props.salonId]} onChange={props.setBranchId} disabled={!props.salonId} />}
    <SearchableSelect label="Category" value={props.categoryId} valueLabel={props.categoryLabel} queryKey={['inventory-category-options']} onChange={(value, option) => props.setCategoryId(value, option?.name)} loadOptions={async (search, page, signal) => {
      const result = await inventoryService.getCategoriesPage({ search: search || undefined, page, limit: 20 }, signal)
      return { items: result.data.map((category) => ({ id: category.id, name: category.name })), hasMore: page < (result.meta.pages || 1), nextPage: page + 1 }
    }} />
    <label className="text-xs font-medium text-muted-foreground">Product type<select className="mt-1 h-9 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={props.productType} onChange={(event) => props.setProductType(event.target.value)}><option value="">All product types</option><option value="RETAIL">Retail</option><option value="CONSUMABLE">Consumable</option><option value="BOTH">Retail and consumable</option><option value="PROFESSIONAL">Professional</option><option value="SERVICE_PRODUCT">Service product</option><option value="OTHER">Other</option></select></label>
    <label className="text-xs font-medium text-muted-foreground">Stock status<select className="mt-1 h-9 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={props.stockStatus} onChange={(event) => props.setStockStatus(event.target.value)}><option value="">All stock</option><option value="IN_STOCK">In stock</option><option value="LOW_STOCK">Low stock</option><option value="OUT_OF_STOCK">Out of stock</option></select></label>
    <label className="text-xs font-medium text-muted-foreground">Status<select className="mt-1 h-9 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={props.status} onChange={(event) => props.setStatus(event.target.value)}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="PENDING">Pending</option></select></label>
    <label className="text-xs font-medium text-muted-foreground">From date<Input className="mt-1" type="date" value={props.dateFrom} onChange={(event) => props.setDateFrom(event.target.value)} /></label>
    <label className="text-xs font-medium text-muted-foreground">To date<Input className="mt-1" type="date" value={props.dateTo} onChange={(event) => props.setDateTo(event.target.value)} /></label>
    <div className="flex items-end"><Button type="button" variant="outline" className="w-full" onClick={props.onClear}>Clear filters</Button></div>
    </div>
  </details>
}

function ProductList(props: { admin: boolean; canCreate: boolean; canEdit: boolean; canDelete: boolean; deleting: boolean; filters?: React.ReactNode; hasActiveFilters: boolean; products: Product[]; loading: boolean; isFetching: boolean; error: boolean; retry: () => void; search: string; page: number; pages: number; total: number; limit: number; sortBy: string; sortOrder: 'asc' | 'desc'; viewMode: 'list' | 'card'; setViewMode: (value: 'list' | 'card') => void; setSort: (value: string) => void; setLimit: (value: number) => void; setSearch: (value: string) => void; setPage: (page: number) => void; onAdd: () => void; onEdit: (product: Product) => void; onView: (product: Product) => void; onDelete: (product: Product) => void }) {
  const [productToArchive, setProductToArchive] = useState<Product | null>(null)
  const sortableKeys = props.admin ? ['name', 'price', 'stock'] : ['name', 'price']
  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{props.admin ? 'All Inventory Products' : 'My Products'}</h1>
          <p className="text-muted-foreground mt-1">Manage products, variants, GST and stock.{props.isFetching && <span className="ml-2" role="status">Updating results…</span>}</p>
        </div>
        {props.canCreate && (
          <Button onClick={props.onAdd}>
            <Plus className="h-4 w-4 mr-2" /> Add Product
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative max-w-md flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Search product / SKU / barcode"
            value={props.search}
            onChange={(event) => props.setSearch(event.target.value)}
          />
          {props.search && <Button type="button" variant="ghost" size="sm" className="absolute right-1 top-1 h-8" onClick={() => props.setSearch('')}>Clear</Button>}
        </div>
        <div className="flex items-center rounded-lg border bg-background p-1" aria-label="Product display mode">
          <Button type="button" size="sm" variant={props.viewMode === 'list' ? 'default' : 'ghost'} onClick={() => props.setViewMode('list')}><List className="mr-1 h-4 w-4" />List</Button>
          <Button type="button" size="sm" variant={props.viewMode === 'card' ? 'default' : 'ghost'} onClick={() => props.setViewMode('card')}><Grid2X2 className="mr-1 h-4 w-4" />Cards</Button>
        </div>
      </div>

      {props.filters}

      {props.error && <div className="flex items-center justify-between rounded-md border border-destructive/30 p-3 text-sm text-destructive"><ErrorText error={props.error} /><Button size="sm" variant="outline" onClick={props.retry}>Retry</Button></div>}

      {props.loading ? (
        <div className="h-48 flex items-center justify-center">
          <Loader2 className="animate-spin" />
        </div>
      ) : props.products.length === 0 ? (
        <div className="border border-dashed rounded-xl p-12 text-center text-muted-foreground">
          {props.hasActiveFilters ? 'No products match your selected filters.' : 'No products found.'}
        </div>
      ) : props.viewMode === 'list' ? (
        <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[1150px] text-sm"><thead className="bg-muted/30"><tr>{[
          ['name', 'Product'], ['sku', 'SKU'], ['category', 'Category'], ['productType', 'Type'], ['stock', 'Available stock'], ['unit', 'Unit'], ['purchasePrice', 'Purchase price'], ['price', 'Selling price'], ['stockStatus', 'Stock status'], ['status', 'Product status'], ['actions', 'Actions'],
        ].map(([key, label]) => <th key={key} className="p-3 text-left"><button type="button" disabled={!sortableKeys.includes(key)} className={sortableKeys.includes(key) ? 'font-semibold' : 'cursor-default font-semibold'} onClick={() => sortableKeys.includes(key) && props.setSort(key)}>{label}{props.sortBy === key ? props.sortOrder === 'asc' ? ' ↑' : ' ↓' : ''}</button></th>)}</tr></thead><tbody>{props.products.map((product) => {
          const stockUnits = [...new Set(product.variants.map((item) => labelForUnit(item.stockUnit || item.weightUnit || item.volumeUnit)).filter(Boolean))]
          const availableFor = (item: ProductVariant) => Math.max(Number(item.stock || 0) - Number(item.reservedQuantity || 0), 0)
          const stockDisplay = product.variants.map((item) => `${availableFor(item).toLocaleString()} ${labelForUnit(item.stockUnit || item.weightUnit || item.volumeUnit)}`.trim()).join(' · ')
          const firstVariant = product.variants[0]
          const skuDisplay = product.variants.map((item) => item.sku).filter(Boolean).join(', ')
          const allOutOfStock = product.variants.length === 0 || product.variants.every((item) => availableFor(item) <= 0)
          const hasLowStockVariant = product.variants.some((item) => {
            const quantity = availableFor(item)
            return quantity > 0 && quantity <= Number(item.reorderLevel || 0)
          })
          const stockStatus = allOutOfStock ? 'OUT_OF_STOCK' : hasLowStockVariant ? 'LOW_STOCK' : 'IN_STOCK'
          const primaryImage = product.images?.find((image) => image.isPrimary)?.url || product.images?.[0]?.url
          const stockStatusClass = stockStatus === 'OUT_OF_STOCK'
            ? 'border-red-200 bg-red-50 text-red-700'
            : stockStatus === 'LOW_STOCK' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-green-200 bg-green-50 text-green-700'
          const productStatusClass = product.status === 'ACTIVE'
            ? 'border-green-200 bg-green-50 text-green-700'
            : product.status === 'ARCHIVED' || product.status === 'INACTIVE'
              ? 'border-slate-200 bg-slate-50 text-slate-700'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          return <tr key={product.id} className="border-t">
            <td className="p-3"><div className="flex min-w-44 items-center gap-2"><div className="h-10 w-10 shrink-0 overflow-hidden rounded border bg-muted">{primaryImage && <img src={primaryImage} alt="" className="h-full w-full object-cover" />}</div><span className="font-medium">{product.name}</span></div></td>
            <td className="p-3">{skuDisplay || '-'}</td>
            <td className="p-3">{product.category?.name || '-'}</td>
            <td className="p-3">{product.productType.replace(/_/g, ' ')}</td>
            <td className="p-3">{stockDisplay}</td>
            <td className="p-3">{stockUnits.join(', ') || '-'}</td>
            <td className="p-3">{money(firstVariant?.costPrice)}</td>
            <td className="p-3">{money(firstVariant?.sellingPrice)}</td>
            <td className="p-3"><Badge variant="outline" className={stockStatusClass}>{stockStatus === 'OUT_OF_STOCK' ? 'Out of stock' : stockStatus === 'LOW_STOCK' ? 'Low stock' : 'In stock'}</Badge></td>
            <td className="p-3"><div className="space-y-1"><Badge variant="outline" className={productStatusClass}>{product.status.replace(/_/g, ' ')}</Badge>{product.listingStatus && <p className="text-xs text-muted-foreground">Listing: {product.listingStatus.replace(/_/g, ' ')}</p>}</div></td>
            <td className="p-3"><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => props.onView(product)}>View</Button>{props.canEdit && <Button size="sm" variant="ghost" onClick={() => props.onEdit(product)}>Edit</Button>}{props.canDelete && <Button size="sm" variant="ghost" onClick={() => setProductToArchive(product)}>Archive</Button>}</div></td>
          </tr>
        })}</tbody></table></div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {props.products.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onEdit={() => props.onEdit(product)}
              onView={() => props.onView(product)}
              onDelete={() => setProductToArchive(product)}
              canEdit={props.canEdit}
              canDelete={props.canDelete}
              canManageStatus={!props.admin && props.canEdit}
            />
          ))}
        </div>
      )}
      {!props.loading && !props.error && props.total > 0 && <InventoryPagination page={props.page} pages={props.pages} total={props.total} limit={props.limit} isFetching={props.isFetching} setPage={props.setPage} setLimit={props.setLimit} />}
      <AlertDialog open={Boolean(productToArchive)} onOpenChange={(open) => { if (!open) setProductToArchive(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Archive product?</AlertDialogTitle><AlertDialogDescription>{productToArchive ? `Archive ${productToArchive.name}?` : 'This product will be archived.'}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction disabled={props.deleting} onClick={(event) => { event.preventDefault(); if (productToArchive && !props.deleting) { props.onDelete(productToArchive); setProductToArchive(null) } }}>{props.deleting ? 'Archiving...' : 'Archive'}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

type InventoryFormProps = { form: ProductPayload; setForm: React.Dispatch<React.SetStateAction<ProductPayload>>; error: string; categories: { id: string; name: string }[]; brands: { id: string; name: string }[]; brandName: string; setBrandName: (value: string) => void; salons: { id: string; name: string; city?: string; parentId?: string | null }[]; branches: { id: string; name: string; city?: string; parentId?: string | null }[]; salonSearch: string; branchSearch: string; setSalonSearch: (value: string) => void; setBranchSearch: (value: string) => void; saving: boolean; onSubmit: () => void; onBack: () => void }

// @ts-ignore - ProductForm kept for backward compatibility, use EnhancedProductForm instead
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function ProductForm(props: InventoryFormProps) {
  const update = (field: keyof ProductPayload, value: unknown) => props.setForm((current) => ({ ...current, [field]: value }))
  const updateVariant = (index: number, field: keyof ProductVariant, value: unknown) => props.setForm((current) => ({ ...current, variants: current.variants.map((variant, variantIndex) => variantIndex === index ? { ...variant, [field]: value } : variant) }))
  return <div className="p-8 max-w-5xl mx-auto space-y-6"><div className="flex items-center justify-between"><div><h1 className="text-3xl font-bold">{props.form.name ? 'Edit Product' : 'Add Product'}</h1><p className="text-muted-foreground mt-1">Create a salon product with variants and tax information.</p></div><Button variant="outline" onClick={props.onBack}>Back</Button></div>{props.error && <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{props.error}</p>}<section className="border rounded-xl p-6 space-y-4"><h2 className="text-lg font-semibold">Basic Information</h2><div className="grid gap-4 md:grid-cols-2"><label className="space-y-1">Product Name *<Input value={props.form.name} onChange={(e) => update('name', e.target.value)} /></label><label className="space-y-1">Product Type *<select className="h-10 w-full rounded-md border bg-background px-3" value={props.form.productType} onChange={(e) => update('productType', e.target.value)}><option value="RETAIL">Retail</option><option value="CONSUMABLE">Consumable</option><option value="PROFESSIONAL">Professional</option><option value="SERVICE_PRODUCT">Service Product</option><option value="OTHER">Other</option></select></label><label className="space-y-1">Category *<select className="h-10 w-full rounded-md border bg-background px-3" value={props.form.categoryId} onChange={(e) => update('categoryId', e.target.value)}><option value="">Select category</option>{props.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label className="space-y-1">Brand<Input list="inventory-brands" placeholder="Enter a brand name" value={props.brandName} onChange={(e) => props.setBrandName(e.target.value)} /><datalist id="inventory-brands">{props.brands.map((brand) => <option key={brand.id} value={brand.name} />)}</datalist></label></div><label className="block space-y-1">Description<textarea className="min-h-24 w-full rounded-md border bg-background p-3" value={props.form.description} onChange={(e) => update('description', e.target.value)} /></label><div className="grid gap-4 md:grid-cols-2"><label className="space-y-1">GST Rate *<Input type="number" min="0" max="100" value={props.form.gstRate} onChange={(e) => update('gstRate', Number(e.target.value))} /></label><label className="space-y-1">HSN Code<Input value={props.form.hsnCode} onChange={(e) => update('hsnCode', e.target.value)} /></label></div></section><section className="border rounded-xl p-6 space-y-4"><h2 className="text-lg font-semibold">Product Listing</h2><div className="grid gap-4 md:grid-cols-2"><label className="space-y-1">Search Salon *<Input placeholder="Search your main salon by name or city" value={props.salonSearch} onChange={(e) => props.setSalonSearch(e.target.value)} /><select className="h-10 w-full rounded-md border bg-background px-3" value={props.form.salonId} onChange={(e) => props.setForm((current) => ({ ...current, salonId: e.target.value, branchId: '' }))}><option value="">Select main salon</option>{props.salons.map((salon) => <option key={salon.id} value={salon.id}>{salon.name}{salon.city ? ` - ${salon.city}` : ''}</option>)}</select></label><label className="space-y-1">Search Branch<Input placeholder={props.form.salonId ? 'Search available branch by name' : 'Select a main salon first'} value={props.branchSearch} onChange={(e) => props.setBranchSearch(e.target.value)} disabled={!props.form.salonId} /><select className="h-10 w-full rounded-md border bg-background px-3" value={props.form.branchId || ''} onChange={(e) => update('branchId', e.target.value)} disabled={!props.form.salonId || props.branches.length === 0}><option value="">{props.branches.length ? 'Salon-level listing' : 'No branches available'}</option>{props.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}{branch.city ? ` - ${branch.city}` : ''}</option>)}</select></label></div></section><section className="border rounded-xl p-6 space-y-4"><div className="flex items-center justify-between"><div><h2 className="text-lg font-semibold">Product Variants</h2><p className="text-sm text-muted-foreground">Variant name is optional; SKU and selling price are required.</p></div><Button type="button" variant="outline" onClick={() => props.setForm((current) => ({ ...current, variants: [...current.variants, { ...emptyVariant }] }))}><Plus className="h-4 w-4 mr-2" /> Add Variant</Button></div>{props.form.variants.map((variant, index) => <div className="grid gap-3 border-t pt-4 md:grid-cols-4" key={index}><label className="space-y-1">Variant Name<Input placeholder="Default Variant (optional)" value={variant.name} onChange={(e) => updateVariant(index, 'name', e.target.value)} /></label><label className="space-y-1">SKU *<Input value={variant.sku} onChange={(e) => updateVariant(index, 'sku', e.target.value)} /></label><label className="space-y-1">Barcode<Input value={variant.barcode || ''} onChange={(e) => updateVariant(index, 'barcode', e.target.value)} /></label><label className="space-y-1">Selling Price *<Input type="number" min="0" value={variant.sellingPrice} onChange={(e) => updateVariant(index, 'sellingPrice', Number(e.target.value))} /></label><label className="space-y-1">Cost Price<Input type="number" min="0" value={variant.costPrice} onChange={(e) => updateVariant(index, 'costPrice', Number(e.target.value))} /></label><label className="space-y-1">MRP<Input type="number" min="0" value={variant.mrp} onChange={(e) => updateVariant(index, 'mrp', Number(e.target.value))} /></label><label className="space-y-1">Opening Stock<Input type="number" min="0" value={variant.stock || 0} onChange={(e) => updateVariant(index, 'stock', Number(e.target.value))} /></label><label className="space-y-1">Reorder Level<Input type="number" min="0" value={variant.reorderLevel || 0} onChange={(e) => updateVariant(index, 'reorderLevel', Number(e.target.value))} /></label>{props.form.variants.length > 1 && <Button type="button" variant="ghost" className="text-red-600" onClick={() => props.setForm((current) => ({ ...current, variants: current.variants.filter((_, variantIndex) => variantIndex !== index) }))}>Remove Variant</Button>}</div>)}</section><Button className="w-full md:w-auto" onClick={props.onSubmit} disabled={props.saving}>{props.saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Saving...</> : 'Save Product'}</Button></div>
}

// @ts-ignore - ProductDetails kept for backward compatibility, use EnhancedProductDetails instead
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function ProductDetails(props: { product?: Product; loading: boolean; error: unknown; onEdit: () => void; onBack: () => void }) { if (props.loading) return <div className="p-8"><Loader2 className="animate-spin" /></div>; if (props.error || !props.product) return <div className="p-8"><ErrorText error={props.error} /></div>; const product = props.product; return <div className="p-8 max-w-5xl mx-auto space-y-6"><Button variant="outline" onClick={props.onBack}>Back</Button><div><h1 className="text-3xl font-bold">{product.name}</h1><p className="text-muted-foreground">{product.description || 'No description.'}</p></div><div className="grid gap-4 md:grid-cols-4">{[['GST', `${product.gstRate}%`], ['HSN', product.hsnCode || '-'], ['Status', product.listingStatus || product.status], ['Salon', product.salon?.name || '-']].map(([label, value]) => <div key={label} className="border rounded-xl p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold mt-1">{value}</p></div>)}</div><div className="border rounded-xl p-6"><h2 className="font-semibold mb-4">Variants</h2>{product.variants.map((variant) => <div key={variant.id || variant.sku} className="flex justify-between border-t py-3"><span>{variant.name || 'Default Variant'} <small className="text-muted-foreground">{variant.sku}</small></span><span>{money(variant.sellingPrice)} · Stock {variant.stock ?? 0}</span></div>)}</div><Button onClick={props.onEdit}><Edit className="h-4 w-4 mr-2" />Edit Product</Button></div> }

function InventoryDashboard({
  stats,
  loading,
  error,
  consumedToday,
  consumptionLoading,
  tabs,
  lowStockSalonId,
  lowStockBranchId,
  lowStockScopeReady,
  lowStockScopeError,
  onRetrySalonScope,
  canManageStock,
  onUpdateStock,
}: {
  stats: InventoryStats
  loading: boolean
  error: boolean
  consumedToday?: number
  consumptionLoading: boolean
  tabs: React.ReactNode
  lowStockSalonId?: string
  lowStockBranchId?: string
  lowStockScopeReady: boolean
  lowStockScopeError: boolean
  onRetrySalonScope: () => void
  canManageStock: boolean
  onUpdateStock: (stock: InventoryStock) => void
}) {
  const navigate = useNavigate()
  const metrics = [
    ['Total Products', stats.totalProducts],
    ['Available Stock', stats.availableStock ?? stats.totalStock],
    ['Consumed Products Today', consumptionLoading ? 'Loading…' : consumedToday ?? 0],
    ['Inventory Value', money(stats.stockValue)],
    ['Low Stock', stats.lowStock],
    ['Out of Stock', stats.outOfStock],
  ] as const
  return <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
    {tabs}
    <header><h1 className="text-3xl font-bold">Inventory Overview</h1><p className="mt-1 text-sm text-muted-foreground">Current stock position and product consumption.</p></header>
    {error && <ErrorText error={error} />}
    {loading ? <div className="h-40 animate-pulse rounded-xl bg-muted" /> : <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{metrics.map(([label, value]) => <div className="rounded-xl border p-5" key={label}><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-bold">{String(value)}</p></div>)}</div>}
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => navigate('/inventory/stock')}>Manage stock</Button><Button variant="outline" onClick={() => navigate('/inventory/reports')}>View analytics</Button></div>
    <InventoryLowStockAlerts salonId={lowStockSalonId} branchId={lowStockBranchId} scopeReady={lowStockScopeReady} scopeError={lowStockScopeError} onRetryScope={onRetrySalonScope} criticalCount={stats.outOfStock} canManageStock={canManageStock} onUpdateStock={onUpdateStock} />
  </div>
}

function StockPage({ stock, loading, isFetching, error, onRetry, page, pages, total, limit, setPage, setLimit, viewMode, setViewMode, sortBy, sortOrder, onSort, canManage, isVendor, targetStockId }: { stock: InventoryStock[]; loading: boolean; isFetching: boolean; error: boolean; onRetry: () => void; page: number; pages: number; total: number; limit: number; setPage: (page: number) => void; setLimit: (limit: number) => void; viewMode: 'list' | 'card'; setViewMode: (value: 'list' | 'card') => void; sortBy: string; sortOrder: 'asc' | 'desc'; onSort: (value: string) => void; canManage: boolean; isVendor: boolean; targetStockId?: string }) {
  const queryClient = useQueryClient()
  const [selectedStock, setSelectedStock] = useState<InventoryStock | null>(null)
  const [quantity, setQuantity] = useState('')
  const [reorderLevel, setReorderLevel] = useState('')
  const openedStockId = useRef('')
  const openAdjustment = (item: InventoryStock) => {
    setSelectedStock(item)
    setQuantity(String(item.quantity))
    setReorderLevel(String(item.reorderLevel || 0))
  }
  useEffect(() => {
    if (!targetStockId || openedStockId.current === targetStockId) return
    const target = stock.find((item) => item.id === targetStockId)
    if (!target) return
    openedStockId.current = targetStockId
    openAdjustment(target)
  }, [targetStockId, stock])
  const adjustMutation = useMutation({
    mutationFn: () => {
      if (!selectedStock) throw new Error('Select a stock record before saving.')
      const payload = { quantity: Number(quantity), reorderLevel: Number(reorderLevel) }
      return isVendor
        ? inventoryService.updateVendorStock(selectedStock.id, payload)
        : inventoryService.updateSalonStock(selectedStock.id, payload)
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['inventory-stock'] }),
        queryClient.invalidateQueries({ queryKey: ['vendor-products'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-salon-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-low-stock'] }),
      ])
      toast.success('Stock updated successfully.')
      setSelectedStock(null)
    },
    onError: (cause: unknown) => toast.error((cause as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Unable to update stock.'),
  })
  const saveDisabled = !quantity.trim() || !reorderLevel.trim() || !Number.isInteger(Number(quantity)) || !Number.isInteger(Number(reorderLevel)) || Number(quantity) < 0 || Number(reorderLevel) < 0 || adjustMutation.isPending

  return <section className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2 text-3xl font-bold"><Warehouse className="h-7 w-7" />Stock</h1>
      <div className="flex items-center rounded-lg border bg-background p-1">
        <Button type="button" size="sm" variant={viewMode === 'list' ? 'default' : 'ghost'} onClick={() => setViewMode('list')}><List className="mr-1 h-4 w-4" />List</Button>
        <Button type="button" size="sm" variant={viewMode === 'card' ? 'default' : 'ghost'} onClick={() => setViewMode('card')}><Grid2X2 className="mr-1 h-4 w-4" />Cards</Button>
      </div>
    </header>
    {isFetching && <p className="text-sm text-muted-foreground" role="status">Updating stock…</p>}
    {error && stock.length === 0 ? <div className="flex items-center justify-between rounded-md border border-destructive/30 p-3 text-sm text-destructive"><ErrorText error={error} /><Button variant="outline" onClick={onRetry}>Retry</Button></div> : loading ? <div className="h-48 animate-pulse rounded-xl bg-muted" /> : stock.length === 0 ? <div className="border border-dashed rounded-xl p-12 text-center text-muted-foreground">No stock records found.</div> : <>
      {error && <div className="flex items-center justify-between rounded-md border border-destructive/30 p-3 text-sm text-destructive"><span>Unable to refresh stock; showing the last loaded results.</span><Button size="sm" variant="outline" onClick={onRetry}>Retry</Button></div>}
      {viewMode === 'card' ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{stock.map((item) => <article className="space-y-2 rounded-xl border p-4" key={item.id}><p className="font-semibold">{item.product?.name || item.variant?.name || '-'}</p><p className="text-sm text-muted-foreground">SKU: {item.variant?.sku || item.product?.variants?.[0]?.sku || '-'}</p><p className="text-sm">Category: {item.product?.category?.name || '-'}</p><div className="flex justify-between text-sm"><span>Current</span><span>{item.quantity}</span></div><div className="flex justify-between text-sm"><span>Available</span><span>{item.available ?? item.quantity}</span></div><p className="text-sm">Branch: {item.branch?.name || '-'}</p><Badge>{item.status || 'IN STOCK'}</Badge>{canManage && <Button variant="outline" className="w-full" onClick={() => openAdjustment(item)}>Adjust stock</Button>}</article>)}</div> : <div className="overflow-x-auto rounded-xl border"><table className="w-full text-sm"><thead className="bg-muted/30"><tr>{[['product', 'Product'], ['sku', 'SKU'], ['category', 'Category'], ['quantity', 'Current Stock'], ['reserved', 'Reserved'], ['available', 'Available'], ['branch', 'Branch'], ['status', 'Status']].map(([key, label]) => {
        const sortKey = key === 'product' ? 'name' : key
        const sortable = ['name', 'quantity'].includes(sortKey)
        return <th className="p-3 text-left" key={key}><button type="button" disabled={!sortable} className={sortable ? '' : 'cursor-default'} onClick={() => sortable && onSort(sortKey)}>{label}{sortBy === sortKey ? sortOrder === 'asc' ? ' ↑' : ' ↓' : ''}</button></th>
      })}{canManage && <th className="p-3 text-left">Actions</th>}</tr></thead><tbody>{stock.map((item) => <tr className="border-t" key={item.id}><td className="p-3">{item.product?.name || item.variant?.name || '-'}</td><td className="p-3">{item.variant?.sku || item.product?.variants?.[0]?.sku || '-'}</td><td className="p-3">{item.product?.category?.name || '-'}</td><td className="p-3">{item.quantity}</td><td className="p-3">{item.reserved ?? 0}</td><td className="p-3">{item.available ?? item.quantity}</td><td className="p-3">{item.branch?.name || '-'}</td><td className="p-3"><Badge>{item.status || 'IN STOCK'}</Badge></td>{canManage && <td className="p-3"><Button size="sm" variant="outline" onClick={() => openAdjustment(item)}>Adjust stock</Button></td>}</tr>)}</tbody></table></div>}
      {!error && <InventoryPagination page={page} pages={pages} total={total} limit={limit} isFetching={isFetching} setPage={setPage} setLimit={setLimit} />}
    </>}
    <Dialog open={Boolean(selectedStock)} onOpenChange={(open) => { if (!open && !adjustMutation.isPending) setSelectedStock(null) }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Adjust stock</DialogTitle><DialogDescription>{selectedStock?.product?.name || selectedStock?.variant?.name || 'Update stock quantity and reorder level.'}</DialogDescription></DialogHeader>
        <div className="grid gap-4 py-2 sm:grid-cols-2">
          <label className="space-y-1 text-sm">Current quantity<Input type="number" min="0" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
          <label className="space-y-1 text-sm">Reorder level<Input type="number" min="0" step="1" value={reorderLevel} onChange={(event) => setReorderLevel(event.target.value)} /></label>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setSelectedStock(null)} disabled={adjustMutation.isPending}>Cancel</Button><Button onClick={() => adjustMutation.mutate()} disabled={saveDisabled}>{adjustMutation.isPending ? 'Saving...' : 'Save stock'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
}

function InventoryReportRows({
  admin,
  rows,
  loading,
  fetching,
  error,
  onRetry,
  page,
  pages,
  total,
  limit,
  setPage,
  setLimit,
  sortBy,
  sortOrder,
  onSort,
  hasActiveFilters,
  onClearFilters,
}: {
  admin: boolean
  rows: Product[]
  loading: boolean
  fetching: boolean
  error: boolean
  onRetry: () => void
  page: number
  pages: number
  total: number
  limit: number
  setPage: (page: number) => void
  setLimit: (limit: number) => void
  sortBy: string
  sortOrder: 'asc' | 'desc'
  onSort: (value: string) => void
  hasActiveFilters: boolean
  onClearFilters: () => void
}) {
  const columns = [
    ['name', 'Product'],
    ['sku', 'SKU'],
    ['category', 'Category'],
    ['price', 'Price'],
    ['stock', 'Stock'],
    ['status', 'Status'],
  ]
  const sortableKeys = admin ? ['name', 'sku', 'price', 'stock'] : ['name', 'price']
  return <section className="space-y-3">
    <div className="flex items-center justify-between">
      <h2 className="text-xl font-semibold">Inventory report details</h2>
      {fetching && <span className="text-sm text-muted-foreground" role="status">Loading page…</span>}
    </div>
    {error && <div className="flex items-center justify-between rounded-md border border-destructive/30 p-3 text-sm text-destructive"><span>Unable to load report details.</span><Button size="sm" variant="outline" onClick={onRetry}>Retry</Button></div>}
    {loading ? <div className="h-48 animate-pulse rounded-xl bg-muted" /> : rows.length === 0 ? (
      <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
        <p>{hasActiveFilters ? 'No inventory records match your selected filters.' : 'No inventory report data available.'}</p>
        {hasActiveFilters && <Button className="mt-3" variant="outline" onClick={onClearFilters}>Clear filters</Button>}
      </div>
    ) : <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/30"><tr>{columns.map(([key, title]) => {
          const sortable = sortableKeys.includes(key)
          return <th key={key} className="p-3 text-left"><button type="button" disabled={!sortable} className={sortable ? '' : 'cursor-default'} aria-label={`Sort by ${title}`} onClick={() => sortable && onSort(key)}>{title}{sortBy === key ? sortOrder === 'asc' ? ' ↑' : ' ↓' : ''}</button></th>
        })}</tr></thead>
        <tbody>{rows.map((product) => <tr key={product.id} className="border-t">
          <td className="p-3 font-medium">{product.name}</td>
          <td className="p-3">{product.variants?.[0]?.sku || '-'}</td>
          <td className="p-3">{product.category?.name || '-'}</td>
          <td className="p-3">{money(product.variants?.[0]?.sellingPrice)}</td>
          <td className="p-3">{product.variants?.reduce((sum, item) => sum + Number(item.stock || 0), 0) ?? 0}</td>
          <td className="p-3"><Badge>{product.listingStatus || product.status}</Badge></td>
        </tr>)}</tbody>
      </table>
    </div>}
    {!loading && !error && total > 0 && <InventoryPagination page={page} pages={pages} total={total} limit={limit} isFetching={fetching} setPage={setPage} setLimit={setLimit} />}
  </section>
}

function SimpleResources({ title, items, loading, error }: { title: string; items: string[]; loading: boolean; error: boolean }) { return <div className="p-8 max-w-5xl mx-auto space-y-6"><h1 className="text-3xl font-bold">{title}</h1>{error && <ErrorText error={error} />}{loading ? <Loader2 className="animate-spin" /> : items.length === 0 ? <div className="border border-dashed rounded-xl p-12 text-center text-muted-foreground">No {title.toLowerCase()} found.</div> : <div className="border rounded-xl divide-y">{items.map((item) => <div className="p-4" key={item}>{item}</div>)}</div>}</div> }

