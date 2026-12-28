import { useEffect, useState, type ChangeEvent } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Eye, Image as ImageIcon, Layers, Loader2, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { usePermissionContext } from '@/components/PermissionGuard'
import { InventoryPagination } from '@/components/inventory/InventoryPagination'
import { salonService, type Category, type CategoryPayload } from '@/services/service.service'
import { userService } from '@/services/user.service'
import { hasTranslation } from '@/i18n/i18n'
import { useLanguage } from '@/i18n/useLanguage'

type StatusFilter = '' | 'active' | 'inactive'
type TypeFilter = '' | 'global' | 'vendor'
type CategoryForm = {
  name: string
  description: string
  imageUrl: string
  isActive: boolean
  salonId: string
}

const emptyForm: CategoryForm = { name: '', description: '', imageUrl: '', isActive: true, salonId: '' }

function salonOptions(value: unknown): Array<{ id: string; name: string }> {
  const record = value && typeof value === 'object' ? value as Record<string, unknown> : undefined
  const entries = Array.isArray(value)
    ? value
    : Array.isArray(record?.salons)
      ? record.salons
      : Array.isArray(record?.items)
        ? record.items
        : Array.isArray(record?.data)
          ? record.data
          : []

  return entries.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    return typeof item.id === 'string' && typeof item.name === 'string'
      ? [{ id: item.id, name: item.name }]
      : []
  })
}

function requestError(error: unknown): string {
  const response = (error as { response?: { status?: number; data?: { message?: string } } })?.response
  if (response?.status === 401) return 'Your session has expired. Please sign in again.'
  if (response?.status === 403) return 'You do not have permission to perform this action.'
  if (response?.status === 404) return 'The category or API endpoint could not be found.'
  if (response?.status === 409) return response.data?.message || 'A category with this name already exists.'
  return response?.data?.message || (error as { message?: string })?.message || 'Unable to complete the category request.'
}

function categoryDate(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString()
}

