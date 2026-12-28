import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Eye, FileText, Loader2, MessageSquareWarning, MoreHorizontal, RefreshCw, Search, Star, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import SearchableSelect, { type SearchableOptionPage } from '@/components/filters/SearchableSelect'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import {
  reviewManagementService,
  type ModerationRequestRecord,
  type ReviewRecord,
  type ReviewServiceOption,
  type ReviewStatus,
  type ReviewVisibility,
} from '@/services/reviewManagement.service'

type ReviewAction = 'approve' | 'hide' | 'reject' | 'restore' | 'delete'
type Confirmation =
  | { kind: 'review'; action: ReviewAction; reviewId: string }
  | { kind: 'request'; action: 'approve' | 'reject'; requestId: string }

const reviewStatusOptions: Array<{ value: ReviewStatus; label: string }> = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'HIDDEN', label: 'Hidden' },
  { value: 'REJECTED', label: 'Rejected' },
]

const loadReviewSalons = async (search: string, page: number, signal: AbortSignal): Promise<SearchableOptionPage> => {
  const result = await reviewManagementService.listAdminSalons({ page, limit: 10, search: search.slice(0, 120) || undefined }, signal)
  return {
    items: result.data.map(({ id, name }) => ({ id, name })),
    hasMore: page < result.pagination.totalPages,
    nextPage: page + 1,
  }
}

const recordOf = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}

const textOf = (value: unknown, fallback = '—') =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : fallback

const personName = (value: unknown) => {
  const person = recordOf(value)
  const name = [person.firstName, person.lastName]
    .filter((part): part is string => typeof part === 'string' && Boolean(part.trim()))
    .join(' ')
  return name || textOf(person.name)
}

const reviewText = (review: ReviewRecord) => {
  const text = review.reviewText ?? review.comment
  return typeof text === 'string' && text.trim() ? text.trim() : 'Rating only – No written feedback'
}

const dateLabel = (value: unknown) => {
  if (typeof value !== 'string' && typeof value !== 'number') return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
}

const statusClass: Record<string, string> = {
  PENDING: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  APPROVED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  PUBLISHED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  HIDDEN: 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
  REJECTED: 'border-destructive/30 bg-destructive/10 text-destructive',
  DELETED: 'border-destructive/30 bg-destructive/10 text-destructive',
  PUBLIC: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  PRIVATE: 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
}

const statusLabel = (value: unknown) => {
  const status = textOf(value, 'PENDING').toUpperCase()
  if (status === 'APPROVED') return 'Published'
  return status.charAt(0) + status.slice(1).toLowerCase()
}

const errorText = (error: unknown) => {
  const requestError = error as {
    response?: { status?: number; data?: { code?: string; message?: string } }
    message?: string
  }
  if (requestError.response?.status === 401) return 'Your session has expired. Please sign in again.'
  if (requestError.response?.status === 403) return 'You do not have permission to manage reviews.'
  if (requestError.response?.status === 404) {
    const code = requestError.response.data?.code
    if (code === 'REVIEW_NOT_FOUND' || code === 'MODERATION_REQUEST_NOT_FOUND') {
      return 'This review or moderation request could not be found.'
    }
    return requestError.response.data?.message || 'The review management endpoint could not be found.'
  }
  if (requestError.response?.status === 409) return requestError.response.data?.message || 'This review changed. Refresh and try again.'
  if (requestError.response?.status && requestError.response.status >= 500) return 'The review service is unavailable. Please try again.'
  return requestError.response?.data?.message || requestError.message || 'Unable to complete this request.'
}

function RatingStars({ rating, size = 'h-4 w-4' }: { rating: number; size?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5 text-amber-500" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, index) => (
        <Star key={index} className={`${size} ${index < rating ? 'fill-current' : ''}`} />
      ))}
      <span className="ml-1 text-sm font-medium text-foreground">{rating.toFixed(1)}</span>
    </span>
  )
}

function ReviewStatusBadge({ value }: { value: unknown }) {
  const status = textOf(value, 'PENDING').toUpperCase()
  return <Badge variant="outline" className={statusClass[status] || ''}>{statusLabel(status)}</Badge>
}

function SummaryCard({ title, value, detail, icon }: { title: string; value: string; detail?: string; icon: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3 p-4 sm:p-5">
        <span className="rounded-lg bg-primary/10 p-2 text-primary">{icon}</span>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{title}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
        </div>
      </CardContent>
    </Card>
  )
}

