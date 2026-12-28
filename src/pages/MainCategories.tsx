import { useEffect, useState, type ChangeEvent } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Eye, Image as ImageIcon, Loader2, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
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
import { mainCategoriesService, type MainCategory, type MainCategoryHomeSettings } from '@/services/main-categories.service'

type FormState = {
  name: string
  description: string
  status: boolean
  showOnCustomerHome: boolean
  isFeatured: boolean
  displayOrder: string
  imageFile: File | null
  imageUrl: string
}

const emptyForm: FormState = {
  name: '',
  description: '',
  status: true,
  showOnCustomerHome: true,
  isFeatured: false,
  displayOrder: '0',
  imageFile: null,
  imageUrl: '',
}

const errorText = (error: unknown) => {
  const response = (error as { response?: { data?: { message?: string } } })?.response
  return response?.data?.message || (error as { message?: string })?.message || 'Unable to complete the request.'
}

const dateText = (value?: string) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString()
}

export default function MainCategories() {
  const queryClient = useQueryClient()
  const { hasPermission } = usePermissionContext()
  const canCreate = hasPermission('categories.create')
  const canEdit = hasPermission('categories.edit')
  const canDelete = hasPermission('categories.delete')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<MainCategory | null>(null)
  const [viewing, setViewing] = useState<MainCategory | null>(null)
  const [deleting, setDeleting] = useState<MainCategory | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [imagePreview, setImagePreview] = useState('')
  const [settingsDraft, setSettingsDraft] = useState<MainCategoryHomeSettings>({ enabled: true, maxCategories: 8 })

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const listQuery = useQuery({
    queryKey: ['main-categories', debouncedSearch, status, page, limit],
    queryFn: () => mainCategoriesService.list({
      search: debouncedSearch || undefined,
      status,
      page,
      limit,
      sortBy: 'displayOrder',
      sortOrder: 'asc',
    }),
    placeholderData: keepPreviousData,
  })
  const settingsQuery = useQuery({ queryKey: ['main-category-home-settings'], queryFn: mainCategoriesService.getHomeSettings })

  useEffect(() => {
    if (settingsQuery.data) setSettingsDraft(settingsQuery.data)
  }, [settingsQuery.data])

  const saveMutation = useMutation({
    mutationFn: async () => {
      const data = new FormData()
      data.append('name', form.name.trim())
      data.append('description', form.description.trim())
      data.append('status', String(form.status))
      data.append('showOnCustomerHome', String(form.showOnCustomerHome))
      data.append('isFeatured', String(form.isFeatured))
      data.append('displayOrder', form.displayOrder)
      if (form.imageFile) data.append('image', form.imageFile)
      else if (!imagePreview) data.append('imageUrl', '')
      return editing ? mainCategoriesService.update(editing.id, data) : mainCategoriesService.create(data)
    },
    onSuccess: async () => {
      toast.success(editing ? 'Main category updated.' : 'Main category created.')
      setFormOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['main-categories'] })
    },
    onError: (error) => toast.error(errorText(error)),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => mainCategoriesService.remove(id),
    onSuccess: async () => {
      toast.success('Main category deleted.')
      setDeleting(null)
      await queryClient.invalidateQueries({ queryKey: ['main-categories'] })
    },
    onError: (error) => toast.error(errorText(error)),
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => mainCategoriesService.setStatus(id, isActive),
    onSuccess: async () => {
      toast.success('Category status updated.')
      await queryClient.invalidateQueries({ queryKey: ['main-categories'] })
    },
    onError: (error) => toast.error(errorText(error)),
  })

  const settingsMutation = useMutation({
    mutationFn: () => mainCategoriesService.updateHomeSettings(settingsDraft),
    onSuccess: async () => {
      toast.success('Customer home settings saved.')
      await queryClient.invalidateQueries({ queryKey: ['main-category-home-settings'] })
      await queryClient.invalidateQueries({ queryKey: ['customer-main-categories'] })
    },
    onError: (error) => toast.error(errorText(error)),
  })

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm)
    setImagePreview('')
    setFormOpen(true)
  }

  const openEdit = (category: MainCategory) => {
    setEditing(category)
    setForm({
      name: category.name,
      description: category.description || '',
      status: category.isActive !== false,
      showOnCustomerHome: category.showOnCustomerHome !== false,
      isFeatured: Boolean(category.isFeatured),
      displayOrder: String(category.displayOrder ?? 0),
      imageFile: null,
      imageUrl: category.imageUrl || '',
    })
    setImagePreview(category.imageUrl || '')
    setFormOpen(true)
  }

  const chooseImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Please select a JPG, PNG, or WebP image.')
      event.target.value = ''
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be 5 MB or smaller.')
      event.target.value = ''
      return
    }
    setForm((current) => ({ ...current, imageFile: file }))
    setImagePreview(URL.createObjectURL(file))
  }

  const categories = listQuery.data?.categories || []
  const pagination = listQuery.data?.pagination

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Main Categories</h1>
          <p className="text-sm text-muted-foreground">Manage global categories and customer home visibility.</p>
        </div>
        {canCreate && <Button onClick={openCreate}><Plus className="mr-2 h-4 w-4" />Add Main Category</Button>}
      </div>

      {listQuery.isError && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Unable to load categories</AlertTitle><AlertDescription>{errorText(listQuery.error)}</AlertDescription></Alert>}

      <section className="rounded-xl border bg-card p-4 md:p-5">
        <div className="mb-4">
          <h2 className="font-semibold">Customer Home Page Settings</h2>
          <p className="text-sm text-muted-foreground">Configure the category section shown to customers.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-[1fr_220px_auto] md:items-end">
          <div className="flex items-center justify-between rounded-lg border p-3">
            <Label htmlFor="home-enabled">Enable categories section</Label>
            <Switch id="home-enabled" checked={settingsDraft.enabled} onCheckedChange={(enabled) => setSettingsDraft((current) => ({ ...current, enabled }))} />
          </div>
          <div>
            <Label htmlFor="max-categories">Maximum categories</Label>
            <Input id="max-categories" type="number" min={1} max={500} value={settingsDraft.maxCategories} onChange={(event) => setSettingsDraft((current) => ({ ...current, maxCategories: Math.max(1, Number(event.target.value) || 1) }))} />
          </div>
          <Button onClick={() => settingsMutation.mutate()} disabled={settingsMutation.isPending || settingsQuery.isLoading}>
            {settingsMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save Settings
          </Button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {categories.filter((category) => category.showOnCustomerHome !== false).slice(0, settingsDraft.maxCategories).map((category) => (
            <span key={category.id} className="rounded-full border bg-background px-3 py-1 text-xs">{category.name}</span>
          ))}
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center gap-3 border-b p-4">
          <div className="relative min-w-64 flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search category name..." />
          </div>
          <select className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => { setStatus(event.target.value as typeof status); setPage(1) }}>
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left">
              <tr>{['Image', 'Category Name', 'Slug', 'Description', 'Status', 'Home', 'Order', 'Created', 'Actions'].map((heading) => <th key={heading} className="whitespace-nowrap px-4 py-3 font-medium">{heading}</th>)}</tr>
            </thead>
            <tbody>
              {listQuery.isLoading ? (
                <tr><td colSpan={9} className="p-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" /></td></tr>
              ) : categories.map((category) => (
                <tr key={category.id} className="border-b last:border-0">
                  <td className="px-4 py-3">{category.imageUrl ? <img src={category.imageUrl} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-muted"><ImageIcon className="h-5 w-5 text-muted-foreground" /></div>}</td>
                  <td className="px-4 py-3 font-medium">{category.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">{category.slug}</td>
                  <td className="max-w-64 px-4 py-3 text-muted-foreground">{category.description || '—'}</td>
                  <td className="px-4 py-3"><Badge variant={category.isActive === false ? 'secondary' : 'default'}>{category.isActive === false ? 'Inactive' : 'Active'}</Badge></td>
                  <td className="px-4 py-3">{category.showOnCustomerHome ? 'Visible' : 'Hidden'}</td>
                  <td className="px-4 py-3">{category.displayOrder}</td>
                  <td className="whitespace-nowrap px-4 py-3">{dateText(category.createdAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" onClick={() => setViewing(category)} title="View"><Eye className="h-4 w-4" /></Button>
                      {canEdit && <Button size="icon" variant="ghost" onClick={() => openEdit(category)} title="Edit"><Pencil className="h-4 w-4" /></Button>}
                      {canEdit && <Switch aria-label={`Activate ${category.name}`} checked={category.isActive !== false} onCheckedChange={(checked) => statusMutation.mutate({ id: category.id, isActive: checked })} />}
                      {canDelete && <Button size="icon" variant="ghost" onClick={() => setDeleting(category)} title="Delete"><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                    </div>
                  </td>
                </tr>
              ))}
              {!listQuery.isLoading && categories.length === 0 && <tr><td colSpan={9} className="p-10 text-center text-muted-foreground">No main categories found.</td></tr>}
            </tbody>
          </table>
        </div>
        {pagination && <div className="flex items-center justify-between gap-3 border-t p-4 text-sm">
          <span>{pagination.total} records</span>
          <div className="flex items-center gap-2">
            <select className="h-9 rounded-md border bg-background px-2" value={limit} onChange={(event) => { setLimit(Number(event.target.value)); setPage(1) }}>{[10, 20, 50].map((value) => <option key={value} value={value}>{value} / page</option>)}</select>
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
            <span>Page {page} of {pagination.totalPages || 1}</span>
            <Button variant="outline" size="sm" disabled={page >= (pagination.totalPages || 1)} onClick={() => setPage((value) => value + 1)}>Next</Button>
          </div>
        </div>}
      </section>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? 'Edit Main Category' : 'Add Main Category'}</DialogTitle><DialogDescription>Configure category details and customer home visibility.</DialogDescription></DialogHeader>
          <form onSubmit={(event) => { event.preventDefault(); if (!form.name.trim()) { toast.error('Category name is required.'); return } saveMutation.mutate() }} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label>Category Name</Label><Input value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></div>
              <div className="space-y-2"><Label>Display Order</Label><Input type="number" min={0} value={form.displayOrder} onChange={(event) => setForm((current) => ({ ...current, displayOrder: event.target.value }))} /></div>
            </div>
            <div className="space-y-2"><Label>Category Description</Label><Textarea value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></div>
            <div className="space-y-2"><Label>Category Image</Label>{imagePreview && <img src={imagePreview} alt="Category preview" className="h-40 w-full rounded-lg object-cover" />}<Input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseImage} />{imagePreview && <Button type="button" variant="outline" size="sm" onClick={() => { setImagePreview(''); setForm((current) => ({ ...current, imageFile: null, imageUrl: '' })) }}><X className="mr-2 h-4 w-4" />Remove image</Button>}</div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="flex items-center justify-between rounded-lg border p-3"><Label>Status</Label><Switch checked={form.status} onCheckedChange={(status) => setForm((current) => ({ ...current, status }))} /></div>
              <div className="flex items-center justify-between rounded-lg border p-3"><Label>Home visible</Label><Switch checked={form.showOnCustomerHome} onCheckedChange={(showOnCustomerHome) => setForm((current) => ({ ...current, showOnCustomerHome }))} /></div>
              <div className="flex items-center justify-between rounded-lg border p-3"><Label>Featured</Label><Switch checked={form.isFeatured} onCheckedChange={(isFeatured) => setForm((current) => ({ ...current, isFeatured }))} /></div>
            </div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button><Button type="submit" disabled={saveMutation.isPending}>{saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save Category</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(viewing)} onOpenChange={(open) => { if (!open) setViewing(null) }}>
        <DialogContent>{viewing && <><DialogHeader><DialogTitle>{viewing.name}</DialogTitle><DialogDescription>{viewing.slug}</DialogDescription></DialogHeader>{viewing.imageUrl && <img src={viewing.imageUrl} alt="" className="h-52 w-full rounded-lg object-cover" />}<p className="text-sm text-muted-foreground">{viewing.description || 'No description.'}</p><div className="grid grid-cols-2 gap-3 text-sm"><span>Status: {viewing.isActive === false ? 'Inactive' : 'Active'}</span><span>Home: {viewing.showOnCustomerHome ? 'Visible' : 'Hidden'}</span><span>Featured: {viewing.isFeatured ? 'Yes' : 'No'}</span><span>Order: {viewing.displayOrder}</span></div></>}</DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open) setDeleting(null) }}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete main category?</AlertDialogTitle><AlertDialogDescription>This action cannot be undone. The category will be removed from category management.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => deleting && deleteMutation.mutate(deleting.id)}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
