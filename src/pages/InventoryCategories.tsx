import { useEffect, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Plus, Edit, Trash2, Loader2, List, Grid2X2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { inventoryService } from '@/services/inventory.service'
import { adminService } from '@/services/admin.service'
import { userService } from '@/services/user.service'
import { useAuthStore } from '@/store/useAuthStore'
import type { ProductCategory, ProductCategoryPayload } from '@/types/inventory'
import { usePermissionContext } from '@/components/PermissionGuard'
import SearchableSelect from '@/components/filters/SearchableSelect'
import { InventoryPagination } from '@/components/inventory/InventoryPagination'

interface FormData {
  name: string
  description: string
  salonId: string
  branchId: string
}

const emptyForm: FormData = { name: '', description: '', salonId: '', branchId: '' }

function locationOptions(value: unknown, rootsOnly = false): Array<{ id: string; name: string }> {
  const record = value as { salons?: unknown[]; items?: unknown[]; data?: unknown[] } | undefined
  const entries = Array.isArray(value) ? value : record?.salons || record?.items || record?.data || []
  return entries.flatMap((entry) => {
    if (!entry || typeof entry !== 'object' || !('id' in entry) || !('name' in entry)) return []
    const item = entry as { id: unknown; name: unknown; parentId?: unknown; parentSalonId?: unknown; headOfficeId?: unknown }
    const parentId = item.parentId || item.parentSalonId || item.headOfficeId
    if (rootsOnly && parentId) return []
    return [{ id: String(item.id), name: String(item.name) }]
  })
}

export default function InventoryCategories() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const { hasPermission, hasModuleAccess } = usePermissionContext()
  const hasBranchAccess = hasModuleAccess('branches')
  const queryClient = useQueryClient()
  const isAdmin = user?.roles?.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)) ?? false
  
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormData>(emptyForm)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [status, setStatus] = useState('')
  const [sortBy, setSortBy] = useState('')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')
  const [viewMode, setViewMode] = useState<'list' | 'card'>('list')
  const [categoryToDelete, setCategoryToDelete] = useState<ProductCategory | null>(null)
  const [salonFilter, setSalonFilter] = useState('')
  const [branchFilter, setBranchFilter] = useState('')
  useEffect(() => {
    if (hasBranchAccess) return
    setBranchFilter('')
    setForm((current) => ({ ...current, branchId: '' }))
  }, [hasBranchAccess])

  const salonsQuery = useQuery({
    queryKey: ['inventory-category-salons', isAdmin],
    queryFn: async () => isAdmin
      ? (await adminService.getAllSalons({ limit: 100 })).salons
      : await userService.getAllMySalons(),
  })

  const selectedSalonId = showForm ? form.salonId : salonFilter
  const branchesQuery = useQuery({
    queryKey: ['inventory-category-branches', isAdmin, selectedSalonId],
    queryFn: async () => {
      if (!selectedSalonId) return []
      if (isAdmin) {
        return (await adminService.getAllSalons({ parentId: selectedSalonId, limit: 100, filter: 'only_branches' })).salons
      }
      const salons = await userService.getAllMySalons()
      return salons.filter((s: any) => s.parentId === selectedSalonId)
    },
    enabled: hasBranchAccess && Boolean(selectedSalonId),
  })

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const categoriesQuery = useQuery({
    queryKey: ['inventory-category-list', debouncedSearch, salonFilter, branchFilter, status, page, limit, sortBy, sortOrder],
    queryFn: ({ signal }) => inventoryService.getCategoriesPage({
      search: debouncedSearch || undefined,
      salonId: salonFilter || undefined,
      ...(hasBranchAccess && branchFilter ? { branchId: branchFilter } : {}),
      isActive: status ? status === 'ACTIVE' : undefined,
      page,
      limit,
      sortBy: sortBy || undefined,
      sortOrder: sortBy ? sortOrder : undefined,
    }, signal),
    enabled: search.trim() === debouncedSearch,
    placeholderData: keepPreviousData,
  })

  const saveMutation = useMutation({
    mutationFn: (payload: ProductCategoryPayload) =>
      editingId
        ? inventoryService.updateCategory(editingId, payload)
        : inventoryService.createCategory(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory-categories'] })
      queryClient.invalidateQueries({ queryKey: ['inventory-category-list'] })
      toast.success(editingId ? 'Category updated.' : 'Category created.')
      setForm(emptyForm)
      setEditingId(null)
      setShowForm(false)
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Unable to save category.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: inventoryService.deleteCategory,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory-categories'] })
      queryClient.invalidateQueries({ queryKey: ['inventory-category-list'] })
      toast.success('Category deleted.')
      setCategoryToDelete(null)
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Unable to delete category.')
    },
  })

  const handleSubmit = () => {
    if (!form.name.trim()) {
      toast.error('Category name is required.')
      return
    }
    saveMutation.mutate({
      name: form.name,
      description: form.description || undefined,
      salonId: form.salonId || undefined,
      ...(hasBranchAccess && form.branchId ? { branchId: form.branchId } : {}),
      isActive: true,
    })
  }

  const handleEdit = (category: ProductCategory) => {
    setEditingId(category.id)
    setForm({
      name: category.name,
      description: category.description || '',
      salonId: '',
      branchId: '',
    })
    setShowForm(true)
  }

  const categoryPage = categoriesQuery.data as { data?: ProductCategory[]; meta?: { total?: number; pages?: number } } | undefined
  const categories = categoryPage?.data || []
  const canCreate = hasPermission('inventory.create')
  const canEdit = hasPermission('inventory.edit')
  const canDelete = hasPermission('inventory.delete')

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
      <nav className="flex gap-2 overflow-x-auto border-b pb-2" aria-label="Inventory sections">
        {[['Overview', '/inventory'], ['Products', '/inventory/products'], ['Categories', '/inventory/categories'], ['Stock', '/inventory/stock'], ['Reports', '/inventory/reports']].map(([label, path]) => (
          <Button key={path} type="button" size="sm" variant={path === '/inventory/categories' ? 'default' : 'ghost'} onClick={() => navigate(path)}>{label}</Button>
        ))}
      </nav>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">{isAdmin ? 'Inventory Categories' : 'My Categories'}</h1>
          <p className="text-muted-foreground mt-1">Manage product categories across salons and branches.</p>
        </div>
        {canCreate && <Button onClick={() => { setShowForm(true); setEditingId(null); setForm(emptyForm) }}>
          <Plus className="h-4 w-4 mr-2" /> Add Category
        </Button>}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="flex-1 min-w-64">
          <Input
            placeholder="Search category..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            className="h-10"
          />
        </div>
        <select aria-label="Filter category status" className="h-10 rounded-md border bg-background px-3" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
          <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option>
        </select>
        {(
          <>
            <div className="min-w-48"><SearchableSelect label="Salon" value={salonFilter} options={locationOptions(salonsQuery.data, true)} queryKey={['inventory-category-salons', isAdmin]} onChange={(value) => { setSalonFilter(value); setBranchFilter(''); setPage(1) }} /></div>
            {hasBranchAccess && <div className="min-w-48"><SearchableSelect label="Branch" value={branchFilter} options={locationOptions(branchesQuery.data)} queryKey={['inventory-category-branches', salonFilter]} onChange={(value) => { setBranchFilter(value); setPage(1) }} disabled={!salonFilter} /></div>}
          </>
        )}
        <Button type="button" variant="outline" onClick={() => { setSearch(''); setStatus(''); setSalonFilter(''); setBranchFilter(''); setSortBy(''); setSortOrder('asc'); setPage(1) }}>Clear filters</Button>
        <div className="flex items-center rounded-lg border bg-background p-1">
          <Button type="button" size="sm" variant={viewMode === 'list' ? 'default' : 'ghost'} onClick={() => setViewMode('list')}><List className="mr-1 h-4 w-4" />List</Button>
          <Button type="button" size="sm" variant={viewMode === 'card' ? 'default' : 'ghost'} onClick={() => setViewMode('card')}><Grid2X2 className="mr-1 h-4 w-4" />Cards</Button>
        </div>
      </div>

      {/* Form Modal */}
      {showForm && (
        <div className="border rounded-xl p-6 bg-muted/30">
          <h2 className="text-lg font-semibold mb-4">{editingId ? 'Edit Category' : 'Add Category'}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <label>
              Category Name *
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label>
              Description
              <Input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </label>
            {isAdmin && (
              <>
                <label>
                  Salon
                  <select
                    className="h-10 w-full rounded-md border bg-background px-3"
                    value={form.salonId}
                    onChange={(e) => setForm({ ...form, salonId: e.target.value, branchId: '' })}
                  >
                    <option value="">Select salon</option>
                    {salonsQuery.data?.map((salon: any) => (
                      <option key={salon.id} value={salon.id}>{salon.name}</option>
                    ))}
                  </select>
                </label>
                {hasBranchAccess && form.salonId && branchesQuery.data && (
                  <label>
                    Branch
                    <select
                      className="h-10 w-full rounded-md border bg-background px-3"
                      value={form.branchId}
                      onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                    >
                      <option value="">All Branches</option>
                      {branchesQuery.data.map((branch: any) => (
                        <option key={branch.id} value={branch.id}>{branch.name}</option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
          </div>
          <div className="mt-4 flex gap-2">
            <Button onClick={handleSubmit} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Save Category
            </Button>
            <Button
              variant="outline"
              onClick={() => { setShowForm(false); setForm(emptyForm); setEditingId(null) }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Categories List */}
      {categoriesQuery.isLoading ? (
        <div className="h-48 flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : categoriesQuery.error && categories.length === 0 ? (
        <div className="flex items-center justify-between rounded-xl border border-red-200 p-6 text-red-700">
          <span>Unable to load categories.</span>
          <Button variant="outline" onClick={() => void categoriesQuery.refetch()}>Retry</Button>
        </div>
      ) : categories.length === 0 ? (
        <div className="border border-dashed rounded-xl p-12 text-center text-muted-foreground">
        {debouncedSearch || status || salonFilter || branchFilter ? 'No categories match your selected filters.' : 'No categories found.'}
        </div>
      ) : (
        viewMode === 'card' ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{categories.map((category) => <article className="space-y-3 rounded-xl border p-4" key={category.id}><div className="flex items-start justify-between gap-2"><h2 className="font-semibold">{category.name}</h2><Badge variant={category.isActive ? 'default' : 'secondary'}>{category.isActive ? 'Active' : 'Inactive'}</Badge></div><p className="text-sm text-muted-foreground">{category.description || 'No description.'}</p><p className="text-sm">Products: {category.productCount ?? '-'}</p><div className="flex gap-2">{canEdit && <Button variant="outline" size="sm" onClick={() => handleEdit(category)}><Edit className="mr-1 h-4 w-4" />Edit</Button>}{canDelete && <Button variant="outline" size="sm" onClick={() => setCategoryToDelete(category)}><Trash2 className="mr-1 h-4 w-4 text-red-600" />Delete</Button>}</div></article>)}</div> : <div className="border rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/30">
              <tr>
              <th className="p-3 text-left font-semibold"><button type="button" onClick={() => { setSortOrder(sortBy === 'name' && sortOrder === 'asc' ? 'desc' : 'asc'); setSortBy('name'); setPage(1) }}>Category{sortBy === 'name' ? sortOrder === 'asc' ? ' ↑' : ' ↓' : ''}</button></th>
              <th className="p-3 text-left font-semibold">Products</th>
              <th className="p-3 text-left font-semibold">Description</th>
                {isAdmin && <th className="p-3 text-left font-semibold">Vendor</th>}
                <th className="p-3 text-left font-semibold">Status</th>
                <th className="p-3 text-left font-semibold">Created</th>
                <th className="p-3 text-left font-semibold">Updated</th>
                {(canEdit || canDelete) && <th className="p-3 text-left font-semibold">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {categories.map((category: ProductCategory) => (
                <tr key={category.id} className="border-t">
                  <td className="p-3 font-semibold">{category.name}</td>
                  <td className="p-3">{category.productCount ?? '-'}</td>
                  <td className="p-3 text-muted-foreground">{category.description || '-'}</td>
                  {isAdmin && <td className="p-3">-</td>}
                  <td className="p-3">
                    <Badge variant={category.isActive ? 'default' : 'secondary'}>
                      {category.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </td>
                  <td className="p-3">{category.createdAt ? new Date(category.createdAt).toLocaleDateString() : '-'}</td>
                  <td className="p-3">{category.updatedAt ? new Date(category.updatedAt).toLocaleDateString() : '-'}</td>
                  {(canEdit || canDelete) && <td className="p-3">
                    <div className="flex gap-2">
                      {canEdit && <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleEdit(category)}
                        title="Edit"
                      >
                        <Edit className="h-4 w-4" />
                      </Button>}
                      {canDelete && <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setCategoryToDelete(category)}
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>}
                    </div>
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {categoriesQuery.error && categories.length > 0 && <div className="flex items-center justify-between rounded-xl border border-red-200 p-3 text-sm text-red-700"><span>Unable to refresh categories; showing the last loaded results.</span><Button size="sm" variant="outline" onClick={() => void categoriesQuery.refetch()}>Retry</Button></div>}
      {search.trim() !== debouncedSearch && <p className="text-sm text-muted-foreground" role="status">Searching categories…</p>}
      {categoriesQuery.isFetching && <p className="text-sm text-muted-foreground" role="status">Updating categories…</p>}
      {!categoriesQuery.isError && categories.length > 0 && <InventoryPagination page={page} pages={categoryPage?.meta?.pages || 1} total={categoryPage?.meta?.total || 0} limit={limit} isFetching={categoriesQuery.isFetching || search.trim() !== debouncedSearch} setPage={setPage} setLimit={(value) => { setLimit(value); setPage(1) }} />}
      <AlertDialog open={Boolean(categoryToDelete)} onOpenChange={(open) => { if (!open) setCategoryToDelete(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Delete category?</AlertDialogTitle><AlertDialogDescription>{categoryToDelete ? `Delete ${categoryToDelete.name}? This action cannot be undone.` : 'This action cannot be undone.'}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction disabled={deleteMutation.isPending} onClick={(event) => { event.preventDefault(); if (categoryToDelete) deleteMutation.mutate(categoryToDelete.id) }}>{deleteMutation.isPending ? 'Deleting...' : 'Delete category'}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
