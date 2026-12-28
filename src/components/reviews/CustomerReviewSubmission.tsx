import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { CalendarDays, CheckCircle2, Loader2, MessageSquareText, Star } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  reviewManagementService,
  type BookingReviewStatus,
  type BookingReviewEligibilityState,
  type ReviewStatus,
} from '@/services/reviewManagement.service'

interface CustomerReviewSubmissionProps {
  bookingId: string
  salonName?: string
  salonImage?: string | null
  bookingNumber?: string
  bookingDate?: string
  compact?: boolean
}

const reviewStatusText: Record<string, string> = {
  PUBLISHED: 'Review Published',
  APPROVED: 'Review Published',
  HIDDEN: 'Review temporarily unavailable',
  REJECTED: 'Review was rejected',
  PENDING: 'Review not submitted yet',
}

const reviewStatusStyle: Record<string, string> = {
  PUBLISHED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700',
  APPROVED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700',
  HIDDEN: 'border-slate-500/30 bg-slate-500/10 text-slate-700',
  REJECTED: 'border-destructive/30 bg-destructive/10 text-destructive',
  PENDING: 'border-amber-500/30 bg-amber-500/10 text-amber-700',
}

const dateLabel = (value?: string) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString()
}

const errorMessage = (error: unknown) => {
  const requestError = error as {
    response?: { status?: number; data?: { code?: string; message?: string } }
    message?: string
  }
  const code = requestError.response?.data?.code
  if (code === 'REVIEW_ALREADY_EXISTS') return 'A review has already been submitted for this booking item. Refresh to see its status.'
  if (code === 'REVIEW_NOT_AVAILABLE_UNTIL_PAYMENT_OR_BILL') return 'A completed payment or finalized bill is required before reviewing.'
  if (code === 'REVIEW_BOOKING_CANCELLED') return 'Cancelled bookings cannot be reviewed.'
  if (requestError.response?.status === 401) return 'Your session has expired. Please sign in again.'
  if (requestError.response?.status === 403) return 'You are not allowed to review this booking.'
  if (requestError.response?.status === 404) return 'This booking or review could not be found.'
  if (requestError.response?.status === 400 || requestError.response?.status === 422) {
    return requestError.response.data?.message || 'Check the rating and try again.'
  }
  return requestError.response?.data?.message || requestError.message || 'Unable to save your review. Please try again.'
}

function ReviewStatus({ status }: { status?: ReviewStatus }) {
  const key = status?.toUpperCase() || 'PENDING'
  return <Badge variant="outline" className={reviewStatusStyle[key] || reviewStatusStyle.PENDING}>
    {reviewStatusText[key] || reviewStatusText.PENDING}
  </Badge>
}

