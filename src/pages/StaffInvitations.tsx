import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Eye, Loader2, MailPlus, RefreshCw, Share2, Trash2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { usePermissionContext } from '@/components/PermissionGuard'
import InviteCodeManagement from '@/components/staff/InviteCodeManagement'
import { useSalonBranchFilter } from '@/hooks/useSalonBranchFilter'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PaginationControls } from '@/components/ui/pagination-controls'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { staffInvitationService, type StaffInvitation, type StaffInvitationStatus } from '@/services/staff-invitation.service'

const errorMessage = (error: unknown) => {
  const response = (error as { response?: { data?: { message?: string } } })?.response
  return response?.data?.message || (error as { message?: string })?.message || 'Unable to complete the request.'
}

const statusClass: Record<StaffInvitationStatus, string> = {
  PENDING: 'bg-amber-500/10 text-amber-700',
  IN_PROGRESS: 'bg-blue-500/10 text-blue-700',
  COMPLETED: 'bg-emerald-500/10 text-emerald-700',
  EXPIRED: 'bg-muted text-muted-foreground',
  REVOKED: 'bg-destructive/10 text-destructive',
}
const statusLabel = (status: StaffInvitationStatus) => ({
  PENDING: 'Pending',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Accepted',
  EXPIRED: 'Expired',
  REVOKED: 'Cancelled',
})[status]
const dateLabel = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString()
}

export default function StaffInvitations() {
  const { hasPermission } = usePermissionContext()
  const [section, setSection] = useState<'codes' | 'staff'>('codes')
  const canAccessInviteCodes = hasPermission('invites.view') || hasPermission('invites.create')

  if (!canAccessInviteCodes) return <StaffOnboardingInvitations />

  return <div className="space-y-4">
    <div aria-label="Invitation sections" className="flex flex-wrap gap-2">
      <Button aria-pressed={section === 'codes'} variant={section === 'codes' ? 'default' : 'outline'} onClick={() => setSection('codes')}>Invite Codes</Button>
      <Button aria-pressed={section === 'staff'} variant={section === 'staff' ? 'default' : 'outline'} onClick={() => setSection('staff')}>Staff Onboarding Invitations</Button>
    </div>
    {section === 'codes' ? <InviteCodeManagement /> : <StaffOnboardingInvitations />}
  </div>
}

type DeliveryChannel = 'link' | 'email' | 'whatsapp' | 'resend'
type GeneratedInvitation = {
  invitationUrl: string
  expiresAt: string
  inviteCode?: string
  delivery?: { email?: string; whatsAppUrl?: string | null; whatsApp?: { status: string; reason?: string } }
  channel: DeliveryChannel
}

