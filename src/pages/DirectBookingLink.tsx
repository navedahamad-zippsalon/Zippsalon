import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Copy, ExternalLink, Link2, Loader2, RefreshCw, Share2, Store } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { useAuthStore } from '@/store/useAuthStore'
import { directBookingService, type DirectBookingLink } from '@/services/direct-booking.service'
import { userService } from '@/services/user.service'
import { usePermissionContext } from '@/components/PermissionGuard'

const errorMessage = (error: unknown) => {
  const response = (error as { response?: { data?: { message?: string } } })?.response
  return response?.data?.message || (error as { message?: string })?.message || 'Unable to complete the request.'
}

export default function DirectBookingLinkPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const { hasModuleAccess } = usePermissionContext()
  const hasBranchAccess = hasModuleAccess('branches')
  const [salonId, setSalonId] = useState('')
  const [branchId, setBranchId] = useState('')
  const [message, setMessage] = useState('')
  const [initializedLinkId, setInitializedLinkId] = useState('')

  const statsQuery = useQuery({
    queryKey: ['direct-booking-stats', user?.id],
    queryFn: () => directBookingService.getAdminStats(),
  })

  const salonsQuery = useQuery({
    queryKey: ['direct-booking-salons', user?.id],
    queryFn: () => userService.getAllMySalons(),
  })
  const salons = useMemo(() => (salonsQuery.data || []).filter((salon: any) => !salon.parentId), [salonsQuery.data])

  const effectiveSalonId = salonId || (salons[0]?.id || '')
  const branches = useMemo(() => (salonsQuery.data || []).filter((salon: any) => salon.parentId === effectiveSalonId), [salonsQuery.data, effectiveSalonId])

  const linkQuery = useQuery({
    queryKey: ['direct-booking-link', effectiveSalonId],
    queryFn: () => directBookingService.getOwnerLink(effectiveSalonId),
    enabled: Boolean(effectiveSalonId),
  })

  const links = linkQuery.data?.links || []
  const selectedLink = useMemo(() => links.find((link) => link.branchId === (branchId || null)) || (!branchId ? linkQuery.data?.link : null), [links, branchId, linkQuery.data])
  const publicUrl = selectedLink
    ? (linkQuery.data?.publicUrls.find((item) => item.id === selectedLink.id)?.publicUrl || `${window.location.origin}/book/${selectedLink.slug}`)
    : ''

  useEffect(() => {
    if (selectedLink && initializedLinkId !== selectedLink.id) {
      setMessage(selectedLink.whatsappMessage || '')
      setInitializedLinkId(selectedLink.id)
    }
  }, [selectedLink, initializedLinkId])

  const saveMutation = useMutation({
    mutationFn: () => directBookingService.upsertOwnerLink(effectiveSalonId, {
      branchId: branchId || null,
      isActive: selectedLink?.isActive ?? true,
      whatsappMessage: message.trim() || null,
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['direct-booking-link', effectiveSalonId] })
      toast.success(branchId ? 'Branch booking link saved.' : 'Salon booking link saved.')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const statusMutation = useMutation({
    mutationFn: (isActive: boolean) => {
      if (!selectedLink) throw new Error('Generate a booking link first.')
      return directBookingService.setOwnerLinkStatus(selectedLink.id, isActive)
    },
    onSuccess: async (link: DirectBookingLink) => {
      setInitializedLinkId('')
      await queryClient.invalidateQueries({ queryKey: ['direct-booking-link', effectiveSalonId] })
      toast.success(link.isActive ? 'Booking link enabled.' : 'Booking link disabled.')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const regenerateMutation = useMutation({
    mutationFn: () => selectedLink ? directBookingService.regenerateOwnerLink(selectedLink.id) : Promise.reject(new Error('Generate a booking link first.')),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['direct-booking-link', effectiveSalonId] })
      toast.success('Booking link regenerated.')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const shareMutation = useMutation({
    mutationFn: () => {
      if (!selectedLink) throw new Error('Generate a booking link first.')
      return directBookingService.getWhatsAppShare(selectedLink.id)
    },
    onSuccess: (share) => {
      const url = /Android|iPhone|iPad/i.test(navigator.userAgent) ? share.mobileUrl : share.desktopUrl
      window.open(url, '_blank', 'noopener,noreferrer')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const copyLink = async () => {
    if (!publicUrl) return
    try {
      await navigator.clipboard.writeText(publicUrl)
      toast.success('Booking link copied.')
    } catch {
      toast.error('Unable to copy automatically. Select and copy the displayed link.')
    }
  }

  return <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
    <div className="flex items-start gap-3">
      <Button variant="ghost" size="icon" onClick={() => navigate('/bookings')} aria-label="Back to bookings"><ArrowLeft className="h-5 w-5" /></Button>
      <div>
        <p className="text-sm font-medium text-primary">Booking Management</p>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Direct Booking Link</h1>
        <p className="mt-2 text-sm text-muted-foreground">Generate and share a secure public appointment link.</p>
      </div>
    </div>

    {salonsQuery.isLoading ? <LoadingState /> : salonsQuery.isError ? <ErrorState message={errorMessage(salonsQuery.error)} onRetry={() => void salonsQuery.refetch()} /> : (
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="space-y-5 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Salon</Label>
              <select value={effectiveSalonId} onChange={(event) => { setSalonId(event.target.value); setBranchId(''); setInitializedLinkId('') }} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                {salons.map((salon: any) => <option key={salon.id} value={salon.id}>{salon.name}</option>)}
              </select>
            </div>
            {hasBranchAccess !== false && branches.length > 0 && (
              <div className="space-y-2">
                <Label>Branch</Label>
                <select value={branchId} onChange={(event) => { setBranchId(event.target.value); setInitializedLinkId('') }} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  <option value="">All available branches</option>
                  {branches.map((branch: any) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </div>
            )}
          </div>

          {linkQuery.isLoading ? <LoadingState /> : linkQuery.isError ? <ErrorState message={errorMessage(linkQuery.error)} onRetry={() => void linkQuery.refetch()} /> : (
            <>
              <div className="space-y-2">
                <Label htmlFor="booking-url">Salon booking URL</Label>
                <div className="flex gap-2">
                  <Input id="booking-url" value={publicUrl} readOnly placeholder="Generate a link to create the public URL" />
                  <Button type="button" variant="outline" size="icon" onClick={copyLink} disabled={!publicUrl} aria-label="Copy booking link"><Copy className="h-4 w-4" /></Button>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="whatsapp-message">Custom WhatsApp message</Label>
                <Textarea id="whatsapp-message" rows={5} maxLength={1000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Write a message for customers who receive this link." />
                <p className="text-xs text-muted-foreground">{message.length}/1000 characters</p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !effectiveSalonId}>
                  {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Link2 className="mr-2 h-4 w-4" />}
                  {selectedLink ? 'Save Booking Link' : 'Generate Booking Link'}
                </Button>
                <Button type="button" variant="outline" disabled={!publicUrl} onClick={copyLink}><Copy className="mr-2 h-4 w-4" />Copy Link</Button>
                <Button type="button" variant="outline" disabled={!selectedLink || shareMutation.isPending} onClick={() => shareMutation.mutate()}><Share2 className="mr-2 h-4 w-4" />Share on WhatsApp</Button>
                {selectedLink && <Button type="button" variant="ghost" disabled={regenerateMutation.isPending} onClick={() => regenerateMutation.mutate()}><RefreshCw className="mr-2 h-4 w-4" />Regenerate</Button>}
              </div>
            </>
          )}
        </section>

        <aside className="space-y-4">
          {statsQuery.data && <section className="grid grid-cols-2 gap-2">
            {[
              ['Direct bookings', statsQuery.data.totalDirectLinkBookings],
              ['WhatsApp bookings', statsQuery.data.whatsappGeneratedBookings],
              ['Guest bookings', statsQuery.data.guestBookings],
              ['Online payments', statsQuery.data.onlinePayments],
              ['Pay at salon', statsQuery.data.payAtSalonBookings],
              ['Active links', statsQuery.data.activeBookingLinks],
            ].map(([label, value]) => <div key={String(label)} className="rounded-lg border border-border bg-card p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold">{String(value)}</p></div>)}
          </section>}
          <section className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium">Enable Booking Link</p><p className="mt-1 text-xs text-muted-foreground">Control public access.</p></div>
              <Switch checked={selectedLink?.isActive ?? false} disabled={!selectedLink || statusMutation.isPending} onCheckedChange={(isActive) => statusMutation.mutate(isActive)} />
            </div>
            <div className="mt-4"><Badge variant={selectedLink?.isActive ? 'default' : 'secondary'}>{selectedLink ? selectedLink.isActive ? 'Active' : 'Disabled' : 'Not generated'}</Badge></div>
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <p className="text-sm font-medium">Link preview</p>
            {publicUrl ? <div className="mt-3 space-y-3"><div className="rounded-lg bg-muted p-3 break-all text-xs">{publicUrl}</div>{message && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{message}</p>}<Button type="button" size="sm" variant="outline" onClick={() => window.open(publicUrl, '_blank', 'noopener,noreferrer')}>Open preview <ExternalLink className="ml-2 h-3.5 w-3.5" /></Button></div> : <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><Store className="h-4 w-4" />Generate a link to preview it.</div>}
          </section>
        </aside>
      </div>
    )}
  </main>
}

function LoadingState() {
  return <div className="flex min-h-40 items-center justify-center rounded-xl border border-border text-sm text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" />Loading...</div>
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="rounded-xl border border-destructive/30 p-6 text-center"><p className="text-sm text-destructive">{message}</p><Button type="button" variant="outline" className="mt-3" onClick={onRetry}>Try again</Button></div>
}