function ReviewEditor({
  bookingId,
  review,
  submitted,
  reviewType,
  bookingServiceId,
  serviceId,
  salonName,
  title,
  image,
}: {
  bookingId: string
  review: BookingReviewStatus | null
  submitted?: boolean
  reviewType: 'SALON' | 'SERVICE'
  bookingServiceId?: string
  serviceId?: string
  salonName: string
  title: string
  image?: string | null
}) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [rating, setRating] = useState(0)
  const [reviewText, setReviewText] = useState('')
  const isSubmitted = submitted ?? Boolean(review)
  const mutation = useMutation({
    mutationFn: () => reviewManagementService.createCustomerReview({
        bookingId,
        reviewType,
        ...(reviewType === 'SERVICE' ? { bookingServiceId, serviceId } : {}),
        rating,
        reviewText: reviewText.trim(),
    }),
    onSuccess: async () => {
      toast.success('Thank you for sharing your review.')
      setOpen(false)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['customer-booking-review-eligibility', bookingId] }),
        queryClient.invalidateQueries({ queryKey: ['customer-bookings'] }),
      ])
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const beginWrite = () => {
    setRating(0)
    setReviewText('')
    setOpen(true)
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center">
      {image && <img src={image} alt="" className="h-14 w-14 rounded-md object-cover" />}
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {review && <span className="inline-flex items-center gap-1 text-sm text-amber-500" aria-label={`${review.rating} out of 5 stars`}>
            <Star className="h-4 w-4 fill-current" />{review.rating}/5
          </span>}
            {isSubmitted
              ? <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700"><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Review Submitted</Badge>
              : <span className="text-sm text-muted-foreground">Not reviewed yet</span>}
            {review && <ReviewStatus status={review.status} />}
        </div>
        {review?.reviewText && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{review.reviewText}</p>}
      </div>
      {!isSubmitted && <Button type="button" size="sm" onClick={beginWrite}>Write Review</Button>}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
              <DialogTitle>Write Review</DialogTitle>
            <DialogDescription>Rate {reviewType === 'SALON' ? 'your experience at this salon' : 'this service'}.</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-3 rounded-lg bg-muted/40 p-3">
            {image ? <img src={image} alt="" className="h-14 w-14 rounded-md object-cover" /> : <span className="rounded-md bg-primary/10 p-4 text-primary"><MessageSquareText className="h-6 w-6" /></span>}
            <div className="min-w-0">
              <p className="truncate font-medium">{title}</p>
              <p className="truncate text-sm text-muted-foreground">{salonName}</p>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Rating *</Label>
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Select a rating from 1 to 5 stars">
              {Array.from({ length: 5 }, (_, index) => {
                const value = index + 1
                return <button
                  key={value}
                  type="button"
                  aria-label={`${value} star${value === 1 ? '' : 's'}`}
                  aria-pressed={rating === value}
                  disabled={mutation.isPending}
                  onClick={() => setRating(value)}
                  className="rounded-sm p-1 text-amber-500 hover:bg-amber-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <Star className={`h-7 w-7 ${value <= rating ? 'fill-current' : ''}`} />
                </button>
              })}
              <span className="ml-2 text-sm text-muted-foreground">{rating ? `${rating}/5` : 'Select a rating'}</span>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`review-text-${bookingId}-${reviewType}-${serviceId || 'salon'}`}>Review (Optional)</Label>
            <Textarea
              id={`review-text-${bookingId}-${reviewType}-${serviceId || 'salon'}`}
              value={reviewText}
              onChange={(event) => setReviewText(event.target.value)}
              placeholder="Share a little about your experience."
              maxLength={5000}
              rows={4}
              disabled={mutation.isPending}
            />
            <p className="text-right text-xs text-muted-foreground">{reviewText.length}/5000</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" disabled={!rating || mutation.isPending} onClick={() => mutation.mutate()}>
              {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {mutation.isPending ? 'Submitting...' : 'Submit Review'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function CustomerReviewSubmission({
  bookingId,
  salonName: bookingSalonName,
  salonImage: bookingSalonImage,
  bookingNumber,
  bookingDate,
  compact = false,
}: CustomerReviewSubmissionProps) {
  const query = useQuery({
    queryKey: ['customer-booking-review-eligibility', bookingId],
    queryFn: ({ signal }) => reviewManagementService.getBookingReviewEligibility(bookingId, signal),
    enabled: Boolean(bookingId),
    refetchOnWindowFocus: true,
  })

  if (query.isLoading) return compact
    ? <div className="mt-4 h-10 animate-pulse rounded-lg bg-muted" role="status" aria-label="Checking review eligibility" />
    : <div className="mt-4 h-24 animate-pulse rounded-lg bg-muted" role="status">Loading review options...</div>
  if (query.isError || !query.data) return (
    <div className="mt-4 rounded-lg border border-destructive/40 p-4" role="alert">
      <p className="text-sm text-destructive">{errorMessage(query.error)}</p>
      <Button className="mt-2" size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button>
    </div>
  )

  const booking: BookingReviewEligibilityState = query.data
  if (!booking.eligible) return null

  const salonName = bookingSalonName || 'Your salon'
  const services = booking.serviceReviews.filter((service) => service.eligible)
  const allReviewsSubmitted = booking.salonReview.submitted
    && services.every((service) => service.submitted)

  if (compact) {
    return (
      <section className="mt-4 space-y-2 border-t pt-3" aria-label="Booking reviews">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">Share Your Experience</h3>
          {allReviewsSubmitted && <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700"><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Reviewed</Badge>}
        </div>
        <div className="space-y-2">
          {services.map((service) => (
            <ReviewEditor
              key={`${service.bookingServiceId}-${service.serviceId || service.serviceName}`}
              bookingId={bookingId}
              review={service.review}
              submitted={service.submitted}
              reviewType="SERVICE"
              bookingServiceId={service.bookingServiceId}
              serviceId={service.serviceId || undefined}
              salonName={salonName}
              title={service.serviceName}
            />
          ))}
          {booking.salonReview.eligible && (
            <ReviewEditor
              bookingId={bookingId}
              review={null}
              submitted={booking.salonReview.submitted}
              reviewType="SALON"
              salonName={salonName}
              title={salonName}
            />
          )}
        </div>
      </section>
    )
  }

  return (
    <Card className="mt-4 border-primary/15 bg-muted/10">
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          {bookingSalonImage && <img src={bookingSalonImage} alt="" className="h-16 w-16 rounded-lg object-cover" />}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{salonName}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span>Booking {bookingNumber || booking.bookingId}</span>
              {bookingDate && <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{dateLabel(bookingDate)}</span>}
            </p>
          </div>
        </div>

        <section className="space-y-2">
          <h3 className="font-semibold">Service Reviews</h3>
          {services.map((service) => (
            <ReviewEditor
              key={`${service.bookingServiceId}-${service.serviceId || service.serviceName}`}
              bookingId={bookingId}
              review={service.review}
              submitted={service.submitted}
              reviewType="SERVICE"
              bookingServiceId={service.bookingServiceId}
              serviceId={service.serviceId || undefined}
              salonName={salonName}
              title={service.serviceName}
            />
          ))}
          {!services.length && <p className="text-sm text-muted-foreground">No service reviews are available for this booking.</p>}
        </section>

        <section className="space-y-2 border-t pt-4">
          <h3 className="font-semibold">Salon Review</h3>
          {booking.salonReview.eligible && <ReviewEditor
            bookingId={bookingId}
            review={null}
            submitted={booking.salonReview.submitted}
            reviewType="SALON"
            salonName={salonName}
            title={salonName}
            image={bookingSalonImage}
          />}
        </section>
      </CardContent>
    </Card>
  )
}
