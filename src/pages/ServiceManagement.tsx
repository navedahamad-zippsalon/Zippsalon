import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from '@tanstack/react-query'
import { salonService, type Service, type Combo } from '@/services/service.service'
import { generativeService } from '@/services/generative.service'
import { useAuthStore } from '@/store/useAuthStore'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import {
    Scissors,
    Plus,
    Edit,
    Sparkles,
    Upload,
    X,
    Loader2,
    Package,
    Layers,
    IndianRupee,
    Clock,
    CheckCircle2,
    Image as ImageIcon,
    ChevronLeft,
    ChevronRight,
    Trash2,
} from 'lucide-react'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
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
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from '@/lib/utils'
import { AdminFilterPanel } from '@/components/admin/AdminFilterPanel'
import SearchableSelect, { type SearchableOptionPage } from '@/components/filters/SearchableSelect'
import { useSalonBranchFilter } from '@/hooks/useSalonBranchFilter'
import type { ServiceAdminFilters } from '@/types/admin-filters'
import { Can, usePermissionContext } from '@/components/PermissionGuard'

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'
const AI_IMAGE_PERMISSION = 'services.ai-image.generate'
const SERVICE_IMAGE_MAX_BYTES = 10 * 1024 * 1024

type ServiceRequestError = {
    response?: {
        status?: number
        data?: {
            code?: string
            message?: string
            errors?: Array<{ message?: string }>
        }
    }
    message?: string
}

const loadServiceLookup = (
    type: 'vendors' | 'salons' | 'branches',
    scope: { vendorId?: string; salonId?: string } = {},
) => async (search: string, page: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    const result = await salonService.getServiceLookups(type, { ...scope, search: search || undefined, page, limit: 10 }, signal)
    return {
        items: result.data,
        hasMore: page < result.pagination.totalPages,
        nextPage: page + 1,
    }
}

const loadServiceCategories = async (search: string, page: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
    const result = await salonService.getCategoriesPage({ search: search || undefined, page, limit: 20 }, signal)
    return {
        items: result.categories.map(({ id, name }) => ({ id, name })),
        hasMore: result.pagination.hasNextPage,
        nextPage: page + 1,
    }
}

const serviceErrorMessage = (error: unknown, fallback = 'Failed to save service.') => {
    const requestError = error as ServiceRequestError
    const response = requestError?.response
    const code = response?.data?.code
    if (response?.status === 401) return 'Your session has expired. Please sign in again.'
    if (response?.status === 403) return response?.data?.message || 'You are not authorized to manage services in this location.'
    if (response?.status === 404) return response?.data?.message || 'The selected service or location could not be found.'
    if (code === 'SERVICE_BRANCH_SALON_MISMATCH') return 'Selected branch does not belong to the selected salon.'
    if (code === 'SERVICE_VENDOR_SALON_MISMATCH') return 'Selected salon does not belong to the selected vendor.'
    if (response?.status === 409) return response?.data?.message || 'A conflicting service already exists.'
    if (response?.status === 422) return response?.data?.message || response?.data?.errors?.map(item => item.message).filter(Boolean).join(' ') || 'Please check the service details and try again.'
    if (response?.status && response.status >= 500) return 'The server could not save the service. Please try again.'
    return response?.data?.message || (error instanceof Error ? error.message : requestError?.message) || fallback
}

const aiImageErrorMessage = (error: unknown) => {
    const response = (error as ServiceRequestError)?.response
    const code = response?.data?.code
    if (code === 'AI_IMAGE_ACCESS_DENIED' || code === 'SUBSCRIPTION_FEATURE_REQUIRED' || response?.status === 403) {
        return 'AI image generation is not enabled for your account. Please contact the administrator.'
    }
    if (code === 'AI_PROVIDER_NOT_CONFIGURED') return 'AI image generation is not configured. You can still upload an image manually.'
    if (response?.status === 401) return 'Your session has expired. Please sign in again.'
    if (response?.status === 429) return response?.data?.message || 'AI image generation is rate-limited. Please try again shortly.'
    if (response?.status && response.status >= 500) return 'AI image generation is temporarily unavailable. Manual upload is still available.'
    return response?.data?.message || (error instanceof Error ? error.message : 'Unable to generate an image. Manual upload is still available.')
}