export default function AdminReviewManagement() {
  const { hasPermission } = usePermissionContext()
  const queryClient = useQueryClient()
  const canModerate = hasPermission('review-manage.edit')
  const canDelete = hasPermission('review-manage.delete')
  const [activeTab, setActiveTab] = useState<'reviews' | 'requests'>('reviews')
  const [salonId, setSalonId] = useState('')
  const [salonName, setSalonName] = useState('')
  const [serviceId, setServiceId] = useState('')
  const [serviceName, setServiceName] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerMobile, setCustomerMobile] = useState('')
  const [salonSearch, setSalonSearch] = useState('')
  const [serviceSearch, setServiceSearch] = useState('')
  const [debouncedFilters, setDebouncedFilters] = useState({
    customerName: '',
    customerMobile: '',
    salonName: '',
    serviceName: '',
  })
  const [rating, setRating] = useState('')
  const [status, setStatus] = useState('')
  const [reviewType, setReviewType] = useState('')
  const [visibility, setVisibility] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [requestPage, setRequestPage] = useState(1)
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [reason, setReason] = useState('')
  const [deleteConfirmationText, setDeleteConfirmationText] = useState('')
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedFilters({
      customerName: customerName.trim(),
      customerMobile: customerMobile.trim(),
      salonName: salonSearch.trim(),
      serviceName: serviceSearch.trim(),
    }), 300)
    return () => window.clearTimeout(timer)
  }, [customerName, customerMobile, salonSearch, serviceSearch])

  const summaryQuery = useQuery({
    queryKey: ['admin-review-summary', salonId],
    queryFn: ({ signal }) => reviewManagementService.getAdminSummary(salonId || undefined, signal),
  })
  const reviewsQuery = useQuery({
    queryKey: ['admin-reviews', page, pageSize, debouncedFilters, salonId, serviceId, reviewType, rating, status, visibility, startDate, endDate],
    queryFn: ({ signal }) => reviewManagementService.listAdminReviews({
      page,
      limit: pageSize,
      ...Object.fromEntries(Object.entries(debouncedFilters).filter(([, value]) => value)),
      salonId: salonId || undefined,
      serviceId: serviceId || undefined,
      reviewType: reviewType ? reviewType as 'SALON' | 'SERVICE' : undefined,
      rating: rating ? Number(rating) : undefined,
      status: status ? status as ReviewStatus : undefined,
      visibility: visibility ? visibility as ReviewVisibility : undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    }, signal),
  })
  const requestsQuery = useQuery({
    queryKey: ['admin-review-moderation-requests', requestPage, salonId],
    queryFn: ({ signal }) => reviewManagementService.listAdminModerationRequests({
      page: requestPage,
      limit: 10,
      status: 'PENDING',
      salonId: salonId || undefined,
    }, signal),
    enabled: activeTab === 'requests',
  })
  const detailQuery = useQuery({
    queryKey: ['admin-review', selectedReviewId],
    queryFn: ({ signal }) => reviewManagementService.getAdminReview(selectedReviewId!, signal),
    enabled: Boolean(selectedReviewId),
  })

  const invalidateReviewData = async (reviewId?: string) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-review-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-review-moderation-requests'] }),
      ...(reviewId ? [queryClient.invalidateQueries({ queryKey: ['admin-review', reviewId] })] : []),
    ])
  }

  const moderateMutation = useMutation({
    mutationFn: (input: { reviewId: string; action: ReviewAction; reason?: string }) =>
      input.action === 'delete'
        ? reviewManagementService.deleteAdminReview(input.reviewId, input.reason)
        : reviewManagementService.moderateReview(input.reviewId, input.action, input.reason ? { reason: input.reason } : {}),
    onSuccess: async (_review, input) => {
      const actionLabel = input.action === 'approve' ? 'approved'
        : input.action === 'hide' ? 'hidden'
          : input.action === 'reject' ? 'rejected'
            : input.action === 'restore' ? 'restored' : 'deleted'
      toast.success(`Review ${actionLabel}.`)
      setConfirmation(null)
      setReason('')
      setDeleteConfirmationText('')
      await invalidateReviewData(input.reviewId)
    },
    onError: (error) => toast.error(errorText(error)),
  })
  const requestMutation = useMutation({
    mutationFn: (input: { requestId: string; action: 'approve' | 'reject'; reason?: string }) =>
      reviewManagementService.decideModerationRequest(input.requestId, input.action, input.reason),
    onSuccess: async (_request, input) => {
      toast.success(`Moderation request ${input.action === 'approve' ? 'approved' : 'rejected'}.`)
      setConfirmation(null)
      setReason('')
      await invalidateReviewData()
      if (selectedReviewId) await queryClient.invalidateQueries({ queryKey: ['admin-review', selectedReviewId] })
    },
    onError: (error) => toast.error(errorText(error)),
  })

  const reviews = reviewsQuery.data?.data || []
  const pagination = reviewsQuery.data?.pagination
  const requests = requestsQuery.data?.data || []
  const requestPagination = requestsQuery.data?.pagination
  const summary = summaryQuery.data
  const detail = detailQuery.data
  const needsDeleteConfirmation = confirmation?.kind === 'review' && confirmation.action === 'delete'
  const confirmationPending = moderateMutation.isPending || requestMutation.isPending

  const resetFilters = () => {
    setSalonId('')
    setSalonName('')
    setServiceId('')
    setServiceName('')
    setCustomerName('')
    setCustomerMobile('')
    setSalonSearch('')
    setServiceSearch('')
    setDebouncedFilters({ customerName: '', customerMobile: '', salonName: '', serviceName: '' })
    setRating('')
    setStatus('')
    setReviewType('')
    setVisibility('')
    setStartDate('')
    setEndDate('')
    setPage(1)
    setRequestPage(1)
  }

  const confirmAction = () => {
    if (!confirmation) return
    const normalizedReason = reason.trim()
    if (needsDeleteConfirmation && deleteConfirmationText !== 'DELETE') return
    if (confirmation.kind === 'review') {
      moderateMutation.mutate({
        reviewId: confirmation.reviewId,
        action: confirmation.action,
        ...(normalizedReason ? { reason: normalizedReason } : {}),
      })
    } else {
      requestMutation.mutate({
        requestId: confirmation.requestId,
        action: confirmation.action,
        ...(normalizedReason ? { reason: normalizedReason } : {}),
      })
    }
  }

  const openAction = (reviewId: string, action: ReviewAction) => {
    setReason('')
    setDeleteConfirmationText('')
    setConfirmation({ kind: 'review', reviewId, action })
  }
  const openRequestDecision = (requestId: string, action: 'approve' | 'reject') => {
    setReason('')
    setConfirmation({ kind: 'request', requestId, action })
  }

  const stat = (key: keyof NonNullable<typeof summary>) => {
    const value = summary?.[key]
    return typeof value === 'number' ? value : 0
  }

  const loadReviewServices = async (searchTerm: string, optionPage: number, signal: AbortSignal) => {
    const result = await reviewManagementService.listAdminServices({
      page: optionPage,
      limit: 10,
      search: searchTerm.slice(0, 120) || undefined,
      salonId: salonId || undefined,
    }, signal)
    return {
      items: result.data.map((service: ReviewServiceOption) => ({ id: service.id, name: service.name })),
      hasMore: optionPage < result.pagination.totalPages,
      nextPage: optionPage + 1,
    }
  }

  const exportReviews = async (format: 'csv' | 'pdf') => {
    setExporting(format)
    try {
      const response = await reviewManagementService.exportAdminReviews({
        customerName: customerName.trim() || undefined,
        customerMobile: customerMobile.trim() || undefined,
        salonName: salonSearch.trim() || undefined,
        serviceName: serviceSearch.trim() || undefined,
        salonId: salonId || undefined,
        serviceId: serviceId || undefined,
        reviewType: reviewType ? reviewType as 'SALON' | 'SERVICE' : undefined,
        rating: rating ? Number(rating) : undefined,
        status: status ? status as ReviewStatus : undefined,
        visibility: visibility ? visibility as ReviewVisibility : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        format,
      })
      const url = URL.createObjectURL(response.data as Blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `reviews-${new Date().toISOString().slice(0, 10)}.${format}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      toast.success(`Review ${format.toUpperCase()} export downloaded.`)
    } catch (error) {
      toast.error(errorText(error))
    } finally {
      setExporting(null)
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Review Management</h1>
          <p className="mt-1 text-sm text-muted-foreground">Review customer feedback and manage salon moderation requests.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={exporting !== null} onClick={() => void exportReviews('csv')}>
            {exporting === 'csv' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}CSV
          </Button>
          <Button type="button" variant="outline" disabled={exporting !== null} onClick={() => void exportReviews('pdf')}>
            {exporting === 'pdf' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}PDF
          </Button>
          <Button type="button" variant="outline" onClick={() => {
            void summaryQuery.refetch()
            void reviewsQuery.refetch()
            if (activeTab === 'requests') void requestsQuery.refetch()
          }}>
            <RefreshCw className="mr-2 h-4 w-4" />Refresh
          </Button>
        </div>
      </header>

      {summaryQuery.isError && (
        <Alert variant="destructive">
          <AlertTitle>Unable to load review summary</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            {errorText(summaryQuery.error)}
            <Button type="button" size="sm" variant="outline" onClick={() => void summaryQuery.refetch()}>Retry</Button>
          </AlertDescription>
        </Alert>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard title="Total Reviews" value={summaryQuery.isLoading ? '—' : String(stat('totalReviews'))} icon={<MessageSquareWarning className="h-5 w-5" />} />
        <SummaryCard title="Salon Reviews" value={summaryQuery.isLoading ? '—' : String(stat('salonReviews'))} icon={<span className="text-sm font-bold">S</span>} />
        <SummaryCard title="Service Reviews" value={summaryQuery.isLoading ? '—' : String(stat('serviceReviews'))} icon={<span className="text-sm font-bold">SV</span>} />
        <SummaryCard title="Published Reviews" value={summaryQuery.isLoading ? '—' : String(stat('publishedReviews'))} icon={<span className="text-sm font-bold">P</span>} />
        <SummaryCard title="Hidden Reviews" value={summaryQuery.isLoading ? '—' : String(stat('hiddenReviews'))} icon={<span className="text-sm font-bold">H</span>} />
        <SummaryCard title="Rejected Reviews" value={summaryQuery.isLoading ? '—' : String(stat('rejectedReviews'))} icon={<span className="text-sm font-bold">R</span>} />
        <SummaryCard title="Average Rating" value={summaryQuery.isLoading ? '—' : summary?.averageRating == null ? '—' : Number(summary.averageRating).toFixed(1)} icon={<Star className="h-5 w-5 fill-current" />} />
        <SummaryCard title="Pending Moderation Requests" value={summaryQuery.isLoading ? '—' : String(stat('moderationRequestsPending'))} icon={<MessageSquareWarning className="h-5 w-5" />} />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Rating Distribution</CardTitle>
          <CardDescription>Ratings are scoped to the selected salon when a salon filter is applied.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[5, 4, 3, 2, 1].map((stars) => {
            const count = stat(`${stars}StarReviews` as keyof NonNullable<typeof summary>)
            const total = Math.max(1, ...[1, 2, 3, 4, 5].map((value) => stat(`${value}StarReviews` as keyof NonNullable<typeof summary>)))
            return (
              <div key={stars} className="space-y-1">
                <div className="flex justify-between text-sm"><span>{stars} stars</span><span className="text-muted-foreground">{count}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${Math.min(100, (count / total) * 100)}%` }} />
                </div>
              </div>
            )
          })}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2 border-b pb-3" role="tablist" aria-label="Review management views">
        <Button type="button" variant={activeTab === 'reviews' ? 'default' : 'outline'} role="tab" aria-selected={activeTab === 'reviews'} onClick={() => setActiveTab('reviews')}>Reviews</Button>
        <Button type="button" variant={activeTab === 'requests' ? 'default' : 'outline'} role="tab" aria-selected={activeTab === 'requests'} onClick={() => { setActiveTab('requests'); setRequestPage(1) }}>
          Moderation Requests{summary?.moderationRequestsPending ? ` (${summary.moderationRequestsPending})` : ''}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>Filters are applied on the server and retained while changing pages. Salon filtering also applies to moderation requests.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SearchableSelect
            label="Salon"
            value={salonId || null}
            valueLabel={salonName}
            queryKey={['admin-review-salons']}
            loadOptions={loadReviewSalons}
            onChange={(value, option) => {
              setSalonId(value)
              setSalonName(option?.name || '')
              setServiceId('')
              setServiceName('')
              setPage(1)
              setRequestPage(1)
            }}
            allLabel="All Salons"
            placeholder="Search salons..."
            emptyLabel="No salons found."
          />
          <SearchableSelect
            label="Service"
            value={serviceId || null}
            valueLabel={serviceName}
            queryKey={['admin-review-services', salonId]}
            loadOptions={loadReviewServices}
            preload
            onChange={(value, option) => {
              setServiceId(value)
              setServiceName(option?.name || '')
              setPage(1)
            }}
            allLabel="All Services"
            placeholder="Search services..."
            emptyLabel="No services found."
          />
          <div className="space-y-1.5">
            <Label htmlFor="review-customer-name">Customer Name</Label>
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input id="review-customer-name" className="pl-9" placeholder="Search customer name..." value={customerName} maxLength={120} onChange={(event) => { setCustomerName(event.target.value); setPage(1) }} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-customer-mobile">Customer Mobile</Label>
            <Input id="review-customer-mobile" placeholder="Search mobile number..." value={customerMobile} maxLength={32} onChange={(event) => { setCustomerMobile(event.target.value); setPage(1) }} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-salon-name">Salon Name</Label>
            <Input id="review-salon-name" placeholder="Search salon name..." value={salonSearch} maxLength={120} onChange={(event) => { setSalonSearch(event.target.value); setPage(1) }} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-service-name">Service Name</Label>
            <Input id="review-service-name" placeholder="Search service name..." value={serviceSearch} maxLength={120} onChange={(event) => { setServiceSearch(event.target.value); setPage(1) }} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-type-filter">Review Type</Label>
            <Select value={reviewType || 'all'} onValueChange={(value) => { setReviewType(value === 'all' ? '' : value); setPage(1) }}>
              <SelectTrigger id="review-type-filter"><SelectValue placeholder="All types" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All review types</SelectItem>
                <SelectItem value="SALON">Salon</SelectItem>
                <SelectItem value="SERVICE">Service</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-rating-filter">Rating</Label>
            <Select value={rating || 'all'} onValueChange={(value) => { setRating(value === 'all' ? '' : value); setPage(1) }}>
              <SelectTrigger id="review-rating-filter"><SelectValue placeholder="All ratings" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All ratings</SelectItem>
                {[5, 4, 3, 2, 1].map((value) => <SelectItem key={value} value={String(value)}>{value} stars</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-status-filter">Review Status</Label>
            <Select value={status || 'all'} onValueChange={(value) => { setStatus(value === 'all' ? '' : value); setPage(1) }}>
              <SelectTrigger id="review-status-filter"><SelectValue placeholder="All statuses" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {reviewStatusOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-visibility-filter">Visibility</Label>
            <Select value={visibility || 'all'} onValueChange={(value) => { setVisibility(value === 'all' ? '' : value); setPage(1) }}>
              <SelectTrigger id="review-visibility-filter"><SelectValue placeholder="All visibility" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All visibility</SelectItem>
                <SelectItem value="PUBLIC">Public</SelectItem>
                <SelectItem value="PRIVATE">Private</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-start-date">Date From</Label>
            <Input id="review-start-date" type="date" value={startDate} max={endDate || undefined} onChange={(event) => { setStartDate(event.target.value); setPage(1) }} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-end-date">Date To</Label>
            <Input id="review-end-date" type="date" value={endDate} min={startDate || undefined} onChange={(event) => { setEndDate(event.target.value); setPage(1) }} />
          </div>
          <div className="flex items-end">
            <Button type="button" variant="outline" className="w-full" onClick={resetFilters}>Reset Filters</Button>
          </div>
        </CardContent>
      </Card>

      {activeTab === 'reviews' ? (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div><CardTitle>Reviews</CardTitle><CardDescription>Latest submissions appear first.</CardDescription></div>
            <div className="flex items-center gap-2">
              <Label htmlFor="review-page-size" className="whitespace-nowrap">Rows per page</Label>
              <Select value={String(pageSize)} onValueChange={(value) => { setPageSize(Number(value)); setPage(1) }}>
                <SelectTrigger id="review-page-size" className="w-24"><SelectValue /></SelectTrigger>
                <SelectContent>{[10, 20, 50, 100].map((value) => <SelectItem key={value} value={String(value)}>{value}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {reviewsQuery.isError ? (
              <Alert variant="destructive">
                <AlertTitle>Unable to load reviews</AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                  {errorText(reviewsQuery.error)}
                  <Button type="button" size="sm" variant="outline" onClick={() => void reviewsQuery.refetch()}>Retry</Button>
                </AlertDescription>
              </Alert>
            ) : reviewsQuery.isLoading ? (
              <div className="space-y-3" aria-label="Loading reviews">{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-16 animate-pulse rounded-md bg-muted" />)}</div>
            ) : reviews.length === 0 ? (
              <div className="rounded-lg border border-dashed py-12 text-center">
                <MessageSquareWarning className="mx-auto h-8 w-8 text-muted-foreground" />
                <p className="mt-3 font-medium">No reviews found</p>
                <p className="mt-1 text-sm text-muted-foreground">Try changing or clearing the filters.</p>
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto rounded-md border lg:block">
                  <Table className="min-w-[1500px]">
                    <TableHeader><TableRow>
                      <TableHead>Review ID</TableHead><TableHead>Customer Name</TableHead><TableHead>Customer Mobile</TableHead>
                      <TableHead>Salon Name</TableHead><TableHead>Review Type</TableHead><TableHead>Service Name</TableHead>
                      <TableHead>Booking Number</TableHead><TableHead>Rating</TableHead><TableHead>Review Description</TableHead>
                      <TableHead>Review Date</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead>
                    </TableRow></TableHeader>
                    <TableBody>{reviews.map((review) => <TableRow key={review.id}>
                      <TableCell className="max-w-32 truncate font-mono text-xs" title={review.id}>{review.id}</TableCell>
                      <TableCell className="max-w-40 truncate">{personName(review.customer)}</TableCell>
                      <TableCell className="whitespace-nowrap">{textOf(recordOf(review.customer).phone)}</TableCell>
                      <TableCell className="max-w-40 truncate">{textOf(recordOf(review.salon).name)}</TableCell>
                      <TableCell>{review.reviewType || 'SALON'}</TableCell>
                      <TableCell className="max-w-40 truncate">{review.reviewType === 'SERVICE' ? textOf(recordOf(review.service).name || recordOf(review.bookingService).name) : 'N/A'}</TableCell>
                      <TableCell>{textOf(recordOf(review.booking).bookingNumber, review.bookingId)}</TableCell>
                      <TableCell><RatingStars rating={review.rating} /></TableCell>
                      <TableCell className="max-w-64"><p className="line-clamp-2 text-sm">{reviewText(review)}</p></TableCell>
                      <TableCell className="whitespace-nowrap">{dateLabel(review.createdAt)}</TableCell>
                      <TableCell><ReviewStatusBadge value={review.status} /></TableCell>
                      <TableCell><ReviewActions review={review} canModerate={canModerate} canDelete={canDelete} onView={() => setSelectedReviewId(review.id)} onAction={openAction} /></TableCell>
                    </TableRow>)}</TableBody>
                  </Table>
                </div>
                <div className="space-y-3 lg:hidden">
                  {reviews.map((review) => <Card key={review.id} className="shadow-none">
                    <CardContent className="space-y-3 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{textOf(recordOf(review.salon).name)}</p>
                          <p className="text-sm text-muted-foreground">{personName(review.customer)} · {textOf(recordOf(review.customer).phone)}</p>
                          <p className="mt-1 text-xs text-muted-foreground">{review.reviewType || 'SALON'} · {review.reviewType === 'SERVICE' ? textOf(recordOf(review.service).name || recordOf(review.bookingService).name) : 'N/A'}</p>
                        </div>
                        <RatingStars rating={review.rating} />
                      </div>
                      <p className="text-sm">{reviewText(review)}</p>
                      <div className="flex flex-wrap items-center gap-2"><ReviewStatusBadge value={review.status} /><span className="text-xs text-muted-foreground">{textOf(recordOf(review.booking).bookingNumber, review.bookingId)} · {dateLabel(review.createdAt)}</span></div>
                      <ReviewActions review={review} canModerate={canModerate} canDelete={canDelete} onView={() => setSelectedReviewId(review.id)} onAction={openAction} />
                    </CardContent>
                  </Card>)}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">{pagination?.total ?? reviews.length} reviews</p>
                  <PaginationControls page={page} pages={pagination?.totalPages ?? 1} setPage={setPage} isFetching={reviewsQuery.isFetching} showFirstLast ariaLabel="Review pages" />
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader><CardTitle>Pending Moderation Requests</CardTitle><CardDescription>Requests from salon owners are reviewed by admins only.</CardDescription></CardHeader>
          <CardContent>
            {requestsQuery.isError ? (
              <Alert variant="destructive"><AlertTitle>Unable to load moderation requests</AlertTitle><AlertDescription>{errorText(requestsQuery.error)}</AlertDescription></Alert>
            ) : requestsQuery.isLoading ? (
              <div className="space-y-3">{Array.from({ length: 3 }, (_, index) => <div key={index} className="h-24 animate-pulse rounded-md bg-muted" />)}</div>
            ) : requests.length === 0 ? (
              <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">There are no pending moderation requests.</div>
            ) : (
              <div className="space-y-3">
                {requests.map((request) => <ModerationRequestCard key={request.id} request={request} canModerate={canModerate} onView={() => setSelectedReviewId(request.reviewId)} onDecision={openRequestDecision} />)}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <p className="text-sm text-muted-foreground">{requestPagination?.total ?? requests.length} pending requests</p>
                  <PaginationControls page={requestPage} pages={requestPagination?.totalPages ?? 1} setPage={setRequestPage} isFetching={requestsQuery.isFetching} ariaLabel="Moderation request pages" />
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={Boolean(selectedReviewId)} onOpenChange={(open) => { if (!open) setSelectedReviewId(null) }}>
        <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Review Details</DialogTitle>
            <DialogDescription>Review information and moderation history.</DialogDescription>
          </DialogHeader>
          {detailQuery.isLoading ? <div className="h-40 animate-pulse rounded-md bg-muted" /> : detailQuery.isError ? (
            <Alert variant="destructive"><AlertTitle>Unable to load review</AlertTitle><AlertDescription>{errorText(detailQuery.error)}</AlertDescription></Alert>
          ) : detail ? (
            <div className="space-y-5">
              <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
                <Detail label="Salon" value={textOf(recordOf(detail.salon).name)} />
                <Detail label="Customer" value={personName(detail.customer)} />
                <Detail label="Customer Mobile" value={textOf(recordOf(detail.customer).phone)} />
                <Detail label="Salon Details" value={[recordOf(recordOf(detail.salon).address).city, recordOf(recordOf(detail.salon).address).state].filter(Boolean).join(', ') || '—'} />
                <Detail label="Booking ID" value={textOf(recordOf(detail.booking).id, detail.bookingId)} />
                <Detail label="Booking Number" value={textOf(recordOf(detail.booking).bookingNumber, detail.bookingId)} />
                <Detail label="Booking Date" value={dateLabel(recordOf(detail.booking).bookingDate)} />
                <Detail label="Booking Status" value={textOf(recordOf(detail.booking).status)} />
                <Detail label="Review Type" value={detail.reviewType || 'SALON'} />
                <Detail label="Service Name" value={detail.reviewType === 'SERVICE' ? textOf(recordOf(detail.service).name || recordOf(detail.bookingService).name) : 'N/A'} />
                <Detail label="Review Date" value={dateLabel(detail.createdAt)} />
                <Detail label="Status" value={<ReviewStatusBadge value={detail.status} />} />
                <Detail label="Visibility" value={<ReviewStatusBadge value={detail.visibility} />} />
                <Detail label="Rating" value={<RatingStars rating={detail.rating} />} />
                <Detail label="Branch" value={textOf(recordOf(detail.branch).name)} />
                <Detail label="Admin Action" value={textOf(recordOf((detail.moderationLogs || [])[0]).action, '—')} />
                <Detail label="Rejection / Moderation Reason" value={textOf(detail.moderationReason)} />
                <Detail label="Last Modified" value={dateLabel(detail.moderatedAt || detail.updatedAt)} />
                <Detail label="Last Modified By" value={personName(detail.moderator)} />
              </div>
              <section className="space-y-2">
                <h3 className="font-semibold">Review</h3>
                <p className="whitespace-pre-wrap rounded-lg bg-muted/40 p-4 text-sm">{reviewText(detail)}</p>
              </section>
              {canModerate && <ReviewActions review={detail} canModerate={canModerate} canDelete={canDelete} onAction={openAction} showView={false} />}
              <HistoryList title="Moderation History" items={detail.moderationLogs || []} kind="log" />
              <HistoryList title="Salon Moderation Requests" items={detail.moderationRequests || []} kind="request" />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open && !confirmationPending) { setConfirmation(null); setReason(''); setDeleteConfirmationText('') } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirmationTitle(confirmation)}</DialogTitle>
            <DialogDescription>{confirmationDescription(confirmation)}</DialogDescription>
          </DialogHeader>
          {confirmation && (confirmation.kind === 'review' && (confirmation.action === 'hide' || confirmation.action === 'reject')) && (
            <div className="space-y-2">
              <Label htmlFor="moderation-reason">{confirmation.action === 'reject' ? 'Rejection Reason (Optional)' : 'Reason (Optional)'}</Label>
              <Textarea id="moderation-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} rows={3} />
            </div>
          )}
          {needsDeleteConfirmation && (
            <div className="space-y-3">
              <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                This removes the review from active management and public listings. This action cannot be undone from this screen.
              </p>
              <Label htmlFor="delete-review-confirmation">Type DELETE to confirm</Label>
              <Input id="delete-review-confirmation" value={deleteConfirmationText} onChange={(event) => setDeleteConfirmationText(event.target.value)} autoComplete="off" />
              <Label htmlFor="delete-review-reason">Reason (Optional)</Label>
              <Textarea id="delete-review-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} rows={2} />
            </div>
          )}
          {confirmation?.kind === 'request' && (
            <div className="space-y-2">
              <Label htmlFor="request-decision-reason">Decision Reason (Optional)</Label>
              <Textarea id="request-decision-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} rows={3} />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={confirmationPending} onClick={() => { setConfirmation(null); setReason(''); setDeleteConfirmationText('') }}>Cancel</Button>
            <Button type="button" variant={confirmation?.action === 'reject' || confirmation?.action === 'delete' ? 'destructive' : 'default'} disabled={confirmationPending || (needsDeleteConfirmation && deleteConfirmationText !== 'DELETE')} onClick={confirmAction}>
              {confirmationPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {needsDeleteConfirmation ? 'Delete Review' : 'Confirm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ReviewActions({ review, canModerate, canDelete, onView, onAction, showView = true }: {
  review: ReviewRecord
  canModerate: boolean
  canDelete: boolean
  onView?: () => void
  onAction: (reviewId: string, action: ReviewAction) => void
  showView?: boolean
}) {
  const status = review.status.toUpperCase()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="sm" variant="outline" aria-label={`Actions for review ${review.id}`}><MoreHorizontal className="h-4 w-4" /><span className="ml-1">Actions</span></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {showView && onView && <DropdownMenuItem onSelect={onView}><Eye className="mr-2 h-4 w-4" />View Details</DropdownMenuItem>}
        {canModerate && status === 'PENDING' && <DropdownMenuItem onSelect={() => onAction(review.id, 'approve')}>Approve</DropdownMenuItem>}
        {canModerate && ['PENDING', 'APPROVED', 'PUBLISHED'].includes(status) && <>
          <DropdownMenuItem onSelect={() => onAction(review.id, 'hide')}>Hide Review</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onAction(review.id, 'reject')}>Reject Review</DropdownMenuItem>
        </>}
        {canModerate && ['HIDDEN', 'REJECTED'].includes(status) && <DropdownMenuItem onSelect={() => onAction(review.id, 'restore')}>Restore Review</DropdownMenuItem>}
        {canDelete && status === 'REJECTED' && <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => onAction(review.id, 'delete')}>
          <Trash2 className="mr-2 h-4 w-4" />Delete Review
        </DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ModerationRequestCard({ request, canModerate, onView, onDecision }: {
  request: ModerationRequestRecord
  canModerate: boolean
  onView: () => void
  onDecision: (requestId: string, action: 'approve' | 'reject') => void
}) {
  const salon = recordOf(request.salon)
  const review = recordOf(request.review)
  return (
    <Card className="shadow-none">
      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{textOf(salon.name)}</p><ReviewStatusBadge value={request.status} /></div>
          <p className="text-sm text-muted-foreground">Requested by {personName(request.requestedBy)} · {dateLabel(request.createdAt)}</p>
          <p className="text-sm"><span className="font-medium">Reason:</span> {request.reason}</p>
          {request.description && <p className="text-sm text-muted-foreground">{request.description}</p>}
          <p className="text-xs text-muted-foreground">Review: {textOf(review.rating, '—')} stars · {textOf(review.status, '—')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={onView}>View Review</Button>
          {canModerate && <Button type="button" size="sm" variant="outline" onClick={() => onDecision(request.id, 'approve')}>Approve Request</Button>}
          {canModerate && <Button type="button" size="sm" variant="destructive" onClick={() => onDecision(request.id, 'reject')}>Reject Request</Button>}
        </div>
      </CardContent>
    </Card>
  )
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="min-w-0 space-y-1"><p className="text-xs font-medium text-muted-foreground">{label}</p><div className="break-words text-sm">{value}</div></div>
}

function HistoryList({ title, items, kind }: { title: string; items: Record<string, unknown>[]; kind: 'log' | 'request' }) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      {items.length ? <div className="space-y-2">{items.map((item) => {
        const actor = kind === 'log' ? item.admin : item.requestedBy
        const detail = kind === 'log'
          ? `${textOf(item.action, 'Moderation')} · ${textOf(item.previousStatus, '—')} → ${textOf(item.newStatus, '—')}`
          : textOf(item.reason, 'Moderation request')
        return <div key={textOf(item.id, `${title}-${detail}`)} className="rounded-lg border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{detail}</p><span className="text-xs text-muted-foreground">{dateLabel(item.createdAt)}</span></div>
          <p className="mt-1 text-xs text-muted-foreground">{kind === 'log' ? `By ${personName(actor)}` : `${statusLabel(item.status)} · Requested by ${personName(actor)}`}</p>
          {typeof item.reason === 'string' && kind === 'log' && item.reason && <p className="mt-1 text-sm text-muted-foreground">{item.reason}</p>}
          {typeof item.decisionReason === 'string' && item.decisionReason && <p className="mt-1 text-sm text-muted-foreground">Decision: {item.decisionReason}</p>}
        </div>
      })}</div> : <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">No history available.</p>}
    </section>
  )
}

function confirmationTitle(confirmation: Confirmation | null) {
  if (!confirmation) return 'Confirm action'
  const action = confirmation.action
  if (confirmation.kind === 'request') return action === 'approve' ? 'Approve Moderation Request?' : 'Reject Moderation Request?'
  return action === 'approve' ? 'Approve Review?' : action === 'hide' ? 'Hide Review?' : action === 'reject' ? 'Reject Review?' : action === 'delete' ? 'Delete Review?' : 'Restore Review?'
}

function confirmationDescription(confirmation: Confirmation | null) {
  if (!confirmation) return 'Confirm this action.'
  if (confirmation.kind === 'request') {
    return confirmation.action === 'approve'
      ? 'Approving this request will hide the review from public listings.'
      : 'Rejecting this request will leave the review unchanged.'
  }
  if (confirmation.action === 'restore') return 'The review will be restored according to the backend moderation rules.'
  if (confirmation.action === 'hide') return 'The review will become private and will not be included in public ratings.'
  if (confirmation.action === 'reject') return 'The review will be rejected and removed from public ratings.'
  if (confirmation.action === 'delete') return 'The review will be soft-deleted and removed from public listings.'
  return 'The review will be approved and made public.'
}