export default function CategoryManagement() {
  const queryClient = useQueryClient()
  const { hasPermission, isAdmin, isLoading: permissionsLoading } = usePermissionContext()
  const { language, t } = useLanguage()
  const text = (key: string, fallback: string) => hasTranslation(language, key) ? t(key) : fallback
  const canCreate = hasPermission('categories.create')
  const canEdit = hasPermission('categories.edit')
  const canDelete = hasPermission('categories.delete')

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('')
  const [type, setType] = useState<TypeFilter>('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [viewingCategory, setViewingCategory] = useState<Category | null>(null)
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null)
  const [form, setForm] = useState<CategoryForm>(emptyForm)
  const [uploadingImage, setUploadingImage] = useState(false)

  const salonsQuery = useQuery({
    queryKey: ['category-create-salons'],
    queryFn: () => userService.getAllMySalons(),
    enabled: canCreate && !isAdmin,
    retry: 1,
  })
  const availableSalons = salonOptions(salonsQuery.data)
  const selectedSalonId = form.salonId || (availableSalons.length === 1 ? availableSalons[0].id : '')

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 350)
    return () => window.clearTimeout(timer)
  }, [search])

  const categoriesQuery = useQuery({
    queryKey: ['categories-admin', debouncedSearch, status, type, page, limit],
    queryFn: ({ signal }) => salonService.getCategoriesPage({
      page,
      limit,
      search: debouncedSearch || undefined,
      status: status || undefined,
      type: type || undefined,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    }, signal),
    enabled: search.trim() === debouncedSearch,
    placeholderData: keepPreviousData,
    retry: (failureCount, error) => {
      const status = (error as { response?: { status?: number } })?.response?.status
      return failureCount < 1 && (status === undefined || status === 408 || status >= 500)
    },
  })

  const categories = categoriesQuery.data?.categories || []
  const pagination = categoriesQuery.data?.pagination
  const invalidateCategoryLists = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['categories-admin'] }),
    queryClient.invalidateQueries({ queryKey: ['categories'] }),
    queryClient.invalidateQueries({ queryKey: ['billing-service-categories'] }),
    queryClient.invalidateQueries({ queryKey: ['billing-invoice-service-categories'] }),
    queryClient.invalidateQueries({ queryKey: ['staff-onboarding-categories'] }),
  ])

  const saveMutation = useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: CategoryPayload }) =>
      id ? salonService.updateCategory(id, payload) : salonService.createCategory(payload),
    onSuccess: (_category, variables) => {
      if (!variables.id) setPage(1)
      void invalidateCategoryLists()
      toast.success(text(variables.id ? 'modules.category.updated' : 'modules.category.created', variables.id ? 'Category updated successfully.' : 'Category created successfully.'))
      setIsFormOpen(false)
      setEditingCategory(null)
      setForm(emptyForm)
    },
    onError: (error) => toast.error(hasTranslation(language, 'modules.category.save_error') ? t('modules.category.save_error') : requestError(error)),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => salonService.deleteCategory(id),
    onSuccess: () => {
      if (page > 1 && categories.length === 1) setPage((current) => Math.max(1, current - 1))
      void invalidateCategoryLists()
      toast.success('Category deactivated successfully.')
      setCategoryToDelete(null)
    },
    onError: (error) => toast.error(requestError(error)),
  })

  const openCreateForm = () => {
    if (!canCreate) return
    setEditingCategory(null)
    setForm(emptyForm)
    setIsFormOpen(true)
  }

  const openEditForm = (category: Category) => {
    if (!canEdit || (!isAdmin && !category.vendorId)) return
    setEditingCategory(category)
    setForm({
      name: category.name,
      description: category.description || '',
      imageUrl: category.imageUrl || '',
      isActive: category.isActive,
      salonId: '',
    })
    setIsFormOpen(true)
  }

  const handleImageChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      toast.error('Choose a JPEG, PNG, WEBP, or GIF image up to 10 MB.')
      return
    }
    setUploadingImage(true)
    try {
      const imageUrl = await salonService.uploadCategoryImage(file)
      setForm((current) => ({ ...current, imageUrl }))
      toast.success('Category image uploaded.')
    } catch (error) {
      toast.error(requestError(error))
    } finally {
      setUploadingImage(false)
    }
  }

  const saveCategory = () => {
    if (saveMutation.isPending || uploadingImage) return
    const name = form.name.trim()
    if (name.length < 2 || name.length > 120) {
      toast.error('Enter a category name between 2 and 120 characters.')
      return
    }
    if (!isAdmin && !editingCategory && !selectedSalonId) {
      toast.error('Select a salon for this category.')
      return
    }
    const payload: CategoryPayload = {
      name,
      description: form.description.trim() || null,
      imageUrl: form.imageUrl || null,
      isActive: form.isActive,
      ...(!isAdmin && !editingCategory ? { salonId: selectedSalonId } : {}),
    }
    saveMutation.mutate({ id: editingCategory?.id, payload })
  }

  const canManageCategory = (category: Category) => isAdmin || Boolean(category.vendorId)
  const clearFilters = () => {
    setSearch('')
    setDebouncedSearch('')
    setStatus('')
    setType('')
    setPage(1)
  }

  const renderCategoryImage = (category: Category, size = 'h-11 w-11') => (
    <div className={`${size} flex shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/40 text-muted-foreground`}>
      {category.imageUrl
        ? <img src={category.imageUrl} alt={`${category.name} category`} loading="lazy" className="h-full w-full object-cover" />
        : <ImageIcon className="h-5 w-5" />}
    </div>
  )

  if (permissionsLoading) {
    return <div className="p-8 text-center text-muted-foreground">Loading category permissions…</div>
  }

  const errorState = categoriesQuery.isError && !categoriesQuery.data

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Layers className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{text('modules.category.global_title', 'Categories')}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{text('modules.category.global_description', 'Manage global and salon-specific service categories.')}</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => void categoriesQuery.refetch()} disabled={categoriesQuery.isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${categoriesQuery.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          {canCreate && <Button type="button" onClick={openCreateForm}><Plus className="mr-2 h-4 w-4" />{text('modules.category.create', 'Add Category')}</Button>}
        </div>
      </header>

      <Alert variant="warning" className="border-orange-500/20 bg-orange-500/5">
        <AlertCircle className="h-4 w-4 text-orange-500" />
        <AlertTitle className="font-semibold text-orange-600">{text('modules.category.important', 'Category deactivation')}</AlertTitle>
        <AlertDescription className="text-orange-700/80">
          {text('modules.category.deactivation_warning', 'Deactivating a category also disables its associated services. Existing category history is preserved.')}
        </AlertDescription>
      </Alert>

      <section className="rounded-xl border bg-card shadow-sm">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search categories"
              placeholder={text('modules.category.search', 'Search category name...')}
              className="h-10 pl-9 pr-9"
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1) }}
            />
            {search && <Button type="button" variant="ghost" size="icon" aria-label="Clear search" className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2" onClick={() => { setSearch(''); setDebouncedSearch(''); setPage(1) }}><X className="h-4 w-4" /></Button>}
          </div>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Filter by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => { setStatus(event.target.value as StatusFilter); setPage(1) }}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <select aria-label="Filter by category type" className="h-10 rounded-md border bg-background px-3 text-sm" value={type} onChange={(event) => { setType(event.target.value as TypeFilter); setPage(1) }}>
              <option value="">All category types</option>
              <option value="global">Global</option>
              <option value="vendor">Vendor-specific</option>
            </select>
            <Button type="button" variant="outline" onClick={clearFilters}>Clear filters</Button>
          </div>
        </div>

        {search.trim() !== debouncedSearch && <div role="status" className="border-b px-4 py-2 text-sm text-muted-foreground">Searching categories…</div>}
        {categoriesQuery.isError && categoriesQuery.data && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            <span>Could not refresh categories: {requestError(categoriesQuery.error)} Showing the last loaded results.</span>
            <Button type="button" size="sm" variant="outline" onClick={() => void categoriesQuery.refetch()}>Retry</Button>
          </div>
        )}

        {errorState ? (
          <div role="alert" className="flex flex-col items-center gap-3 p-10 text-center">
            <p className="text-sm text-destructive">{requestError(categoriesQuery.error)}</p>
            <Button type="button" variant="outline" onClick={() => void categoriesQuery.refetch()}>Retry</Button>
          </div>
        ) : categoriesQuery.isLoading && categories.length === 0 ? (
          <div className="space-y-3 p-4" aria-label="Loading categories">
            {Array.from({ length: 5 }, (_, index) => <div key={index} className="flex animate-pulse items-center gap-4 rounded-lg border p-4"><div className="h-11 w-11 rounded-lg bg-muted" /><div className="flex-1 space-y-2"><div className="h-4 w-1/3 rounded bg-muted" /><div className="h-3 w-2/3 rounded bg-muted" /></div></div>)}
          </div>
        ) : categories.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center sm:p-14">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><Layers className="h-6 w-6" /></div>
            <div><h2 className="font-semibold">No categories found.</h2><p className="mt-1 text-sm text-muted-foreground">Try changing your search or filters.</p></div>
            {canCreate && <Button type="button" onClick={openCreateForm}><Plus className="mr-2 h-4 w-4" />Add Category</Button>}
          </div>
        ) : (
          <>
            <div className="divide-y md:hidden">
              {categories.map((category) => {
                const canManage = canManageCategory(category)
                return <article key={category.id} className="space-y-3 p-4">
                  <div className="flex items-start gap-3">
                    {renderCategoryImage(category)}
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-semibold">{category.name}</h2>
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{category.description || 'No description.'}</p>
                    </div>
                    <Badge variant={category.isActive ? 'default' : 'secondary'}>{category.isActive ? text('modules.category.active', 'Active') : text('modules.category.inactive', 'Inactive')}</Badge>
                  </div>
                  <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                    <span>{category.vendorId ? 'Vendor-specific' : 'Global'} · Created {categoryDate(category.createdAt)}</span>
                    <span>{category._count?.services ?? 0} services</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => setViewingCategory(category)}><Eye className="mr-1 h-4 w-4" />View</Button>
                    {canEdit && canManage && <Button type="button" size="sm" variant="outline" onClick={() => openEditForm(category)}><Pencil className="mr-1 h-4 w-4" />Edit</Button>}
                    {canDelete && canManage && <Button type="button" size="sm" variant="outline" onClick={() => setCategoryToDelete(category)}><Trash2 className="mr-1 h-4 w-4 text-destructive" />Deactivate</Button>}
                  </div>
                </article>
              })}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-muted/40 text-left">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Description</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Services</th>
                    <th className="px-4 py-3 font-semibold">Created</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((category) => {
                    const canManage = canManageCategory(category)
                    return <tr key={category.id} className="border-t transition-colors hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">{renderCategoryImage(category, 'h-10 w-10')}<span className="font-medium">{category.name}</span></div>
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-muted-foreground">{category.description || '—'}</td>
                      <td className="px-4 py-3"><Badge variant="outline">{category.vendorId ? 'Vendor' : 'Global'}</Badge></td>
                      <td className="px-4 py-3">                      <Badge variant={category.isActive ? 'default' : 'secondary'}>{category.isActive ? text('modules.category.active', 'Active') : text('modules.category.inactive', 'Inactive')}</Badge></td>
                      <td className="px-4 py-3">{category._count?.services ?? 0}</td>
                      <td className="px-4 py-3 text-muted-foreground">{categoryDate(category.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <Button type="button" size="icon" variant="ghost" aria-label={`View ${category.name}`} onClick={() => setViewingCategory(category)}><Eye className="h-4 w-4" /></Button>
                          {canEdit && canManage && <Button type="button" size="icon" variant="ghost" aria-label={`Edit ${category.name}`} onClick={() => openEditForm(category)}><Pencil className="h-4 w-4" /></Button>}
                          {canDelete && canManage && <Button type="button" size="icon" variant="ghost" aria-label={`Deactivate ${category.name}`} onClick={() => setCategoryToDelete(category)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                        </div>
                      </td>
                    </tr>
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {categoriesQuery.isFetching && categories.length > 0 && <p role="status" className="border-t px-4 py-2 text-sm text-muted-foreground">Updating categories…</p>}
        {!categoriesQuery.isError && pagination && categories.length > 0 && (
          <div className="px-4">
            <InventoryPagination
              page={page}
              pages={pagination.totalPages}
              total={pagination.totalRecords}
              limit={limit}
              isFetching={categoriesQuery.isFetching || search.trim() !== debouncedSearch}
              setPage={setPage}
              setLimit={(value) => { setLimit(value); setPage(1) }}
            />
          </div>
        )}
      </section>

      <Dialog open={isFormOpen} onOpenChange={(open) => {
        if (saveMutation.isPending || uploadingImage) return
        setIsFormOpen(open)
        if (!open) { setEditingCategory(null); setForm(emptyForm) }
      }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editingCategory ? 'Edit category' : 'Add category'}</DialogTitle>
            <DialogDescription>{editingCategory ? 'Update category information and status.' : isAdmin ? 'Create a global service category.' : 'Create a category for one of your authorized salons.'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-5 py-2">
            <div className="space-y-2">
              <Label htmlFor="category-name">Category name <span className="text-destructive">*</span></Label>
              <Input id="category-name" maxLength={120} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} autoComplete="off" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="category-description">Description</Label>
              <Textarea id="category-description" maxLength={1000} rows={3} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} />
              <p className="text-right text-xs text-muted-foreground">{form.description.length}/1000</p>
            </div>
            {!isAdmin && !editingCategory && <div className="space-y-2">
              <Label htmlFor="category-salon">Salon <span className="text-destructive">*</span></Label>
              <select id="category-salon" value={selectedSalonId} onChange={(event) => setForm((current) => ({ ...current, salonId: event.target.value }))} disabled={salonsQuery.isLoading || salonsQuery.isError} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                <option value="">{salonsQuery.isLoading ? 'Loading salons…' : 'Select a salon'}</option>
                {availableSalons.map((salon) => <option key={salon.id} value={salon.id}>{salon.name}</option>)}
              </select>
              {salonsQuery.isError && <p role="alert" className="text-sm text-destructive">{requestError(salonsQuery.error)} <button type="button" className="underline" onClick={() => void salonsQuery.refetch()}>Retry</button></p>}
            </div>}
            <div className="space-y-2">
              <Label htmlFor="category-image">Category image</Label>
              <Input id="category-image" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => void handleImageChange(event)} disabled={uploadingImage || saveMutation.isPending} />
              <p className="text-xs text-muted-foreground">JPEG, PNG, WEBP, or GIF up to 10 MB.</p>
              {form.imageUrl && <div className="flex items-center gap-3 rounded-lg border p-3">
                <img src={form.imageUrl} alt="Category preview" className="h-16 w-16 rounded-md object-cover" />
                <Button type="button" variant="outline" size="sm" onClick={() => setForm((current) => ({ ...current, imageUrl: '' }))}>Remove image</Button>
              </div>}
            </div>
            <div className="flex items-center justify-between rounded-lg border p-4">
              <div><Label htmlFor="category-status">Active</Label><p className="text-sm text-muted-foreground">Inactive categories are not available for new services.</p></div>
              <Switch id="category-status" checked={form.isActive} onCheckedChange={(isActive) => setForm((current) => ({ ...current, isActive }))} />
            </div>
          </div>
          <DialogFooter className="flex-col-reverse sm:flex-row">
            <Button type="button" variant="outline" onClick={() => setIsFormOpen(false)} disabled={saveMutation.isPending || uploadingImage}>Cancel</Button>
            <Button type="button" onClick={saveCategory} disabled={saveMutation.isPending || uploadingImage || (salonsQuery.isLoading && !isAdmin)}>
              {(saveMutation.isPending || uploadingImage) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {saveMutation.isPending ? 'Saving…' : uploadingImage ? 'Uploading image…' : editingCategory ? 'Save changes' : 'Create category'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(viewingCategory)} onOpenChange={(open) => { if (!open) setViewingCategory(null) }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>Category details</DialogTitle><DialogDescription>Category information and current usage.</DialogDescription></DialogHeader>
          {viewingCategory && <div className="space-y-4">
            <div className="flex items-center gap-4">{renderCategoryImage(viewingCategory, 'h-16 w-16')}<div><h2 className="text-lg font-semibold">{viewingCategory.name}</h2><Badge variant={viewingCategory.isActive ? 'default' : 'secondary'}>{viewingCategory.isActive ? 'Active' : 'Inactive'}</Badge></div></div>
            <dl className="grid gap-4 rounded-lg bg-muted/40 p-4 sm:grid-cols-2">
              <div><dt className="text-xs text-muted-foreground">Type</dt><dd className="mt-1 font-medium">{viewingCategory.vendorId ? 'Vendor-specific' : 'Global'}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Services</dt><dd className="mt-1 font-medium">{viewingCategory._count?.services ?? 0}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Created</dt><dd className="mt-1 font-medium">{categoryDate(viewingCategory.createdAt)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Updated</dt><dd className="mt-1 font-medium">{categoryDate(viewingCategory.updatedAt)}</dd></div>
            </dl>
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">{viewingCategory.description || 'No description provided.'}</p>
          </div>}
          <DialogFooter><Button type="button" variant="outline" onClick={() => setViewingCategory(null)}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(categoryToDelete)} onOpenChange={(open) => { if (!open && !deleteMutation.isPending) setCategoryToDelete(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate category?</AlertDialogTitle>
            <AlertDialogDescription>
              {categoryToDelete ? `Deactivate "${categoryToDelete.name}"? Its associated services will also be disabled. Existing records will be preserved.` : 'This action cannot be undone.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={deleteMutation.isPending} onClick={(event) => {
              event.preventDefault()
              if (categoryToDelete && !deleteMutation.isPending) deleteMutation.mutate(categoryToDelete.id)
            }}>
              {deleteMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