function StaffOnboardingInvitations() {
  const queryClient = useQueryClient()
  const { hasPermission, roles } = usePermissionContext()
  const isAdmin = roles.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(String(role).toUpperCase()))
  const canView = isAdmin || hasPermission('staff.view')
  const canCreate = isAdmin || hasPermission('staff.create')
  const canEdit = isAdmin || hasPermission('staff.edit')
  const canDelete = isAdmin || hasPermission('staff.delete')
  const [open, setOpen] = useState(false)
  const [generated, setGenerated] = useState<GeneratedInvitation | null>(null)
  const [viewId, setViewId] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [status, setStatus] = useState<StaffInvitationStatus | ''>('')
  const [branchId, setBranchId] = useState('')
  const [page, setPage] = useState(1)
  const [form, setForm] = useState({ staffName: '', phone: '', email: '', branchId: '', designation: '', expiresInHours: '72' })
  const { branchOptions, isBranchesLoading } = useSalonBranchFilter(undefined)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 350)
    return () => window.clearTimeout(timer)
  }, [search])

  const invitationsQuery = useQuery({
    queryKey: ['staff-invitations', debouncedSearch, status, branchId, page],
    queryFn: () => staffInvitationService.list({
      search: debouncedSearch || undefined,
      status: status || undefined,
      branchId: branchId || undefined,
      page,
      limit: 20,
    }),
    enabled: canView,
    retry: 1,
  })
  const viewQuery = useQuery({
    queryKey: ['staff-invitation', viewId],
    queryFn: () => staffInvitationService.get(viewId),
    enabled: Boolean(viewId),
    retry: 1,
  })

  const createMutation = useMutation({
    mutationFn: (channel: DeliveryChannel) => staffInvitationService.create({
      staffName: form.staffName.trim() || undefined,
      phone: form.phone.trim(),
      email: form.email.trim(),
      branchId: form.branchId || null,
      designation: form.designation.trim() || undefined,
      expiresInHours: Number(form.expiresInHours),
      sendEmail: channel === 'email',
    }),
    onSuccess: async (result, channel) => {
      setGenerated({
        invitationUrl: result.invitationUrl,
        inviteCode: result.inviteCode,
        expiresAt: result.expiresAt,
        delivery: result.delivery,
        channel,
      })
      await queryClient.invalidateQueries({ queryKey: ['staff-invitations'] })
      if (channel === 'email') {
        if (result.delivery?.email === 'SENT') toast.success('Staff invitation sent successfully.')
        else toast.error('The invitation was created, but email delivery failed. Copy or share the link instead.')
      } else {
        toast.success('Staff invitation link generated successfully.')
      }
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const resendMutation = useMutation({
    mutationFn: ({ invitation }: { invitation: StaffInvitation }) =>
      staffInvitationService.resend(invitation.id, { sendEmail: Boolean(invitation.staffEmail) }),
    onSuccess: async (result, { invitation }) => {
      setGenerated({
        invitationUrl: result.invitationUrl,
        inviteCode: result.inviteCode,
        expiresAt: result.expiresAt,
        delivery: result.delivery,
        channel: 'resend',
      })
      setOpen(true)
      await queryClient.invalidateQueries({ queryKey: ['staff-invitations'] })
      toast.success(result.delivery?.email === 'SENT' ? 'Invitation resent by email and refreshed.' : 'Invitation refreshed. Share the renewed link with the applicant.')
      if (invitation.staffPhone && result.delivery?.email !== 'SENT') {
        toast.info('Use the renewed link to share the invitation via WhatsApp.')
      }
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const revokeMutation = useMutation({
    mutationFn: (id: string) => staffInvitationService.revoke(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['staff-invitations'] })
      toast.success('Staff invitation cancelled.')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Invitation link copied.')
    } catch {
      toast.error('Unable to copy automatically. Select and copy the link manually.')
    }
  }

  const copyExistingLink = async (invitation: StaffInvitation) => {
    try {
      const current = invitation.inviteCode ? invitation : await staffInvitationService.get(invitation.id)
      if (!current.inviteCode) {
        toast.error('A reusable invitation link is unavailable. Resend the invitation to generate a new link.')
        return
      }
      const url = new URL(`/staff/onboarding/${encodeURIComponent(current.inviteCode)}`, window.location.origin).toString()
      await copy(url)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const share = (url: string, name?: string) => {
    const message = `Hello${name ? ` ${name}` : ''}! You have been invited to join our salon team. Please complete your staff onboarding using this link: ${url}`
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer')
  }

  const shareNative = async (url: string) => {
    if (!navigator.share) {
      await copy(url)
      return
    }
    try {
      await navigator.share({ title: 'ZippSalon Staff Invitation', text: 'Complete your staff onboarding.', url })
    } catch (error) {
      if (error instanceof Error && error.name !== 'AbortError') toast.error(error.message)
    }
  }

  const close = () => {
    setOpen(false)
    setGenerated(null)
    setForm({ staffName: '', phone: '', email: '', branchId: '', designation: '', expiresInHours: '72' })
  }

  const createInvitation = (channel: DeliveryChannel) => {
    if (!canCreate) {
      toast.error('You do not have permission to create staff invitations.')
      return
    }
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      toast.error('Enter a valid staff email address.')
      return
    }
    const digits = form.phone.replace(/\D/g, '')
    if (digits.length < 7 || digits.length > 15) {
      toast.error('Enter a valid mobile number.')
      return
    }
    const expiry = Number(form.expiresInHours)
    if (!Number.isInteger(expiry) || expiry < 1 || expiry > 720) {
      toast.error('Invitation expiry must be between 1 and 720 hours.')
      return
    }
    createMutation.mutate(channel)
  }

  const items = invitationsQuery.data?.items || []
  const pagination = invitationsQuery.data?.pagination
  const viewedInvitation = viewQuery.data || items.find((item) => item.id === viewId)

  return <div className="space-y-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-xl font-semibold">Staff Invitations</h2>
        <p className="mt-1 text-sm text-muted-foreground">Invite staff to complete their onboarding without logging in.</p>
      </div>
      {canCreate && <Button onClick={() => setOpen(true)}><UserPlus className="mr-2 h-4 w-4" />Invite Staff</Button>}
    </div>

    {!canView ? (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">You do not have permission to view staff invitations.</div>
    ) : <>
      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-[1fr_180px_180px]">
        <Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search name, phone, or email" aria-label="Search staff invitations" />
        <select aria-label="Filter invitations by status" value={status} onChange={(event) => { setStatus(event.target.value as StaffInvitationStatus | ''); setPage(1) }} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
          <option value="">All statuses</option>
          {(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'EXPIRED', 'REVOKED'] as StaffInvitationStatus[]).map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
        </select>
        <select aria-label="Filter invitations by branch" value={branchId} onChange={(event) => { setBranchId(event.target.value); setPage(1) }} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
          <option value="">All branches</option>
          {branchOptions.map((branch) => <option key={branch.value} value={branch.value}>{branch.label}</option>)}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Staff Name / Email</TableHead><TableHead>Mobile</TableHead><TableHead>Branch</TableHead><TableHead>Designation</TableHead><TableHead>Status</TableHead><TableHead>Invitation Date</TableHead><TableHead>Expiry Date</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>
            {invitationsQuery.isLoading ? Array.from({ length: 5 }, (_, index) => <TableRow key={index}><TableCell colSpan={8}><div className="h-5 animate-pulse rounded bg-muted" /></TableCell></TableRow>) :
            invitationsQuery.isError ? <TableRow><TableCell colSpan={8} className="h-28 text-center text-destructive">{errorMessage(invitationsQuery.error)} <Button variant="link" onClick={() => void invitationsQuery.refetch()}>Retry</Button></TableCell></TableRow> :
            items.length === 0 ? <TableRow><TableCell colSpan={8} className="h-28 text-center text-muted-foreground">No staff invitations found.</TableCell></TableRow> :
            items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="min-w-52">
                  <p className="font-medium">{item.staffName || 'Applicant'}</p>
                  <p className="text-xs text-muted-foreground">{item.staffEmail || '—'}</p>
                </TableCell>
                <TableCell>{item.staffPhone || '—'}</TableCell>
                <TableCell>{item.branch?.name || item.salon?.name || 'Main salon'}</TableCell>
                <TableCell>{item.designation || '—'}</TableCell>
                <TableCell><Badge className={statusClass[item.status]}>{statusLabel(item.status)}</Badge></TableCell>
                <TableCell>{dateLabel(item.createdAt)}</TableCell>
                <TableCell>{dateLabel(item.expiresAt)}</TableCell>
                <TableCell><div className="flex justify-end gap-1">
                  <Button size="icon" variant="ghost" title="View invitation" aria-label="View invitation" onClick={() => setViewId(item.id)}><Eye className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" title="Copy invitation link" aria-label="Copy invitation link" disabled={item.status === 'COMPLETED' || item.status === 'REVOKED'} onClick={() => void copyExistingLink(item)}><Copy className="h-4 w-4" /></Button>
                  {canEdit && <Button size="icon" variant="ghost" title="Resend invitation" aria-label="Resend invitation" disabled={resendMutation.isPending || item.status === 'COMPLETED' || item.status === 'REVOKED'} onClick={() => resendMutation.mutate({ invitation: item })}>{resendMutation.isPending && resendMutation.variables?.invitation.id === item.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}</Button>}
                  {canDelete && <Button size="icon" variant="ghost" title="Cancel invitation" aria-label="Cancel invitation" disabled={revokeMutation.isPending || item.status === 'REVOKED' || item.status === 'COMPLETED'} onClick={() => {
                    if (window.confirm('Cancel this staff invitation?')) revokeMutation.mutate(item.id)
                  }}><Trash2 className="h-4 w-4" /></Button>}
                </div></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {pagination && <PaginationControls page={page} pages={pagination.pages} setPage={setPage} isFetching={invitationsQuery.isFetching} />}
    </>}

    <Dialog open={open} onOpenChange={(value) => value ? setOpen(true) : close()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{generated ? 'Staff invitation ready' : 'Invite staff'}</DialogTitle>
          <DialogDescription>{generated ? 'Share this secure invitation link with the staff member.' : 'Create an invitation and choose how to deliver it.'}</DialogDescription>
        </DialogHeader>
        {generated ? <div className="space-y-4">
          <div className="space-y-2"><Label>Invitation link</Label><Input readOnly value={generated.invitationUrl} /></div>
          <p className="text-sm text-muted-foreground">Expires: {dateLabel(generated.expiresAt)}</p>
          {generated.inviteCode && <p className="text-sm text-muted-foreground">Invite code: <span className="font-mono font-medium text-foreground">{generated.inviteCode}</span></p>}
          {generated.channel === 'email' && generated.delivery?.email !== 'SENT' && <p role="alert" className="text-sm text-destructive">Email delivery did not complete. Share the link using WhatsApp or copy it.</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void copy(generated.invitationUrl)}><Copy className="mr-2 h-4 w-4" />Copy Link</Button>
            <Button variant="outline" onClick={() => share(generated.invitationUrl, form.staffName)}><Share2 className="mr-2 h-4 w-4" />Share via WhatsApp</Button>
            <Button variant="outline" onClick={() => void shareNative(generated.invitationUrl)}><MailPlus className="mr-2 h-4 w-4" />Other Apps</Button>
          </div>
          {generated.delivery?.whatsApp?.status === 'NOT_SENT' && <p className="text-xs text-muted-foreground">WhatsApp template delivery is unavailable; share the link manually instead.</p>}
        </div> : <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2"><Label htmlFor="invite-staff-name">Staff name</Label><Input id="invite-staff-name" value={form.staffName} onChange={(event) => setForm((current) => ({ ...current, staffName: event.target.value }))} autoComplete="name" /></div>
          <div className="space-y-2"><Label htmlFor="invite-staff-phone">Mobile number *</Label><Input id="invite-staff-phone" type="tel" value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} required autoComplete="tel" /></div>
          <div className="space-y-2"><Label htmlFor="invite-staff-email">Staff email *</Label><Input id="invite-staff-email" type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} required autoComplete="email" /></div>
          <div className="space-y-2"><Label htmlFor="invite-staff-branch">Branch</Label><select id="invite-staff-branch" value={form.branchId} onChange={(event) => setForm((current) => ({ ...current, branchId: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Main salon</option>{branchOptions.map((branch) => <option key={branch.value} value={branch.value}>{branch.label}</option>)}</select></div>
          <div className="space-y-2"><Label htmlFor="invite-staff-designation">Designation (optional)</Label><Input id="invite-staff-designation" value={form.designation} onChange={(event) => setForm((current) => ({ ...current, designation: event.target.value }))} /></div>
          <div className="space-y-2 sm:col-span-2"><Label htmlFor="invite-expiry">Invitation expiry (hours)</Label><Input id="invite-expiry" type="number" min="1" max="720" step="1" value={form.expiresInHours} onChange={(event) => setForm((current) => ({ ...current, expiresInHours: event.target.value }))} /></div>
        </div>}
        <DialogFooter className="flex-wrap">
          {generated ? <Button onClick={close}>Done</Button> : <>
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button variant="outline" disabled={!canCreate || createMutation.isPending || isBranchesLoading} onClick={() => createInvitation('link')}>Generate Link</Button>
            <Button variant="outline" disabled={!canCreate || createMutation.isPending || isBranchesLoading} onClick={() => createInvitation('whatsapp')}>{createMutation.isPending && createMutation.variables === 'whatsapp' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send WhatsApp</Button>
            <Button disabled={!canCreate || createMutation.isPending || isBranchesLoading} onClick={() => createInvitation('email')}>{createMutation.isPending && createMutation.variables === 'email' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send Email</Button>
          </>}
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={Boolean(viewId)} onOpenChange={(value) => { if (!value) setViewId('') }}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Invitation details</DialogTitle><DialogDescription>Review the invitation status and recipient details.</DialogDescription></DialogHeader>
        {viewQuery.isLoading ? <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading invitation...</div> :
        viewQuery.isError ? <div className="space-y-3 py-4"><p role="alert" className="text-sm text-destructive">{errorMessage(viewQuery.error)}</p><Button variant="outline" onClick={() => void viewQuery.refetch()}>Retry</Button></div> :
        viewedInvitation && <div className="grid gap-4 sm:grid-cols-2">
          <Detail label="Staff member" value={viewedInvitation.staffName || 'Applicant'} />
          <Detail label="Email" value={viewedInvitation.staffEmail || '—'} />
          <Detail label="Mobile" value={viewedInvitation.staffPhone || '—'} />
          <Detail label="Branch" value={viewedInvitation.branch?.name || viewedInvitation.salon?.name || 'Main salon'} />
          <Detail label="Designation" value={viewedInvitation.designation || '—'} />
          <Detail label="Status" value={statusLabel(viewedInvitation.status)} />
          <Detail label="Invitation date" value={dateLabel(viewedInvitation.createdAt)} />
          <Detail label="Expiry date" value={dateLabel(viewedInvitation.expiresAt)} />
        </div>}
        <DialogFooter>
          {viewedInvitation && <Button variant="outline" disabled={viewedInvitation.status === 'COMPLETED' || viewedInvitation.status === 'REVOKED'} onClick={() => void copyExistingLink(viewedInvitation)}><Copy className="mr-2 h-4 w-4" />Copy link</Button>}
          <Button variant="outline" onClick={() => setViewId('')}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 break-words text-sm">{value}</p></div>
}