export default function ServiceManagement() {
    const navigate = useNavigate()
    const queryClient = useQueryClient()
    const { user } = useAuthStore()
    const { hasPermission, hasModuleAccess, refreshPermissions } = usePermissionContext()
    const hasBranchAccess = hasModuleAccess('branches')
    const isAdmin = user?.roles.includes('ADMIN') || user?.roles.includes('SUPER_ADMIN')
    const isVendor = user?.roles.includes('VENDOR')

    const [activeTab, setActiveTab] = useState<'services' | 'combos'>('services')
    const [search, setSearch] = useState('')
    const [debouncedSearch, setDebouncedSearch] = useState('')
    const [page, setPage] = useState(1)
    const [draftFilters, setDraftFilters] = useState<ServiceAdminFilters>({})
    const [filters, setFilters] = useState<ServiceAdminFilters>({})
    const [isExporting, setIsExporting] = useState(false)

    // Salon & Branch options hook
    const { vendorOptions, isVendorsLoading, salonOptions, isSalonsLoading, branchOptions, isBranchesLoading } = useSalonBranchFilter(draftFilters.salonId, draftFilters.vendorId)
    useEffect(() => {
        if (hasBranchAccess) return
        setDraftFilters(current => ({ ...current, branchId: undefined }))
        setFilters(current => ({ ...current, branchId: undefined }))
        setServiceForm(current => ({ ...current, branchId: '', branchName: '' }))
        setComboForm(current => ({ ...current, branchId: '', branchName: '' }))
    }, [hasBranchAccess])

    const [isServiceModalOpen, setIsServiceModalOpen] = useState(false)
    const [editingService, setEditingService] = useState<Service | null>(null)
    const [serviceToDelete, setServiceToDelete] = useState<Service | null>(null)
    const [serviceForm, setServiceForm] = useState({
        name: '',
        description: '',
        categoryId: '',
        basePrice: '',
        baseDuration: '',
        isActive: true,
        images: [] as string[],
        vendorId: '',
        vendorName: '',
        salonId: '',
        salonName: '',
        branchId: '',
        branchName: '',
    })
    const [aiPrompt, setAiPrompt] = useState('')
    const [generatedImage, setGeneratedImage] = useState<string | null>(null)
    const [isGenerating, setIsGenerating] = useState(false)
    const imageInputRef = useRef<HTMLInputElement>(null)
    const selectedSalonId = serviceForm.salonId
    const selectedSalonName = serviceForm.salonName
    const selectedBranchId = serviceForm.branchId
    const selectedBranchName = serviceForm.branchName
    const canGenerateServiceImage = hasPermission(AI_IMAGE_PERMISSION)

    // Server-side filtered services for table view
    const { data: adminServicesData, isLoading: isServicesLoading, isFetching: isServicesFetching, isError: isServicesError, refetch: refetchServices } = useQuery({
        queryKey: ['services', isVendor ? 'vendor' : 'admin', page, debouncedSearch, filters.vendorId || '', filters.salonId || '', hasBranchAccess ? filters.branchId || '' : '', filters.status || '', filters.categoryId || ''],
        queryFn: async () => {
            const request = {
                page,
                limit: 10,
                search: debouncedSearch || undefined,
                status: filters.status,
                categoryId: filters.categoryId,
            }
            if (isVendor) {
                // The authenticated backend scope determines the owner. This
                // endpoint returns only the vendor's services, without an
                // admin-only request or a client-supplied vendor id.
                const result = await salonService.getSalonServices((hasBranchAccess && filters.branchId) || filters.salonId || 'all', request)
                return { items: result.data, pagination: result.meta as any }
            }
            return salonService.getAdminServices({ ...request, vendorId: filters.vendorId, salonId: filters.salonId, ...(hasBranchAccess && filters.branchId ? { branchId: filters.branchId } : {}) })
        },
        retry: (attempt, error: any) => error?.response?.status !== 403 && attempt < 1,
    })

    const services = adminServicesData?.items || []
    const totalServices = adminServicesData?.pagination?.total || 0
    const totalPages = adminServicesData?.pagination?.totalPages || 1

    // Combos query for Combos tab
    const {
        data: comboPages,
        fetchNextPage: fetchNextCombos,
        hasNextPage: hasNextCombos,
        isFetchingNextPage: isFetchingNextCombos,
        isLoading: isCombosLoading
    } = useInfiniteQuery({
        queryKey: ['combos', filters.salonId, debouncedSearch],
        queryFn: ({ pageParam = 1 }) => salonService.getCombos((hasBranchAccess && filters.branchId) || filters.salonId || 'all', { page: pageParam, search: debouncedSearch, limit: 10 }),
        getNextPageParam: (lastPage) => (lastPage.meta.page < lastPage.meta.pages ? lastPage.meta.page + 1 : undefined),
        initialPageParam: 1
    })

    const combos = useMemo(() => comboPages?.pages.flatMap(page => page.data) || [], [comboPages])

    // Filter update handler
    const updateFilters = (next: ServiceAdminFilters) => {
        setDraftFilters(next)
        setPage(1)
    }

    const applyFilters = (next = draftFilters, searchValue = search) => {
        setDraftFilters(next)
        setFilters({ ...next, page: 1 })
        setSearch(searchValue)
        setDebouncedSearch(searchValue.trim())
        setPage(1)
    }

    // CSV export handler
    const exportServices = async () => {
        setIsExporting(true)
        try {
            await salonService.exportServices({
                search: debouncedSearch,
                vendorId: filters.vendorId,
                salonId: filters.salonId,
                ...(hasBranchAccess && filters.branchId ? { branchId: filters.branchId } : {}),
                status: filters.status,
                categoryId: filters.categoryId,
            })
            toast.success('Services CSV exported successfully')
        } catch (err: any) {
            toast.error(err.response?.data?.message || err.message || 'Unable to export services')
        } finally {
            setIsExporting(false)
        }
    }

    const [isComboModalOpen, setIsComboModalOpen] = useState(false)
    const [editingCombo, setEditingCombo] = useState<Combo | null>(null)
    const comboImageInputRef = useRef<HTMLInputElement>(null)
    const [comboImageFile, setComboImageFile] = useState<File | null>(null)
    const [comboImagePreview, setComboImagePreview] = useState<string | null>(null)
    const [generatedComboImage, setGeneratedComboImage] = useState<string | null>(null)
    const [comboAiPrompt, setComboAiPrompt] = useState('')
    const [comboForm, setComboForm] = useState({
        name: '',
        description: '',
        price: '',
        duration: '',
        isActive: true,
        serviceIds: [] as string[],
        imageUrl: '',
        vendorId: '',
        vendorName: '',
        salonId: '',
        salonName: '',
        branchId: '',
        branchName: '',
    })

    const handleGenerateImage = async (prompt: string, onGenerated: (imageUrl: string) => void) => {
        if (!canGenerateServiceImage) return
        if (!prompt.trim()) return toast.error("Please enter a prompt for AI")
        setIsGenerating(true)
        try {
            const imageUrl = await generativeService.generateImage(prompt)
            onGenerated(imageUrl)
            toast.success("AI image generated. Choose whether to use it.")
        } catch (error) {
            toast.error(aiImageErrorMessage(error))
        } finally {
            setIsGenerating(false)
        }
    }

    const handleComboImage = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
            toast.error('Choose a JPEG, PNG, WebP, or GIF image.')
            return
        }
        if (file.size > SERVICE_IMAGE_MAX_BYTES) {
            toast.error('Combo images must be 10 MB or smaller.')
            return
        }
        if (comboForm.imageUrl && !window.confirm('Replace the current combo image? The new image will be saved when you save the combo.')) return

        const reader = new FileReader()
        reader.onerror = () => toast.error('Unable to read this image. Please choose another file.')
        reader.onload = () => {
            if (typeof reader.result !== 'string') {
                toast.error('Unable to read this image. Please choose another file.')
                return
            }
            setComboImageFile(file)
            setComboImagePreview(reader.result)
            setGeneratedComboImage(null)
        }
        reader.readAsDataURL(file)
    }

    const handleManualImage = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
            toast.error('Choose a JPEG, PNG, WebP, or GIF image.')
            return
        }
        if (file.size > SERVICE_IMAGE_MAX_BYTES) {
            toast.error('Service images must be 10 MB or smaller.')
            return
        }
        if (serviceForm.images.length >= 3) {
            toast.error('A service can have up to three images.')
            return
        }
        const reader = new FileReader()
        reader.onerror = () => toast.error('Unable to read this image. Please choose another file.')
        reader.onload = () => {
            const imageData = reader.result
            if (typeof imageData !== 'string') {
                toast.error('Unable to read this image. Please choose another file.')
                return
            }
            setServiceForm(current => ({ ...current, images: [...current.images, imageData] }))
        }
        reader.readAsDataURL(file)
    }

    const serviceMutation = useMutation({
        mutationFn: (data: typeof serviceForm) => {
            const includeLocation = !editingService || isAdmin
            const payload = {
                name: data.name.trim(),
                description: data.description,
                categoryId: data.categoryId,
                basePrice: data.basePrice,
                baseDuration: data.baseDuration,
                isActive: data.isActive,
                images: data.images,
                ...(includeLocation ? { salonId: data.salonId } : {}),
                ...(includeLocation && hasBranchAccess && data.branchId ? { branchId: data.branchId } : {}),
                ...(isAdmin && data.vendorId ? { vendorId: data.vendorId } : {}),
            }
            return editingService
                ? salonService.updateService(editingService.id, payload)
                : salonService.createService(data.salonId, payload)
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['services'] })
            queryClient.invalidateQueries({ queryKey: ['booking-services'] })
            setGeneratedImage(null)
            if (editingService) {
                toast.success('Service updated successfully')
                setIsServiceModalOpen(false)
            } else {
                toast.success('Service created successfully')
                setIsServiceModalOpen(false)
            }
        },
        onError: (err: any) => toast.error(serviceErrorMessage(err))
    })

    const submitService = () => {
        if (isAdmin && !serviceForm.vendorId) return toast.error('Please select Vendor.')
        if (!selectedSalonId) return toast.error('Please select Salon.')
        if (hasBranchAccess && branchOptions.length > 0 && !selectedBranchId) {
            return toast.error('Please select Branch.')
        }
        serviceMutation.mutate({
            ...serviceForm,
            salonId: selectedSalonId,
            salonName: selectedSalonName,
            branchId: hasBranchAccess ? selectedBranchId : '',
            branchName: hasBranchAccess ? selectedBranchName : '',
        })
    }

    const deleteServiceMutation = useMutation({
        mutationFn: (serviceId: string) => {
            if (!serviceId?.trim()) throw new Error('A valid service is required.')
            return salonService.deleteService(serviceId)
        },
        onSuccess: (_result, serviceId) => {
            // Keep the currently visible page responsive while React Query
            // refreshes the server-authoritative, paginated result.
            queryClient.setQueriesData({ queryKey: ['services'] }, (current: any) => {
                if (!current?.items) return current
                return {
                    ...current,
                    items: current.items.filter((service: Service) => service.id !== serviceId),
                    pagination: current.pagination
                        ? { ...current.pagination, total: Math.max(Number(current.pagination.total || 1) - 1, 0) }
                        : current.pagination,
                }
            })
            if (services.length === 1 && page > 1) setPage(current => current - 1)
            toast.success('Service deleted successfully')
            queryClient.invalidateQueries({ queryKey: ['services'] })
            queryClient.invalidateQueries({ queryKey: ['booking-services'] })
            setServiceToDelete(null)
        },
        onError: (err: unknown) => toast.error(serviceErrorMessage(err, 'Unable to delete service.')),
    })

    const comboMutation = useMutation({
        mutationFn: ({ data, image }: { data: typeof comboForm; image: File | null }) => {
            const payload = {
                name: data.name,
                description: data.description,
                price: data.price,
                duration: data.duration,
                isActive: data.isActive,
                serviceIds: data.serviceIds,
                imageUrl: data.imageUrl,
                salonId: data.salonId,
                ...(hasBranchAccess && data.branchId ? { branchId: data.branchId } : {}),
                ...(isAdmin && data.vendorId ? { vendorId: data.vendorId } : {}),
            }
            return editingCombo
                ? salonService.updateCombo(editingCombo.id, payload, image || undefined)
                : salonService.createCombo(data.salonId, payload, image || undefined)
        },
        onSuccess: () => {
            toast.success(`Combo ${editingCombo ? 'updated' : 'created'} successfully`)
            queryClient.invalidateQueries({ queryKey: ['combos'] })
            setComboImageFile(null)
            setComboImagePreview(null)
            setGeneratedComboImage(null)
            setComboAiPrompt('')
            setIsComboModalOpen(false)
        },
        onError: (error: unknown) => toast.error(serviceErrorMessage(error))
    })

    const submitCombo = () => {
        if (isAdmin && !comboForm.vendorId) return toast.error('Please select Vendor.')
        if (!comboForm.salonId) return toast.error('Please select Salon.')
        if (hasBranchAccess && !comboForm.branchId) return toast.error('Please select Branch.')
        comboMutation.mutate({ data: comboForm, image: comboImageFile })
    }

    return (
        <div className="p-8 max-w-7xl mx-auto animate-in fade-in duration-500 space-y-8 pb-20">
            {/* PAGE HEADER */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                    <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
                        <Scissors className="h-8 w-8 text-primary" />
                        Service Management
                    </h1>
                    <p className="text-muted-foreground mt-2">Create and organize services and combos across salons and branches</p>
                </div>

                <div className="flex items-center gap-4">
                    {isAdmin && (
                        <Button variant="outline" onClick={() => (window.location.href = '/categories')}>
                            <Layers className="h-4 w-4 mr-2" />
                            Global Categories
                        </Button>
                    )}
                    {hasPermission('services.edit') && hasPermission('billing.invoice.edit') && (
                        <Button variant="outline" onClick={() => navigate('/services/recommendations')}>
                            Recommended services
                        </Button>
                    )}
                    {(isAdmin || isVendor || hasPermission('services.create')) && (
                    <Button onClick={() => {
                        void refreshPermissions()
                        if (activeTab === 'services') {
                            setEditingService(null)
                            setGeneratedImage(null)
                            setAiPrompt('')
                            setServiceForm({
                                name: '',
                                description: '',
                                categoryId: '',
                                basePrice: '',
                                baseDuration: '',
                                isActive: true,
                                images: [],
                                vendorId: '',
                                vendorName: '',
                                salonId: isVendor ? (salonOptions[0]?.value || '') : '',
                                salonName: isVendor ? (salonOptions[0]?.label || '') : '',
                                branchId: '',
                                branchName: '',
                            })
                            setIsServiceModalOpen(true)
                        } else {
                            setEditingCombo(null)
                            setComboImageFile(null)
                            setComboImagePreview(null)
                            setGeneratedComboImage(null)
                            setComboAiPrompt('')
                            setComboForm({
                                name: '',
                                description: '',
                                price: '',
                                duration: '',
                                isActive: true,
                                serviceIds: [],
                                imageUrl: '',
                                vendorId: '',
                                vendorName: '',
                                salonId: isVendor ? (salonOptions[0]?.value || '') : '',
                                salonName: isVendor ? (salonOptions[0]?.label || '') : '',
                                branchId: '',
                                branchName: '',
                            })
                            setIsComboModalOpen(true)
                        }
                    }} className="shadow-lg shadow-primary/20">
                        <Plus className="h-4 w-4 mr-2" />
                        Add {activeTab === 'services' ? 'Service' : 'Combo'}
                    </Button>
                    )}
                </div>
            </div>

            {/* MAIN CARD */}
            <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden flex flex-col">
                {/* TABS & FILTER PANEL HEADER */}
                <div className="p-4 border-b border-border bg-muted/20 flex flex-wrap items-center justify-between gap-4">
                    <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)} className="w-full sm:w-auto">
                        <TabsList className="h-auto w-full max-w-full gap-1 overflow-hidden rounded-xl border border-border/70 bg-muted/50 p-1.5 shadow-inner sm:w-fit">
                            <TabsTrigger value="services" className="h-9 min-w-0 flex-1 gap-2 rounded-lg px-4 text-sm text-muted-foreground transition-all duration-200 ease-out hover:bg-background/70 hover:text-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm sm:flex-none">
                                <Scissors className="h-4 w-4" aria-hidden="true" />
                                Services Table
                            </TabsTrigger>
                            <TabsTrigger value="combos" className="h-9 min-w-0 flex-1 gap-2 rounded-lg px-4 text-sm text-muted-foreground transition-all duration-200 ease-out hover:bg-background/70 hover:text-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm sm:flex-none">
                                <Package className="h-4 w-4" aria-hidden="true" />
                                Combos
                            </TabsTrigger>
                        </TabsList>
                    </Tabs>
                </div>

                {/* ADMIN FILTER PANEL (Service Module: NO Country, NO City, YES Salon, YES Branch, YES Status) */}
                <div className="p-4 border-b border-border bg-muted/10">
                    <AdminFilterPanel
                        module="services"
                        filters={draftFilters}
                        onChange={updateFilters}
                        deferApply
                        onApplyFilters={(next, nextSearch) => applyFilters(next as ServiceAdminFilters, nextSearch)}
                        onClear={() => {
                            setDraftFilters({})
                            setFilters({})
                            setSearch('')
                            setDebouncedSearch('')
                            setPage(1)
                        }}
                        search={search}
                        onSearchChange={setSearch}
                        searchPlaceholder="Search service by name..."
                        showCountry={false}
                        showCity={false}
                        showVendor
                        vendorOptions={vendorOptions}
                        isVendorsLoading={isVendorsLoading}
                        salonOptions={salonOptions}
                        isSalonsLoading={isSalonsLoading}
                        branchOptions={branchOptions}
                        isBranchesLoading={isBranchesLoading}
                        statusOptions={[
                            { value: 'ACTIVE', label: 'Active' },
                            { value: 'INACTIVE', label: 'Inactive' },
                        ]}
                        totalCount={totalServices}
                        resourceName="services"
                        exporting={isExporting}
                        onExport={hasPermission('services.export') ? exportServices : undefined}
                    />
                </div>

                {/* CONTENT AREA */}
                {activeTab === 'services' ? (
                    <div className="flex-1 overflow-x-auto">
                        <Table>
                            <TableHeader className="bg-muted/50">
                                <TableRow>
                                    <TableHead className="py-3">Service Name</TableHead>
                                    <TableHead className="py-3">Salon Name</TableHead>
                                    {hasBranchAccess && <TableHead className="py-3">Branch Name</TableHead>}
                                    <TableHead className="py-3">Category</TableHead>
                                    <TableHead className="py-3 text-right">Price</TableHead>
                                    <TableHead className="py-3 text-center">Duration</TableHead>
                                    <TableHead className="py-3 text-center">Status</TableHead>
                                    <TableHead className="py-3 text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isServicesLoading || isServicesFetching ? (
                                    <TableRow>
                                        <TableCell colSpan={hasBranchAccess ? 8 : 7} className="h-40 text-center text-muted-foreground">
                                            <div className="flex flex-col items-center justify-center gap-2">
                                                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                                                <span>Loading services...</span>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ) : isServicesError ? (
                                    <TableRow>
                                        <TableCell colSpan={hasBranchAccess ? 8 : 7} className="h-40 text-center text-muted-foreground">
                                            <div className="flex flex-col items-center justify-center gap-3">
                                                <p className="text-base font-medium">Unable to load services.</p>
                                                <Button variant="outline" size="sm" onClick={() => refetchServices()}>
                                                    Retry
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ) : services.length > 0 ? (
                                    services.map((service: Service) => {
                                        const salonName = service.salon?.parent?.name || service.salon?.name || 'Main Salon'
                                        const branchName = service.salon?.parent ? service.salon?.name : 'Head Office'

                                        return (
                                            <TableRow key={service.id} className="hover:bg-muted/50 transition-colors">
                                                <TableCell className="font-medium">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center overflow-hidden shrink-0">
                                                            {service.images?.[0] ? (
                                                                <img
                                                                    src={service.images[0].url.startsWith('http') ? service.images[0].url : `${BASE_URL}${service.images[0].url}`}
                                                                    alt={service.name}
                                                                    className="w-full h-full object-cover"
                                                                />
                                                            ) : (
                                                                <Scissors className="h-4 w-4 text-muted-foreground" />
                                                            )}
                                                        </div>
                                                        <div>
                                                            <p className="font-semibold text-foreground">{service.name}</p>
                                                            {service.description && (
                                                                <p className="text-xs text-muted-foreground line-clamp-1 max-w-[200px]">{service.description}</p>
                                                            )}
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    <span className="font-medium text-foreground">{salonName}</span>
                                                </TableCell>
                                                {hasBranchAccess && <TableCell>
                                                    <Badge variant="outline" className="text-xs font-normal">
                                                        {branchName}
                                                    </Badge>
                                                </TableCell>}
                                                <TableCell>
                                                    <span className="text-sm text-muted-foreground">
                                                        {service.category?.name || 'General'}
                                                    </span>
                                                </TableCell>
                                                <TableCell className="text-right font-bold text-foreground">
                                                    ₹{service.basePrice}
                                                </TableCell>
                                                <TableCell className="text-center text-sm text-muted-foreground">
                                                    {service.baseDuration} min
                                                </TableCell>
                                                <TableCell className="text-center">
                                                    <Badge
                                                        variant={service.isActive ? 'default' : 'secondary'}
                                                        className={cn(service.isActive ? 'bg-green-500/10 text-green-600 border-green-500/20' : '')}
                                                    >
                                                        {service.isActive ? 'Active' : 'Inactive'}
                                                    </Badge>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <div className="flex items-center justify-end gap-1">
                                                        <Can permission="services.edit">
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            onClick={() => {
                                                                setEditingService(service)
                                                                void refreshPermissions()
                                                                setGeneratedImage(null)
                                                                setAiPrompt('')
                                                                const salon = service.salon?.parent ?? service.salon
                                                                const owner = salon?.owner ?? service.salon?.owner
                                                                setServiceForm({
                                                                    name: service.name,
                                                                    description: service.description || '',
                                                                    categoryId: service.categoryId || '',
                                                                    basePrice: service.basePrice.toString(),
                                                                    baseDuration: service.baseDuration.toString(),
                                                                    isActive: service.isActive,
                                                                    images: service.images.map(img => img.url),
                                                                    vendorId: owner?.id ?? '',
                                                                    vendorName: [owner?.firstName, owner?.lastName].filter(Boolean).join(' '),
                                                                    salonId: salon?.id ?? service.salonId,
                                                                    salonName: salon?.name ?? service.salon?.name ?? '',
                                                                    branchId: service.salon?.parentId ? service.salonId : '',
                                                                    branchName: service.salon?.parentId ? service.salon.name : '',
                                                                })
                                                                setIsServiceModalOpen(true)
                                                            }}
                                                        >
                                                            <Edit className="h-4 w-4 text-muted-foreground hover:text-primary" />
                                                        </Button>
                                                        </Can>
                                                        {hasPermission('services.delete') && (
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                aria-label={`Delete ${service.name}`}
                                                                onClick={() => setServiceToDelete(service)}
                                                            >
                                                                <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                                                            </Button>
                                                        )}
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        )
                                    })
                                ) : (
                                    <TableRow>
                                        <TableCell colSpan={8} className="h-40 text-center text-muted-foreground">
                                            <div className="flex flex-col items-center justify-center gap-2">
                                                <Scissors className="h-8 w-8 text-muted-foreground/30" />
                                                <p className="text-base font-medium">No services found</p>
                                                <p className="text-xs text-muted-foreground">Try adjusting your filters or search terms</p>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>
                ) : (
                    /* COMBOS TAB */
                    <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                        {isCombosLoading ? (
                            <div className="col-span-full py-12 text-center text-muted-foreground">
                                <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
                                Loading combos...
                            </div>
                        ) : combos.length > 0 ? (
                            combos.map(combo => (
                                <div key={combo.id} className="flex gap-4 p-4 border border-border rounded-xl bg-muted/20 hover:border-primary/50 transition-all">
                                    <div className="w-24 h-24 rounded-lg overflow-hidden bg-muted flex-shrink-0">
                                        {combo.imageUrl ? (
                                            <img
                                                src={combo.imageUrl.startsWith('http') ? combo.imageUrl : `${BASE_URL}${combo.imageUrl}`}
                                                className="w-full h-full object-cover"
                                                alt={combo.name}
                                            />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                                                <Package className="h-8 w-8 opacity-20" />
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                                        <div>
                                            <div className="flex items-center justify-between">
                                                <h3 className="font-bold text-lg truncate">{combo.name}</h3>
                                                <Badge variant="secondary" className="text-[10px] h-5">{combo.items.length} Items</Badge>
                                            </div>
                                            <p className="text-xs text-muted-foreground line-clamp-1 mt-1">{combo.description}</p>
                                        </div>
                                        <div className="flex items-center justify-between mt-4">
                                            <div className="flex items-center gap-3">
                                                <div className="flex items-center gap-1 text-primary font-bold">
                                                    <IndianRupee className="h-3.5 w-3.5" />
                                                    <span>{combo.price}</span>
                                                </div>
                                                <div className="flex items-center gap-1 text-muted-foreground text-xs">
                                                    <Clock className="h-3.5 w-3.5" />
                                                    <span>{combo.duration}m</span>
                                                </div>
                                            </div>
                                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
                                                void refreshPermissions()
                                                setEditingCombo(combo)
                                                setComboImageFile(null)
                                                setComboImagePreview(null)
                                                setGeneratedComboImage(null)
                                                setComboAiPrompt('')
                                                const salon = combo.salon?.parent ?? combo.salon
                                                const owner = salon?.owner ?? combo.salon?.owner
                                                setComboForm({
                                                    name: combo.name,
                                                    description: combo.description || '',
                                                    price: combo.price.toString(),
                                                    duration: combo.duration.toString(),
                                                    isActive: combo.isActive,
                                                    serviceIds: combo.items.map(i => i.service.id),
                                                    imageUrl: combo.imageUrl || '',
                                                    vendorId: owner?.id ?? '',
                                                    vendorName: [owner?.firstName, owner?.lastName].filter(Boolean).join(' '),
                                                    salonId: salon?.id ?? combo.salonId,
                                                    salonName: salon?.name ?? combo.salon?.name ?? '',
                                                    branchId: combo.salon?.parentId ? combo.salonId : '',
                                                    branchName: combo.salon?.parentId ? combo.salon?.name ?? '' : '',
                                                })
                                                setIsComboModalOpen(true)
                                            }}>
                                                <Edit className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <div className="col-span-full py-20 text-center text-muted-foreground">
                                <Package className="h-12 w-12 mx-auto mb-4 opacity-10" />
                                <p className="text-lg font-medium">No combos found</p>
                            </div>
                        )}
                        {hasNextCombos && (
                            <div className="col-span-full py-4 flex justify-center">
                                <Can permission="services.edit">
                                <Button
                                    variant="outline"
                                    onClick={() => fetchNextCombos()}
                                    disabled={isFetchingNextCombos}
                                    className="bg-background shadow-sm hover:bg-primary hover:text-white transition-all px-8"
                                >
                                    {isFetchingNextCombos ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
                                    Load More Combos
                                </Button>
                                </Can>
                            </div>
                        )}
                    </div>
                )}

                {/* PAGINATION (Services Tab) */}
                {activeTab === 'services' && totalPages > 1 && (
                    <div className="p-4 border-t border-border bg-muted/10 flex items-center justify-between">
                        <p className="text-sm text-muted-foreground">
                            Showing {(page - 1) * 10 + 1} to {Math.min(page * 10, totalServices)} of {totalServices} services
                        </p>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={page === 1}
                                onClick={() => setPage(p => Math.max(1, p - 1))}
                            >
                                <ChevronLeft className="h-4 w-4 mr-1" /> Prev
                            </Button>
                            <div className="text-sm font-medium px-2">
                                Page {page} of {totalPages}
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={page === totalPages}
                                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                            >
                                Next <ChevronRight className="h-4 w-4 ml-1" />
                            </Button>
                        </div>
                    </div>
                )}
            </div>

            {/* Service Modal */}
            <Dialog open={isServiceModalOpen} onOpenChange={(open) => {
                setIsServiceModalOpen(open)
                if (!open) {
                    setGeneratedImage(null)
                    setAiPrompt('')
                }
            }}>
                <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{editingService ? 'Edit Service' : 'Add New Service'}</DialogTitle>
                        <DialogDescription>Define your service details, price, and add vibrant images.</DialogDescription>
                    </DialogHeader>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 py-6">
                        <div className="space-y-6">
                            <div className="space-y-3">
                                <Label>Service Location *</Label>
                                <>
                                        {isAdmin && <SearchableSelect
                                            label="Vendor"
                                            value={serviceForm.vendorId || null}
                                            valueLabel={serviceForm.vendorName}
                                            queryKey={['service-form-lookups', 'vendors']}
                                            loadOptions={loadServiceLookup('vendors')}
                                            onChange={(value, option) => {
                                                setServiceForm(current => ({
                                                    ...current,
                                                    vendorId: value,
                                                    vendorName: option?.name ?? '',
                                                    salonId: '',
                                                    salonName: '',
                                                    branchId: '',
                                                    branchName: '',
                                                }))
                                            }}
                                            placeholder="Search vendor..."
                                            allLabel="Select Vendor"
                                            allowEmptySelection={false}
                                            emptyLabel="No vendors found."
                                        />}
                                        {isAdmin && <SearchableSelect
                                            label="Salon"
                                            value={selectedSalonId || null}
                                            valueLabel={selectedSalonName}
                                            queryKey={['service-form-lookups', 'salons', serviceForm.vendorId]}
                                            loadOptions={loadServiceLookup('salons', { vendorId: serviceForm.vendorId })}
                                            preload
                                            disabled={!serviceForm.vendorId}
                                            onChange={(value, option) => {
                                                setServiceForm(current => ({
                                                    ...current,
                                                    salonId: value,
                                                    salonName: option?.name ?? '',
                                                    branchId: '',
                                                    branchName: '',
                                                }))
                                            }}
                                            placeholder="Select Salon"
                                            allLabel="Select Salon"
                                            allowEmptySelection={false}
                                            emptyLabel="No salons available."
                                        />}
                                        {isVendor && <SearchableSelect
                                            label="Salon"
                                            value={selectedSalonId || null}
                                            valueLabel={selectedSalonName}
                                            queryKey={['service-form-lookups', 'vendor-salons', user?.id]}
                                            loadOptions={loadServiceLookup('salons')}
                                            preload
                                            disabled={Boolean(editingService)}
                                            onChange={(value, option) => {
                                                setServiceForm(current => ({
                                                    ...current,
                                                    salonId: value,
                                                    salonName: option?.name ?? '',
                                                    branchId: '',
                                                    branchName: '',
                                                }))
                                            }}
                                            placeholder="Select Salon"
                                            allLabel="Select Salon"
                                            allowEmptySelection={false}
                                            emptyLabel="No salons available."
                                        />}
                                        {hasBranchAccess && <SearchableSelect
                                            label="Branch"
                                            value={selectedBranchId || null}
                                            valueLabel={selectedBranchName}
                                            queryKey={['service-form-lookups', 'branches', selectedSalonId, serviceForm.vendorId]}
                                            loadOptions={loadServiceLookup('branches', {
                                                salonId: selectedSalonId,
                                                ...(isAdmin ? { vendorId: serviceForm.vendorId } : {}),
                                            })}
                                            disabled={!selectedSalonId || (Boolean(editingService) && !isAdmin)}
                                            onChange={(value, option) => {
                                                setServiceForm(current => ({
                                                    ...current,
                                                    branchId: value,
                                                    branchName: option?.name ?? '',
                                                }))
                                            }}
                                            placeholder="Select Branch"
                                            allLabel="Select Branch"
                                            allowEmptySelection={false}
                                            emptyLabel="No branches available."
                                        />}
                                </>
                            </div>

                            <div className="space-y-2">
                                <Label>Service Name *</Label>
                                <Input placeholder="e.g. Premium Haircut" value={serviceForm.name} onChange={e => setServiceForm({ ...serviceForm, name: e.target.value })} className="bg-background border-border/50" />
                            </div>

                            <div className="space-y-2">
                                <SearchableSelect
                                    label="Category *"
                                    value={serviceForm.categoryId}
                                    valueLabel={editingService?.category?.name}
                                    queryKey={['service-form-categories']}
                                    loadOptions={loadServiceCategories}
                                    onChange={value => setServiceForm(current => ({ ...current, categoryId: value }))}
                                    allLabel="Select Category"
                                    allowEmptySelection={false}
                                    placeholder="Search categories..."
                                    emptyLabel="No categories found."
                                />
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label>Base Price (₹) *</Label>
                                    <div className="relative">
                                        <IndianRupee className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                                        <Input type="number" className="pl-9 bg-background border-border/50" placeholder="499" value={serviceForm.basePrice} onChange={e => setServiceForm({ ...serviceForm, basePrice: e.target.value })} />
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Label>Duration (min) *</Label>
                                    <div className="relative">
                                        <Clock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                                        <Input type="number" className="pl-9 bg-background border-border/50" placeholder="30" value={serviceForm.baseDuration} onChange={e => setServiceForm({ ...serviceForm, baseDuration: e.target.value })} />
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-2">
                                <Label>Description</Label>
                                <Textarea rows={4} placeholder="Describe the service details..." value={serviceForm.description} onChange={e => setServiceForm({ ...serviceForm, description: e.target.value })} className="bg-background border-border/50" />
                            </div>

                            <div className="flex items-center gap-3">
                                <Switch checked={serviceForm.isActive} onCheckedChange={v => setServiceForm({ ...serviceForm, isActive: v })} />
                                <Label>Service is Active</Label>
                            </div>

                        </div>

                        <div className="space-y-6">
                            <div className="space-y-4">
                                <Label className="flex items-center justify-between">
                                    <span>Service Images (Max 3)</span>
                                    <span className="text-xs text-muted-foreground font-normal">{serviceForm.images.length}/3</span>
                                </Label>

                                <input
                                    ref={imageInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,image/gif"
                                    className="hidden"
                                    onChange={handleManualImage}
                                    aria-label="Upload a service image"
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="w-full"
                                    disabled={serviceForm.images.length >= 3 || serviceMutation.isPending}
                                    onClick={() => imageInputRef.current?.click()}
                                >
                                    <Upload className="mr-2 h-4 w-4" />
                                    Upload Image
                                </Button>
                                <p className="text-xs text-muted-foreground">JPEG, PNG, WebP, or GIF · 10 MB maximum. Images are saved with the service.</p>

                                <div className="grid grid-cols-3 gap-3">
                                    {serviceForm.images.map((img, idx) => (
                                        <div key={`${idx}-${img.slice(0, 32)}`} className="aspect-square relative rounded-lg border border-border overflow-hidden bg-muted group">
                                            <img src={img.startsWith('data') || img.startsWith('http') ? img : `${BASE_URL}${img}`} className="w-full h-full object-cover" alt="Service preview" />
                                            <button
                                                type="button"
                                                onClick={() => setServiceForm(prev => ({ ...prev, images: prev.images.filter((_, i) => i !== idx) }))}
                                                className="absolute top-1 right-1 h-5 w-5 rounded-full bg-destructive text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                                aria-label={`Remove service image ${idx + 1}`}
                                            >
                                                <X className="h-3 w-3" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {canGenerateServiceImage && <div className="p-4 border border-primary/20 bg-primary/5 rounded-xl space-y-4">
                                <div className="flex items-center gap-2 text-primary font-bold text-sm">
                                    <Sparkles className="h-4 w-4" />
                                    Generate with AI
                                </div>
                                <p className="text-xs text-muted-foreground">Generation is optional. Review the result and choose whether to add it; it never replaces an image automatically.</p>
                                <div className="flex gap-2">
                                    <Input
                                        placeholder="e.g. A premium barbershop setting with sharp clipper..."
                                        className="h-9 bg-background text-xs"
                                        value={aiPrompt}
                                        onChange={e => setAiPrompt(e.target.value)}
                                        disabled={isGenerating || serviceMutation.isPending}
                                    />
                                    <Button
                                        size="sm"
                                        className="h-9 px-3 shrink-0"
                                        disabled={isGenerating || serviceMutation.isPending || serviceForm.images.length >= 3 || !aiPrompt.trim()}
                                        onClick={() => void handleGenerateImage(aiPrompt, setGeneratedImage)}
                                    >
                                        {isGenerating ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Generating...</> : "Generate with AI"}
                                    </Button>
                                </div>
                                {generatedImage && <div className="space-y-3 rounded-md border bg-background p-3">
                                    <img src={generatedImage.startsWith('http') || generatedImage.startsWith('data') ? generatedImage : `${BASE_URL}${generatedImage}`} className="aspect-square max-h-56 w-full rounded-md object-contain" alt="Generated service image preview" />
                                    <div className="flex flex-wrap gap-2">
                                        <Button type="button" size="sm" disabled={serviceForm.images.length >= 3 || serviceMutation.isPending} onClick={() => {
                                            setServiceForm(current => ({ ...current, images: [...current.images, generatedImage].slice(0, 3) }))
                                            setGeneratedImage(null)
                                            setAiPrompt('')
                                        }}>Use generated image</Button>
                                        <Button type="button" size="sm" variant="outline" onClick={() => setGeneratedImage(null)}>Discard</Button>
                                    </div>
                                </div>}
                            </div>}
                        </div>
                    </div>

                    <DialogFooter className="border-t border-border pt-6">
                        <Button variant="ghost" disabled={serviceMutation.isPending} onClick={() => setIsServiceModalOpen(false)}>Cancel</Button>
                        <Button onClick={submitService} disabled={
                            serviceMutation.isPending ||
                            serviceForm.name.trim().length < 2 ||
                            !serviceForm.categoryId ||
                            !serviceForm.basePrice ||
                            Number(serviceForm.basePrice) < 0 ||
                            !serviceForm.baseDuration ||
                            Number(serviceForm.baseDuration) <= 0
                        }>
                            {serviceMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                            {editingService ? 'Update Service' : 'Create Service'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!serviceToDelete} onOpenChange={open => !open && !deleteServiceMutation.isPending && setServiceToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete Service?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Are you sure you want to delete {serviceToDelete?.name ? `"${serviceToDelete.name}"` : 'this service'}? This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={deleteServiceMutation.isPending}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={deleteServiceMutation.isPending}
                            onClick={event => {
                                event.preventDefault()
                                if (serviceToDelete) deleteServiceMutation.mutate(serviceToDelete.id)
                            }}
                        >
                            {deleteServiceMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                            Delete Service
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Combo Modal */}
            <Dialog open={isComboModalOpen} onOpenChange={setIsComboModalOpen}>
                <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{editingCombo ? 'Edit Service Combo' : 'Create Service Combo'}</DialogTitle>
                        <DialogDescription>Bundle multiple services together for a special price.</DialogDescription>
                    </DialogHeader>

                    <div className="grid grid-cols-1 gap-6 py-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                                {isAdmin && <SearchableSelect
                                    label="Vendor"
                                    value={comboForm.vendorId || null}
                                    valueLabel={comboForm.vendorName}
                                    queryKey={['combo-form-lookups', 'vendors']}
                                    loadOptions={loadServiceLookup('vendors')}
                                    onChange={(value, option) => setComboForm(current => ({
                                        ...current,
                                        vendorId: value,
                                        vendorName: option?.name ?? '',
                                        salonId: '',
                                        salonName: '',
                                        branchId: '',
                                        branchName: '',
                                    }))}
                                    placeholder="Select Vendor"
                                    allLabel="Select Vendor"
                                    allowEmptySelection={false}
                                    emptyLabel="No vendors found."
                                />}
                                <SearchableSelect
                                    label="Salon"
                                    value={comboForm.salonId || null}
                                    valueLabel={comboForm.salonName}
                                    queryKey={['combo-form-lookups', 'salons', isAdmin ? comboForm.vendorId : user?.id]}
                                    loadOptions={loadServiceLookup('salons', isAdmin ? { vendorId: comboForm.vendorId } : {})}
                                    disabled={Boolean(isAdmin && !comboForm.vendorId)}
                                    onChange={(value, option) => setComboForm(current => ({
                                        ...current,
                                        salonId: value,
                                        salonName: option?.name ?? '',
                                        branchId: '',
                                        branchName: '',
                                    }))}
                                    placeholder={isAdmin && !comboForm.vendorId ? 'Select Vendor first' : 'Select Salon'}
                                    allLabel="Select Salon"
                                    allowEmptySelection={false}
                                    emptyLabel="No salons available."
                                />
                                {hasBranchAccess && <SearchableSelect
                                    label="Branch"
                                    value={comboForm.branchId || null}
                                    valueLabel={comboForm.branchName}
                                    queryKey={['combo-form-lookups', 'branches', comboForm.salonId, comboForm.vendorId]}
                                    loadOptions={loadServiceLookup('branches', {
                                        salonId: comboForm.salonId,
                                        ...(isAdmin ? { vendorId: comboForm.vendorId } : {}),
                                    })}
                                    disabled={!comboForm.salonId}
                                    onChange={(value, option) => setComboForm(current => ({
                                        ...current,
                                        branchId: value,
                                        branchName: option?.name ?? '',
                                    }))}
                                    placeholder="Select Branch"
                                    allLabel="Select Branch"
                                    allowEmptySelection={false}
                                    emptyLabel="No branches available."
                                />}
                            </div>
                            <div className="space-y-2">
                                <Label>Combo Name *</Label>
                                <Input placeholder="e.g. Grooming Special" value={comboForm.name} onChange={e => setComboForm({ ...comboForm, name: e.target.value })} className="bg-background border-border/50" />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label>Select Services in Bundle *</Label>
                            <div className="grid grid-cols-2 gap-2 max-h-[200px] overflow-y-auto p-2 border border-border rounded-lg bg-muted/10">
                                {services.map((s: Service) => (
                                    <div
                                        key={s.id}
                                        onClick={() => {
                                            const exists = comboForm.serviceIds.includes(s.id)
                                            setComboForm(prev => ({
                                                ...prev,
                                                serviceIds: exists ? prev.serviceIds.filter(id => id !== s.id) : [...prev.serviceIds, s.id]
                                            }))
                                        }}
                                        className={cn(
                                            "flex items-center gap-3 p-2 rounded-md cursor-pointer border transition-all",
                                            comboForm.serviceIds.includes(s.id) ? "bg-primary/10 border-primary shadow-sm" : "bg-background border-border hover:border-primary/30"
                                        )}
                                    >
                                        <div className="w-8 h-8 rounded bg-muted overflow-hidden flex-shrink-0">
                                            {s.images?.[0] && <img src={s.images[0].url.startsWith('http') ? s.images[0].url : `${BASE_URL}${s.images[0].url}`} className="w-full h-full object-cover" alt={s.name} />}
                                        </div>
                                        <span className="text-xs font-medium truncate">{s.name}</span>
                                        {comboForm.serviceIds.includes(s.id) && <CheckCircle2 className="h-3 w-3 text-primary ml-auto" />}
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div className="space-y-2">
                                        <Label>Bundle Price (₹) *</Label>
                                        <div className="relative">
                                            <IndianRupee className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                                            <Input type="number" className="pl-9 bg-background border-border/50" placeholder="999" value={comboForm.price} onChange={e => setComboForm({ ...comboForm, price: e.target.value })} />
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Duration (min) *</Label>
                                        <div className="relative">
                                            <Clock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                                            <Input type="number" className="pl-9 bg-background border-border/50" placeholder="60" value={comboForm.duration} onChange={e => setComboForm({ ...comboForm, duration: e.target.value })} />
                                        </div>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Label>Description</Label>
                                    <Textarea placeholder="Bundle description..." value={comboForm.description} onChange={e => setComboForm({ ...comboForm, description: e.target.value })} className="bg-background border-border/50" rows={3} />
                                </div>
                                <div className="flex items-center gap-3">
                                    <Switch checked={comboForm.isActive} onCheckedChange={v => setComboForm({ ...comboForm, isActive: v })} />
                                    <Label>Combo is Active</Label>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <Label>Combo Image</Label>
                                <input
                                    ref={comboImageInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,image/gif"
                                    className="hidden"
                                    onChange={handleComboImage}
                                    aria-label="Upload a combo image"
                                />
                                <div className="aspect-square relative rounded-lg border border-border overflow-hidden bg-muted group">
                                    {comboImagePreview || comboForm.imageUrl ? (
                                        <>
                                            <img
                                                src={comboImagePreview || (comboForm.imageUrl.startsWith('http') || comboForm.imageUrl.startsWith('data') ? comboForm.imageUrl : `${BASE_URL}${comboForm.imageUrl}`)}
                                                className="w-full h-full object-cover"
                                                alt="Combo preview"
                                            />
                                            <button
                                                type="button"
                                                disabled={comboMutation.isPending}
                                                onClick={() => {
                                                    setComboForm(prev => ({ ...prev, imageUrl: '' }))
                                                    setComboImageFile(null)
                                                    setComboImagePreview(null)
                                                }}
                                                className="absolute top-2 right-2 h-6 w-6 rounded-full bg-destructive text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                                aria-label="Remove combo image"
                                            >
                                                <X className="h-4 w-4" />
                                            </button>
                                        </>
                                    ) : (
                                        <div className="w-full h-full flex flex-col items-center justify-center text-muted-foreground">
                                            <ImageIcon className="h-8 w-8 mb-2 opacity-20" />
                                            <span className="text-[10px]">No Image Selected</span>
                                        </div>
                                    )}
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="w-full"
                                    disabled={comboMutation.isPending}
                                    onClick={() => comboImageInputRef.current?.click()}
                                >
                                    <Upload className="mr-2 h-4 w-4" />
                                    Upload Image
                                </Button>
                                <p className="text-xs text-muted-foreground">JPEG, PNG, WebP, or GIF · 10 MB maximum.</p>

                                {canGenerateServiceImage && <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-3">
                                    <div className="flex items-center gap-2 text-primary text-sm font-semibold">
                                        <Sparkles className="h-4 w-4" />
                                        Generate with AI
                                    </div>
                                    <p className="text-xs text-muted-foreground">Review the generated image before using it. It will not replace the current image automatically.</p>
                                    <div className="flex flex-col gap-2 sm:flex-row">
                                        <Input
                                            placeholder="Describe the combo image..."
                                            value={comboAiPrompt}
                                            onChange={event => setComboAiPrompt(event.target.value)}
                                            disabled={isGenerating || comboMutation.isPending}
                                        />
                                        <Button
                                            type="button"
                                            className="shrink-0"
                                            disabled={isGenerating || comboMutation.isPending || !comboAiPrompt.trim()}
                                            onClick={() => void handleGenerateImage(comboAiPrompt, setGeneratedComboImage)}
                                        >
                                            {isGenerating ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Generating...</> : 'Generate with AI'}
                                        </Button>
                                    </div>
                                    {generatedComboImage && <div className="space-y-3 rounded-md border bg-background p-3">
                                        <img
                                            src={generatedComboImage.startsWith('http') || generatedComboImage.startsWith('data') ? generatedComboImage : `${BASE_URL}${generatedComboImage}`}
                                            className="aspect-square max-h-56 w-full rounded-md object-contain"
                                            alt="Generated combo image preview"
                                        />
                                        <div className="flex flex-wrap gap-2">
                                            <Button type="button" size="sm" disabled={comboMutation.isPending} onClick={() => {
                                                setComboForm(current => ({ ...current, imageUrl: generatedComboImage }))
                                                setComboImageFile(null)
                                                setComboImagePreview(null)
                                                setGeneratedComboImage(null)
                                                setComboAiPrompt('')
                                            }}>Use generated image</Button>
                                            <Button type="button" size="sm" variant="outline" onClick={() => setGeneratedComboImage(null)}>Discard</Button>
                                        </div>
                                    </div>}
                                </div>}
                            </div>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="ghost" disabled={comboMutation.isPending} onClick={() => setIsComboModalOpen(false)}>Cancel</Button>
                        <Button onClick={submitCombo} disabled={comboMutation.isPending || comboForm.serviceIds.length < 2}>
                            {comboMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                            {editingCombo ? 'Update Combo' : 'Create Combo'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
